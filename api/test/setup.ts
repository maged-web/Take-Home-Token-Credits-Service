import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createDataSourceOptions } from '../src/database/data-source.js';

const url =
  process.env.TEST_DATABASE_URL ?? 'postgres://credits:credits@localhost:5433/credits_test';

// Tests truncate tables, so never point them at a real database.
const databaseName = new URL(url).pathname.slice(1);
if (!databaseName.endsWith('_test')) {
  // Name only: the URL holds the password.
  throw new Error(`Refusing to run tests: database name must end in "_test" (got "${databaseName}")`);
}
process.env.DATABASE_URL = url;

export const db = new DataSource(createDataSourceOptions(url));

beforeAll(async () => {
  await db.initialize();
  await db.runMigrations();
});

beforeEach(async () => {
  // TRUNCATE does not fire the append-only row trigger.
  await db.query('TRUNCATE transactions, balances, users RESTART IDENTITY CASCADE');
});

afterAll(async () => {
  await db.destroy();
});
