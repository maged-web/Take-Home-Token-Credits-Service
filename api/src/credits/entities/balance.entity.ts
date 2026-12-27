import { Check, Column, Entity, ForeignKey, PrimaryColumn } from 'typeorm';
import { bigintTransformer } from '../../database/bigint.transformer.js';
import { User } from './user.entity.js';

@Entity('balances')
@Check('CHK_balances_balance_range', 'balance >= 0 AND balance <= 9007199254740991')
export class Balance {
  @PrimaryColumn({ name: 'user_id', type: 'uuid', primaryKeyConstraintName: 'PK_balances' })
  @ForeignKey(() => User, { name: 'FK_balances_user' })
  userId: string;

  @Column({ type: 'bigint', default: 0, transformer: bigintTransformer })
  balance: number;
}
