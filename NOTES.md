# Notes

## Assumptions

- There is no login. Anyone who can open the app can grant or spend for any user.
- Three users are seeded with a balance of 0 and no history, so all tokens come from real grants.
- Tokens are whole numbers. An amount or a balance can be at most 9,007,199,254,740,991, the largest
  integer JavaScript holds exactly.

## Stack

- **PostgreSQL:** I needed transactions, row locks and constraints, so the database itself helps
  protect the balance.
- **NestJS:** validation and error handling have a standard place, so the credit rules sit in one
  service.
- **React Router Data Mode:** the page reloads its data after a write, so the balance shown comes
  from the server and I did not need a state library.

## How a spend works

Everything happens in one database transaction:

1. **Lock** the user's balance row with `SELECT ... FOR UPDATE`.
2. **Check the key.** If this user already used it for the same request, return the original
   transaction. If it was a different request, return 409.
3. **Check the balance.** If it is too low, return 422 and save nothing.
4. **Write** the history row and the new balance.

A grant follows the same steps, with a maximum balance check in step 3. The key check comes first, so
retrying a spend that emptied the account returns the original, not an error.

I use **READ COMMITTED**. After waiting for the lock, the next query must see what
the previous request committed. I also tried REPEATABLE READ: parallel requests failed with
serialization errors (40001), so it would need retry logic.

## What each protection does

- **The lock prevents overspending.** Requests for one user run one at a time.
- **CHECK (balance >= 0) is only a safety net.** It stops a negative balance but does not catch lost
  updates, where two requests read the same balance and both write a valid result.
- **UNIQUE (user, key) is the backstop for duplicate charges.**
- **A trigger rejects UPDATE and DELETE on the history.**

To check this, I removed the lock and ran each parallel test five times, starting from a balance of 100:

| Without the lock | Result |
|---|---|
| 20 spends of 10, different keys | All 20 were accepted, 200 tokens in total. The balance ended at 70 or 90, and CHECK never fired. |
| 20 spends of 10, same key | Charged once, thanks to UNIQUE, but 6 to 9 requests failed with a database error. |

With the lock, exactly 10 of the 20 different spends succeed and the balance ends at 0. With the same
key, all 20 requests return the same transaction.

## Idempotency

- The browser creates the key. One key stands for one intended operation, not one click.
- If the outcome is unknown (timeout, network error or 5xx), the fields lock and the only action is
  Retry, with the same key. Changing the amount at that point could charge twice.
- The key and values are saved in sessionStorage before sending, so they survive a reload or leaving
  the page, and are removed once the server gives a definite answer.
- An insufficient spend leaves the key unused. The same key can succeed later, after a grant.

## The extra: reconciliation

I chose it because I store the balance as well as the history, and the two could disagree. It is one
SQL statement, so everything comes from one snapshot. It never fixes anything: a mismatch means a bug
or a manual change, the check cannot know which side is right, and a fix could hide the cause.

## Heavier use

I have not load-tested this. From the design:

- Users have separate row locks, but they share a connection pool (10 per API process by default).
  Requests waiting for one busy user's lock hold connections, so **one busy user can slow everyone**.
- I would first add a lock timeout, then a rate limit per user. If one user really needs more
  throughput, I would queue or batch their spends.
- Reconciliation scans all history, so it slows down as history grows. I would check only what is new
  since the last verified point.

## Known limits

- Closing the tab loses a saved key. If browser storage is blocked, a reload loses it too.
- After an unknown outcome the form stays locked until the server answers a Retry.
- If a Retry is refused while the first request is still on its way, the first could commit later.
- Reconciliation compares totals only, not the running balance on each history row.
- TRUNCATE bypasses the append-only trigger.
- I used the app only in desktop Chrome, including a narrow window. It is not tested in Firefox,
  Safari, screen readers or on real phones.

## With more time

I would add login with rules for who may grant, the lock timeout and rate limit, a load test,
automated browser tests for the retry flow (so far checked with a one-off script), holds, and
scheduled reconciliation with an alert.

## AI use

I made the design decisions and reviewed each phase; Claude Code wrote most of the code.
