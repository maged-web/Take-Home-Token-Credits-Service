import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Balance } from '../src/credits/entities/balance.entity.js';
import { Transaction } from '../src/credits/entities/transaction.entity.js';
import { User } from '../src/credits/entities/user.entity.js';
import { bigintTransformer } from '../src/database/bigint.transformer.js';
import { db } from './setup.js';

const userId = '00000000-0000-4000-8000-0000000000aa';

async function createUser(balance = 0) {
  await db.getRepository(User).insert({ id: userId, name: 'Test user' });
  await db.getRepository(Balance).insert({ userId, balance });
}

function insertGrant(idempotencyKey = 'key-1') {
  return db.getRepository(Transaction).insert({
    userId,
    type: 'grant',
    amount: 10,
    balanceAfter: 10,
    idempotencyKey,
    description: null,
  });
}

describe('application', () => {
  it('boots against the database', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    expect(moduleRef.get(DataSource).isInitialized).toBe(true);
    await moduleRef.close();
  });
});

describe('schema', () => {
  it('rejects a negative balance', async () => {
    await createUser(5);
    await expect(db.query('UPDATE balances SET balance = -1')).rejects.toThrow(
      'CHK_balances_balance_range',
    );
  });

  it('rejects a balance above the safe integer limit', async () => {
    await createUser();
    await expect(db.query('UPDATE balances SET balance = 9007199254740992')).rejects.toThrow(
      'CHK_balances_balance_range',
    );
  });

  it('rejects a non-positive amount', async () => {
    await createUser();
    await expect(
      db.query(
        `INSERT INTO transactions (user_id, type, amount, balance_after, idempotency_key)
         VALUES ($1, 'spend', 0, 0, 'k')`,
        [userId],
      ),
    ).rejects.toThrow('CHK_transactions_amount_range');
  });

  it('rejects a reused idempotency key for the same user', async () => {
    await createUser();
    await insertGrant();
    await expect(insertGrant()).rejects.toThrow('UQ_transactions_user_key');
  });

  it('rejects UPDATE on transactions', async () => {
    await createUser();
    await insertGrant();
    await expect(db.query('UPDATE transactions SET amount = 1')).rejects.toThrow('append-only');
  });

  it('rejects DELETE on transactions', async () => {
    await createUser();
    await insertGrant();
    await expect(db.query('DELETE FROM transactions')).rejects.toThrow('append-only');
  });

  it('matches the entities (no schema drift)', async () => {
    const pending = await db.driver.createSchemaBuilder().log();
    expect(pending.upQueries.map((q) => q.query)).toEqual([]);
  });
});

describe('bigint columns', () => {
  it('round-trips the maximum safe integer as a number', async () => {
    await createUser(Number.MAX_SAFE_INTEGER);
    const row = await db.getRepository(Balance).findOneByOrFail({ userId });
    expect(row.balance).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('refuses to read a value above the maximum safe integer', () => {
    expect(() => bigintTransformer.from('9007199254740992')).toThrow('safe integer');
  });
});
