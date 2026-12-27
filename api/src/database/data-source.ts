import 'reflect-metadata';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { Balance } from '../credits/entities/balance.entity.js';
import { Transaction } from '../credits/entities/transaction.entity.js';
import { User } from '../credits/entities/user.entity.js';
import { InitialSchema1798400000000 } from './migrations/1798400000000-InitialSchema.js';

const DEFAULT_URL = 'postgres://credits:credits@localhost:5433/credits';

export function createDataSourceOptions(
  url = process.env.DATABASE_URL ?? DEFAULT_URL,
): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [User, Balance, Transaction],
    migrations: [InitialSchema1798400000000],
    synchronize: false,
  };
}

// Used by the TypeORM CLI.
export default new DataSource(createDataSourceOptions());
