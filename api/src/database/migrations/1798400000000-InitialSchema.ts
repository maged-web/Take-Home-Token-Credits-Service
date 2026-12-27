import type { MigrationInterface, QueryRunner } from 'typeorm';

const MAX = '9007199254740991'; // Number.MAX_SAFE_INTEGER

export class InitialSchema1798400000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id uuid NOT NULL DEFAULT gen_random_uuid(),
        name text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users" PRIMARY KEY (id)
      )`);

    await queryRunner.query(`
      CREATE TABLE balances (
        user_id uuid NOT NULL,
        balance bigint NOT NULL DEFAULT 0,
        CONSTRAINT "PK_balances" PRIMARY KEY (user_id),
        CONSTRAINT "FK_balances_user" FOREIGN KEY (user_id) REFERENCES users (id),
        CONSTRAINT "CHK_balances_balance_range" CHECK (balance >= 0 AND balance <= ${MAX})
      )`);

    await queryRunner.query(`
      CREATE TABLE transactions (
        id bigint GENERATED ALWAYS AS IDENTITY,
        user_id uuid NOT NULL,
        type text NOT NULL,
        amount bigint NOT NULL,
        balance_after bigint NOT NULL,
        idempotency_key varchar(255) NOT NULL,
        description varchar(200),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "PK_transactions" PRIMARY KEY (id),
        CONSTRAINT "UQ_transactions_user_key" UNIQUE (user_id, idempotency_key),
        CONSTRAINT "FK_transactions_user" FOREIGN KEY (user_id) REFERENCES users (id),
        CONSTRAINT "CHK_transactions_type" CHECK (type IN ('grant', 'spend')),
        CONSTRAINT "CHK_transactions_amount_range" CHECK (amount >= 1 AND amount <= ${MAX}),
        CONSTRAINT "CHK_transactions_balance_after_range"
          CHECK (balance_after >= 0 AND balance_after <= ${MAX})
      )`);

    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_user_id" ON transactions (user_id, id)`,
    );

    await queryRunner.query(`
      CREATE FUNCTION reject_transaction_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'transactions are append-only';
      END
      $$`);

    await queryRunner.query(`
      CREATE TRIGGER transactions_append_only
      BEFORE UPDATE OR DELETE ON transactions
      FOR EACH ROW EXECUTE FUNCTION reject_transaction_change()`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE transactions');
    await queryRunner.query('DROP FUNCTION reject_transaction_change()');
    await queryRunner.query('DROP TABLE balances');
    await queryRunner.query('DROP TABLE users');
  }
}
