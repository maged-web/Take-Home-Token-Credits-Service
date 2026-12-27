import type { DataSource } from 'typeorm';
import { Balance } from '../credits/entities/balance.entity.js';
import { User } from '../credits/entities/user.entity.js';

export const SEED_USERS = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Alice' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Bob' },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Carol' },
];

// Safe to rerun: existing users and balances are left untouched.
export async function seed(dataSource: DataSource): Promise<void> {
  await dataSource.transaction(async (manager) => {
    await manager.createQueryBuilder().insert().into(User).values(SEED_USERS).orIgnore().execute();
    await manager
      .createQueryBuilder()
      .insert()
      .into(Balance)
      .values(SEED_USERS.map((user) => ({ userId: user.id, balance: 0 })))
      .orIgnore()
      .execute();
  });
}
