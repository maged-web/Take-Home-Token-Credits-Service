import { Check, Column, Entity, ForeignKey, Index, PrimaryColumn, Unique } from 'typeorm';
import { bigintTransformer } from '../../database/bigint.transformer.js';
import { User } from './user.entity.js';

export type TransactionType = 'grant' | 'spend';

@Entity('transactions')
@Unique('UQ_transactions_user_key', ['userId', 'idempotencyKey'])
@Index('IDX_transactions_user_id', ['userId', 'id'])
@Check('CHK_transactions_type', `type IN ('grant', 'spend')`)
@Check('CHK_transactions_amount_range', 'amount >= 1 AND amount <= 9007199254740991')
@Check(
  'CHK_transactions_balance_after_range',
  'balance_after >= 0 AND balance_after <= 9007199254740991',
)
export class Transaction {
  // Stays a string: it is only ever used as an opaque id and cursor.
  @PrimaryColumn({
    type: 'bigint',
    generated: 'identity',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'PK_transactions',
  })
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  @ForeignKey(() => User, { name: 'FK_transactions_user' })
  userId: string;

  @Column({ type: 'text' })
  type: TransactionType;

  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount: number;

  @Column({ name: 'balance_after', type: 'bigint', transformer: bigintTransformer })
  balanceAfter: number;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 255 })
  idempotencyKey: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  description: string | null;

  // clock_timestamp(), not now(): now() is taken before waiting for the row lock.
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'clock_timestamp()' })
  createdAt: Date;
}
