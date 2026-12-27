import { describe, expect, it } from 'vitest';
import { Balance } from '../src/credits/entities/balance.entity.js';
import { User } from '../src/credits/entities/user.entity.js';
import { seed } from '../src/database/seed.js';
import { db } from './setup.js';

describe('seed', () => {
  it('creates three users with empty balances, however often it runs', async () => {
    await seed(db);
    await seed(db);
    expect(await db.getRepository(User).count()).toBe(3);
    const balances = await db.getRepository(Balance).find();
    expect(balances.map((b) => b.balance)).toEqual([0, 0, 0]);
  });
});
