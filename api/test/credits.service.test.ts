import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { CreditsService, type ApplyInput } from '../src/credits/credits.service.js';
import { Balance } from '../src/credits/entities/balance.entity.js';
import { Transaction } from '../src/credits/entities/transaction.entity.js';
import { User } from '../src/credits/entities/user.entity.js';
import { db } from './setup.js';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const UNKNOWN = '00000000-0000-4000-8000-0000000000ff';
const MAX = Number.MAX_SAFE_INTEGER;

const service = new CreditsService(db);

function input(idempotencyKey: string, amount: number, overrides: Partial<ApplyInput> = {}) {
  return { userId: ALICE, amount, description: null, idempotencyKey, ...overrides };
}

async function balanceOf(userId = ALICE) {
  return (await db.getRepository(Balance).findOneByOrFail({ userId })).balance;
}

function rowCount(userId = ALICE) {
  return db.getRepository(Transaction).countBy({ userId });
}

async function grantsMinusSpends(userId = ALICE) {
  const [row] = await db.query(
    `SELECT COALESCE(SUM(CASE type WHEN 'grant' THEN amount ELSE -amount END), 0) AS total
     FROM transactions WHERE user_id = $1`,
    [userId],
  );
  return Number(row.total);
}

async function expectLedger(balance: number, rows: number, userId = ALICE) {
  expect(await balanceOf(userId)).toBe(balance);
  expect(await rowCount(userId)).toBe(rows);
  expect(await grantsMinusSpends(userId)).toBe(balance);
}

const insufficient = { status: 422, response: { code: 'INSUFFICIENT_BALANCE' } };
const conflict = { status: 409, response: { code: 'IDEMPOTENCY_CONFLICT' } };

beforeEach(async () => {
  await db.getRepository(User).insert([
    { id: ALICE, name: 'Alice' },
    { id: BOB, name: 'Bob' },
  ]);
  await db.getRepository(Balance).insert([
    { userId: ALICE, balance: 0 },
    { userId: BOB, balance: 0 },
  ]);
});

describe('grant and spend', () => {
  it('records the same new balance on the balance row and the transaction', async () => {
    const granted = await service.grant(input('g', 100, { description: 'welcome' }));
    const spent = await service.spend(input('s', 30));

    expect(granted.replayed).toBe(false);
    expect(granted.transaction).toMatchObject({
      type: 'grant',
      amount: 100,
      balanceAfter: 100,
      description: 'welcome',
    });
    expect(spent.transaction).toMatchObject({ type: 'spend', amount: 30, balanceAfter: 70 });
    await expectLedger(70, 2);
  });

  it('never overspends across 20 parallel spends', async () => {
    await service.grant(input('seed', 100));

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => service.spend(input(`spend-${i}`, 10))),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(10);
    expect(failed).toHaveLength(10);
    for (const result of failed) expect(result.reason).toMatchObject(insufficient);

    await expectLedger(0, 11);
    const balancesAfter = succeeded.map((r) => r.value.transaction.balanceAfter);
    expect(balancesAfter.sort((a, b) => a - b)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90]);
  });

  it('charges once across 20 parallel spends with the same key', async () => {
    await service.grant(input('seed', 100));

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => service.spend(input('same-key', 10))),
    );

    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    const values = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    expect(values.filter((v) => !v.replayed)).toHaveLength(1);
    expect(new Set(values.map((v) => v.transaction.id)).size).toBe(1);
    await expectLedger(90, 2);
  });

  it('returns the original on retry even after the balance reaches 0', async () => {
    await service.grant(input('seed', 100));
    const first = await service.spend(input('all', 100));

    const retry = await service.spend(input('all', 100));

    expect(retry.replayed).toBe(true);
    expect(retry.transaction).toEqual(first.transaction);
    await expectLedger(0, 2);
  });

  it.each([
    ['amount', () => service.spend(input('k', 11, { description: 'a' }))],
    ['description', () => service.spend(input('k', 10, { description: 'b' }))],
    ['missing description', () => service.spend(input('k', 10))],
    ['type', () => service.grant(input('k', 10, { description: 'a' }))],
  ])('rejects a reused key with a different %s', async (_, reuse) => {
    await service.grant(input('seed', 100));
    await service.spend(input('k', 10, { description: 'a' }));

    await expect(reuse()).rejects.toMatchObject(conflict);

    await expectLedger(90, 2);
  });

  it('saves nothing for an insufficient spend and leaves the key usable', async () => {
    await service.grant(input('g1', 5));
    await expect(service.spend(input('k', 10))).rejects.toMatchObject(insufficient);
    await expectLedger(5, 1);

    await service.grant(input('g2', 5));
    const spent = await service.spend(input('k', 10));

    expect(spent.replayed).toBe(false);
    await expectLedger(0, 3);
  });

  it.each(['grant', 'spend'] as const)('rejects a %s for an unknown user', async (type) => {
    await expect(service[type](input('k', 1, { userId: UNKNOWN }))).rejects.toMatchObject({
      status: 404,
      response: { code: 'USER_NOT_FOUND' },
    });
    expect(await db.getRepository(Transaction).count()).toBe(0);
  });

  it('rejects a grant past the safe integer limit and allows one up to it', async () => {
    await service.grant(input('g1', MAX - 5));

    await expect(service.grant(input('g2', 6))).rejects.toMatchObject({
      status: 422,
      response: { code: 'BALANCE_LIMIT_EXCEEDED' },
    });
    await expectLedger(MAX - 5, 1);

    await service.grant(input('g2', 5));
    await expectLedger(MAX, 2);
  });

  it('keeps idempotency keys separate per user', async () => {
    const alice = await service.grant(input('k', 10));
    const bob = await service.grant(input('k', 20, { userId: BOB }));

    expect(bob.replayed).toBe(false);
    expect(bob.transaction.id).not.toBe(alice.transaction.id);
    await expectLedger(10, 1);
    await expectLedger(20, 1, BOB);
  });

  it('is provided by the application module', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    expect(moduleRef.get(CreditsService)).toBeInstanceOf(CreditsService);
    await moduleRef.close();
  });
});
