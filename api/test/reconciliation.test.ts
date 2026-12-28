import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CreditsService } from '../src/credits/credits.service.js';
import { Balance } from '../src/credits/entities/balance.entity.js';
import { User } from '../src/credits/entities/user.entity.js';
import { db } from './setup.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const MAX = Number.MAX_SAFE_INTEGER;

let app: INestApplication;
let baseUrl: string;
let credits: CreditsService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
  credits = app.get(CreditsService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await db.getRepository(User).insert([
    { id: ALICE, name: 'Alice' },
    { id: BOB, name: 'Bob' },
  ]);
  await db.getRepository(Balance).insert([
    { userId: ALICE, balance: 0 },
    { userId: BOB, balance: 0 },
  ]);
  const input = (amount: number) => ({
    userId: ALICE,
    amount,
    description: null,
    idempotencyKey: crypto.randomUUID(),
  });
  await credits.grant(input(100));
  await credits.spend(input(30));
});

async function reconcile() {
  const response = await fetch(`${baseUrl}/api/reconciliation`);
  expect(response.status).toBe(200);
  return response.json();
}

const setBalance = (userId: string, balance: number) =>
  db.query('UPDATE balances SET balance = $2 WHERE user_id = $1', [userId, balance]);

const snapshot = async () => ({
  balances: await db.query('SELECT * FROM balances ORDER BY user_id'),
  transactions: await db.query('SELECT * FROM transactions ORDER BY id'),
});

describe('reconciliation', () => {
  // Bob has no transactions, so this also covers a user without any history.
  it('reports no mismatches for clean data, including a user with no transactions', async () => {
    expect(await reconcile()).toEqual({ checkedUsers: 2, mismatches: [] });
  });

  it('reports a corrupted balance with the exact difference', async () => {
    await setBalance(ALICE, 95);

    expect(await reconcile()).toEqual({
      checkedUsers: 2,
      mismatches: [
        { userId: ALICE, name: 'Alice', balance: '95', expected: '70', difference: '25' },
      ],
    });
  });

  it('reports a balance on a user who has no transactions', async () => {
    await setBalance(BOB, 5);

    expect((await reconcile()).mismatches).toEqual([
      { userId: BOB, name: 'Bob', balance: '5', expected: '0', difference: '5' },
    ]);
  });

  it('reports a missing balance row, with or without transactions', async () => {
    await db.query('DELETE FROM balances');

    expect(await reconcile()).toEqual({
      checkedUsers: 2,
      mismatches: [
        { userId: ALICE, name: 'Alice', balance: null, expected: '70', difference: '-70' },
        { userId: BOB, name: 'Bob', balance: null, expected: '0', difference: '0' },
      ],
    });
  });

  it('returns totals beyond the safe integer range exactly', async () => {
    for (const key of ['a', 'b', 'c']) {
      await db.query(
        `INSERT INTO transactions (user_id, type, amount, balance_after, idempotency_key)
         VALUES ($1, 'grant', $2, $2, $3)`,
        [BOB, MAX, key],
      );
    }

    expect((await reconcile()).mismatches).toEqual([
      {
        userId: BOB,
        name: 'Bob',
        balance: '0',
        expected: '27021597764222973',
        difference: '-27021597764222973',
      },
    ]);
  });

  it('changes nothing', async () => {
    await setBalance(ALICE, 95);
    const before = await snapshot();

    await reconcile();
    await reconcile();

    expect(await snapshot()).toEqual(before);
  });
});
