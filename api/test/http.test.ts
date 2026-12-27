import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Balance } from '../src/credits/entities/balance.entity.js';
import { Transaction } from '../src/credits/entities/transaction.entity.js';
import { User } from '../src/credits/entities/user.entity.js';
import { db } from './setup.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const UNKNOWN = '00000000-0000-4000-8000-0000000000ff';
const MAX = Number.MAX_SAFE_INTEGER;

let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await db.getRepository(User).insert({ id: ALICE, name: 'Alice' });
  await db.getRepository(Balance).insert({ userId: ALICE, balance: 0 });
});

async function call(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) };
}

type PostOptions = { key?: string | null; raw?: string; contentType?: string; userId?: string };

function post(kind: 'grants' | 'spends', body: unknown, options: PostOptions = {}) {
  const { key = crypto.randomUUID(), raw, contentType = 'application/json' } = options;
  const headers: Record<string, string> = { 'content-type': contentType };
  if (key !== null) headers['idempotency-key'] = key;
  return call(`/api/users/${options.userId ?? ALICE}/${kind}`, {
    method: 'POST',
    headers,
    body: raw ?? JSON.stringify(body),
  });
}

const error = (statusCode: number, code: string) => ({
  statusCode,
  code,
  message: expect.any(String),
});

async function expectNothingSaved() {
  expect(await db.getRepository(Transaction).count()).toBe(0);
}

describe('grants and spends', () => {
  it('returns 201 with the transaction, then 200 with the same one on replay', async () => {
    const first = await post('grants', { amount: 100, description: '  welcome  ' }, { key: 'k' });
    const replay = await post('grants', { amount: 100, description: 'welcome' }, { key: 'k' });

    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      id: expect.any(String),
      type: 'grant',
      amount: 100,
      balanceAfter: 100,
      description: 'welcome',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
  });

  it('treats a blank description the same as none', async () => {
    const first = await post('grants', { amount: 1, description: '   ' }, { key: 'k' });
    const replay = await post('grants', { amount: 1 }, { key: 'k' });

    expect(first.body.description).toBeNull();
    expect(replay.status).toBe(200);
  });

  it('charges once across 20 parallel spends with one key', async () => {
    await post('grants', { amount: 100 });

    const results = await Promise.all(
      Array.from({ length: 20 }, () => post('spends', { amount: 10 }, { key: 'same' })),
    );

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([...Array(19).fill(200), 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect((await db.getRepository(Balance).findOneByOrFail({ userId: ALICE })).balance).toBe(90);
    expect(await db.getRepository(Transaction).countBy({ type: 'spend' })).toBe(1);
  });

  it('reports insufficient balance, conflicts, the balance limit and unknown users', async () => {
    await post('grants', { amount: 5 }, { key: 'g' });

    const insufficient = await post('spends', { amount: 6 });
    const conflict = await post('grants', { amount: 7 }, { key: 'g' });
    const limit = await post('grants', { amount: MAX });
    const unknown = await post('spends', { amount: 1 }, { userId: UNKNOWN });

    expect(insufficient.body).toEqual(error(422, 'INSUFFICIENT_BALANCE'));
    expect(conflict.body).toEqual(error(409, 'IDEMPOTENCY_CONFLICT'));
    expect(limit.body).toEqual(error(422, 'BALANCE_LIMIT_EXCEEDED'));
    expect(unknown.body).toEqual(error(404, 'USER_NOT_FOUND'));
  });
});

describe('request validation', () => {
  it.each([
    ['missing', null],
    ['empty', ''],
    ['only spaces', '   '],
  ])('rejects a %s idempotency key', async (_, key) => {
    const response = await post('grants', { amount: 1 }, { key });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(error(400, 'IDEMPOTENCY_KEY_REQUIRED'));
    await expectNothingSaved();
  });

  it('accepts a 255 character key and rejects a 256 character one', async () => {
    const ok = await post('grants', { amount: 1 }, { key: 'k'.repeat(255) });
    const tooLong = await post('grants', { amount: 1 }, { key: 'k'.repeat(256) });

    expect(ok.status).toBe(201);
    expect(tooLong.body).toEqual(error(400, 'VALIDATION_ERROR'));
    expect(await db.getRepository(Transaction).count()).toBe(1);
  });

  it.each([
    ['zero', '{"amount":0}'],
    ['negative', '{"amount":-1}'],
    ['fractional', '{"amount":1.5}'],
    ['a string', '{"amount":"10"}'],
    ['above the safe maximum', '{"amount":9007199254740992}'],
    ['null', '{"amount":null}'],
    ['missing', '{}'],
  ])('rejects an amount that is %s', async (_, raw) => {
    const response = await post('grants', null, { raw });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(error(400, 'VALIDATION_ERROR'));
    await expectNothingSaved();
  });

  it.each([
    ['malformed JSON', '{"amount":'],
    ['a null body', 'null'],
    ['a number body', '5'],
    ['an empty array body', '[]'],
    ['an array body', '[{"amount":1}]'],
    ['an empty body', ''],
    ['an unknown field', '{"amount":1,"userId":"x"}'],
    ['a non-string description', '{"amount":1,"description":5}'],
    ['a description over 200 characters', JSON.stringify({ amount: 1, description: 'a'.repeat(201) })],
    ['a NUL in the description', '{"amount":1,"description":"a\\u0000b"}'],
    ['a lone surrogate in the description', '{"amount":1,"description":"a\\ud800b"}'],
  ])('rejects %s', async (_, raw) => {
    const response = await post('grants', null, { raw });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(error(400, 'VALIDATION_ERROR'));
    await expectNothingSaved();
  });

  it('counts description length in characters, as the column does', async () => {
    const emoji = '❤️'.repeat(100); // 200 code points
    const ok = await post('grants', { amount: 1, description: emoji });
    const tooLong = await post('grants', { amount: 1, description: `${emoji}a` });

    expect(ok.status).toBe(201);
    expect(tooLong.status).toBe(400);
  });

  it('rejects a body that is not sent as JSON', async () => {
    const response = await post('grants', null, { raw: 'amount=1', contentType: 'text/plain' });

    expect(response.body).toEqual(error(400, 'VALIDATION_ERROR'));
  });

  it('keeps the error shape for an oversized body', async () => {
    const response = await post('grants', { amount: 1, description: 'a'.repeat(200_000) });

    expect(response.status).toBe(413);
    expect(response.body).toEqual(error(413, 'VALIDATION_ERROR'));
  });

  it.each(['not-a-uuid', '%zz'])('rejects the user id %s', async (userId) => {
    const response = await post('grants', { amount: 1 }, { userId });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(error(400, 'VALIDATION_ERROR'));
  });

  it('keeps the error shape for an unknown route', async () => {
    const response = await call('/api/nope');

    expect(response.body).toEqual(error(404, 'NOT_FOUND'));
  });
});

describe('unexpected errors', () => {
  it('returns a generic 500 without SQL or stack details, and logs it', async () => {
    const log = vi.spyOn(Logger.prototype, 'error');
    await db.query('ALTER TABLE transactions RENAME TO transactions_hidden');
    try {
      const response = await post('grants', { amount: 1 });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Internal server error.',
      });
      expect(response.text).not.toMatch(/transactions|SELECT|relation|QueryFailed|\bat\b/i);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('relation "transactions"'));
    } finally {
      await db.query('ALTER TABLE transactions_hidden RENAME TO transactions');
      log.mockRestore();
    }
  });
});

describe('users', () => {
  it('lists users with balances, ordered by name and then id', async () => {
    const extra = [
      { id: '00000000-0000-4000-8000-0000000000c2', name: 'Bob' },
      { id: '00000000-0000-4000-8000-0000000000c1', name: 'Bob' },
      { id: '00000000-0000-4000-8000-0000000000d0', name: 'Aaron' },
    ];
    for (const user of extra) {
      await db.getRepository(User).insert(user);
      await db.getRepository(Balance).insert({ userId: user.id, balance: 0 });
    }
    await post('grants', { amount: 42 });

    const response = await call('/api/users');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { id: extra[2].id, name: 'Aaron', balance: 0 },
      { id: ALICE, name: 'Alice', balance: 42 },
      { id: extra[1].id, name: 'Bob', balance: 0 },
      { id: extra[0].id, name: 'Bob', balance: 0 },
    ]);
  });

  it('returns one user', async () => {
    const response = await call(`/api/users/${ALICE}`);

    expect(response.body).toEqual({ id: ALICE, name: 'Alice', balance: 0 });
  });

  it.each(['', '/transactions'])('rejects an unknown or malformed id for %s', async (suffix) => {
    const unknown = await call(`/api/users/${UNKNOWN}${suffix}`);
    const malformed = await call(`/api/users/nope${suffix}`);

    expect(unknown.body).toEqual(error(404, 'USER_NOT_FOUND'));
    expect(malformed.body).toEqual(error(400, 'VALIDATION_ERROR'));
  });
});

describe('transaction history', () => {
  const history = (query = '') => call(`/api/users/${ALICE}/transactions${query}`);

  async function grantRows(count: number) {
    for (let i = 1; i <= count; i++) await post('grants', { amount: i }, { key: `row-${i}` });
  }

  it('is empty for a new user', async () => {
    const response = await history();

    expect(response.body).toEqual({ items: [], nextCursor: null });
  });

  it('pages newest first without repeats, even when rows arrive between pages', async () => {
    await grantRows(45);

    const first = await history();
    await post('grants', { amount: 1000 });
    const second = await history(`?before=${first.body.nextCursor}`);
    const third = await history(`?before=${second.body.nextCursor}`);

    const pages = [first, second, third].map((page) => page.body.items);
    expect(pages.map((items) => items.length)).toEqual([20, 20, 5]);
    expect(pages.flat().map((item) => item.amount)).toEqual(
      Array.from({ length: 45 }, (_, i) => 45 - i),
    );
    expect(third.body.nextCursor).toBeNull();
    expect(Object.keys(pages[0][0])).toEqual([
      'id',
      'type',
      'amount',
      'balanceAfter',
      'description',
      'createdAt',
    ]);
  });

  it('honours the limit and reports no next page when the last one is full', async () => {
    await grantRows(3);

    const all = await history('?limit=3');
    const one = await history('?limit=1');
    const max = await history('?limit=100');

    expect(all.body.nextCursor).toBeNull();
    expect(one.body).toEqual({ items: [expect.anything()], nextCursor: one.body.items[0].id });
    expect(max.status).toBe(200);
  });

  it('accepts the largest bigint as a cursor', async () => {
    const response = await history('?before=9223372036854775807');

    expect(response.status).toBe(200);
  });

  it.each([
    'limit=0',
    'limit=-1',
    'limit=101',
    'limit=abc',
    'limit=1.5',
    'limit=',
    'limit=1&limit=2',
    'before=abc',
    'before=0',
    'before=-1',
    'before=99999999999999999999',
    'before=9223372036854775808',
    'before=',
    'before=1&before=2',
    'page=2',
  ])('rejects ?%s', async (query) => {
    const response = await history(`?${query}`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual(error(400, 'VALIDATION_ERROR'));
  });
});
