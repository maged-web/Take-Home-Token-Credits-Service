import 'reflect-metadata';
import { DataSource, type DataSourceOptions } from 'typeorm';

const DEFAULT_URL = 'postgres://credits:credits@localhost:5433/credits';

export function createDataSourceOptions(
  url = process.env.DATABASE_URL ?? DEFAULT_URL,
): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [],
    migrations: [],
    synchronize: false,
  };
}

// Used by the TypeORM CLI.
export default new DataSource(createDataSourceOptions());
