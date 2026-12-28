import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

// Amounts are decimal strings: a corrupted total can be larger than a number
// holds exactly, and the check has to report it rather than fail on it.
export type Mismatch = {
  userId: string;
  name: string;
  balance: string | null; // null when the user has no balance row
  expected: string; // grants minus spends
  difference: string; // balance minus expected, a missing balance counting as 0
};

export type Reconciliation = { checkedUsers: number; mismatches: Mismatch[] };

// One statement, so balances and transactions come from the same snapshot.
// Two queries could report false mismatches while spends are running.
// It starts from users, so none is skipped for lacking transactions or a balance.
const RECONCILE = `
  WITH totals AS (
    SELECT user_id, SUM(CASE type WHEN 'grant' THEN amount ELSE -amount END) AS expected
    FROM transactions
    GROUP BY user_id
  ),
  checked AS (
    SELECT u.id, u.name, b.balance, COALESCE(t.expected, 0) AS expected
    FROM users u
    LEFT JOIN balances b ON b.user_id = u.id
    LEFT JOIN totals t ON t.user_id = u.id
  )
  SELECT
    COUNT(*)::int AS "checkedUsers",
    COALESCE(
      json_agg(
        json_build_object(
          'userId', id,
          'name', name,
          'balance', balance::text,
          'expected', expected::text,
          'difference', (COALESCE(balance, 0) - expected)::text
        )
        ORDER BY name, id
      ) FILTER (WHERE balance IS DISTINCT FROM expected),
      '[]'
    ) AS mismatches
  FROM checked`;

@Injectable()
export class ReconciliationService {
  constructor(private readonly dataSource: DataSource) {}

  async check(): Promise<Reconciliation> {
    const [result] = await this.dataSource.query(RECONCILE);
    return result;
  }
}
