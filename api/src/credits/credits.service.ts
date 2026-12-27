import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, LessThan } from 'typeorm';
import { bigintTransformer } from '../database/bigint.transformer.js';
import { Balance } from './entities/balance.entity.js';
import { Transaction, type TransactionType } from './entities/transaction.entity.js';

export type ApplyInput = {
  userId: string;
  amount: number;
  description: string | null;
  idempotencyKey: string;
};

export type ApplyResult = { transaction: Transaction; replayed: boolean };

export type UserBalance = { id: string; name: string; balance: number };

export type TransactionPage = { items: Transaction[]; nextCursor: string | null };

const SELECT_USERS = `
  SELECT u.id, u.name, b.balance
  FROM users u
  JOIN balances b ON b.user_id = u.id`;

function toUserBalance(row: { id: string; name: string; balance: string }): UserBalance {
  return { id: row.id, name: row.name, balance: bigintTransformer.from(row.balance)! };
}

function userNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'USER_NOT_FOUND',
    message: 'User not found.',
  });
}

@Injectable()
export class CreditsService {
  constructor(private readonly dataSource: DataSource) {}

  grant(input: ApplyInput): Promise<ApplyResult> {
    return this.apply('grant', input);
  }

  spend(input: ApplyInput): Promise<ApplyResult> {
    return this.apply('spend', input);
  }

  async listUsers(): Promise<UserBalance[]> {
    // Names are not unique, so the id breaks ties.
    const rows = await this.dataSource.query(`${SELECT_USERS} ORDER BY u.name, u.id`);
    return rows.map(toUserBalance);
  }

  async getUser(userId: string): Promise<UserBalance> {
    const [row] = await this.dataSource.query(`${SELECT_USERS} WHERE u.id = $1`, [userId]);
    if (!row) throw userNotFound();
    return toUserBalance(row);
  }

  // Keyset pagination: ids only grow, so new rows never shift an older page.
  async listTransactions(
    userId: string,
    { before, limit }: { before?: string; limit: number },
  ): Promise<TransactionPage> {
    await this.getUser(userId);
    // One extra row tells us whether there is a next page.
    const rows = await this.dataSource.getRepository(Transaction).find({
      where: { userId, ...(before && { id: LessThan(before) }) },
      order: { id: 'DESC' },
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  }

  private apply(type: TransactionType, input: ApplyInput): Promise<ApplyResult> {
    const { userId, amount, description, idempotencyKey } = input;

    // READ COMMITTED is required: after waiting for the lock, the key lookup
    // must see what the previous lock holder committed.
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // 1. Lock the balance row (SELECT ... FOR UPDATE). Everything below is
      //    serialized per user.
      const current = await manager.findOne(Balance, {
        where: { userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) throw userNotFound();

      // 2. A known key is a retry: return the original, or refuse a different request.
      const existing = await manager.findOneBy(Transaction, { userId, idempotencyKey });
      if (existing) {
        const sameRequest =
          existing.type === type &&
          existing.amount === amount &&
          existing.description === description;
        if (!sameRequest) {
          throw new ConflictException({
            statusCode: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            message: 'This idempotency key was already used for a different request.',
          });
        }
        return { transaction: existing, replayed: true };
      }

      // 3. Check limits. Throwing rolls back, so nothing is saved and the key stays unused.
      //    Both checks subtract, so no intermediate value leaves the safe integer range.
      if (type === 'spend' && amount > current.balance) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'INSUFFICIENT_BALANCE',
          message: 'Insufficient balance.',
        });
      }
      if (type === 'grant' && amount > Number.MAX_SAFE_INTEGER - current.balance) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'BALANCE_LIMIT_EXCEEDED',
          message: 'This grant would exceed the maximum balance.',
        });
      }

      // 4. One computed value goes to both the transaction and the balance.
      const balanceAfter = type === 'grant' ? current.balance + amount : current.balance - amount;
      const transaction = manager.create(Transaction, {
        userId,
        type,
        amount,
        balanceAfter,
        idempotencyKey,
        description,
      });
      // insert() fills in the generated id and createdAt.
      await manager.insert(Transaction, transaction);
      await manager.update(Balance, { userId }, { balance: balanceAfter });

      return { transaction, replayed: false };
    });
  }
}
