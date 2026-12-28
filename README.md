# Token Credits Service

A small app for managing users' token balances. You can grant tokens to a user, spend them, and see
the balance and full history. A user can never spend more than they have, and retrying a spend never
charges it twice. A reconciliation page checks every balance against its history.

NestJS API, React single-page app, PostgreSQL. The design decisions are in [NOTES.md](NOTES.md).

![A user's page with the balance, the grant and spend forms, and the history](docs/user-page.png)

## Prerequisites

- Docker, running, with Docker Compose v2
- Node.js 24.11 or newer (recommended). Node 22.13 or newer in the 22 line is also allowed.

The commands below are the same on Windows, macOS and Linux.

## Setup

```
git clone https://github.com/maged-web/Take-Home-Token-Credits-Service.git
cd Take-Home-Token-Credits-Service
docker compose up -d --wait
npm ci
npm run migrate
npm run seed
```

This starts PostgreSQL, creates the tables and adds three users (Alice, Bob and Carol) with a balance
of 0. No `.env` file is needed. The seed is safe to run again.

## Run

Use two terminals, both in the project folder:

```
npm run start:dev -w api
```

```
npm run dev -w web
```

Then open http://localhost:5173.

## Test

The tests need the database container, but not the running app. API tests use a separate database,
`credits_test`, and create its tables themselves.

```
npm test -w api
npm test -w web
```

## Build

```
npm run build -w api
npm run build -w web
```

The output goes to `api/dist` and `web/dist`.

## Ports

| Port | Used by |
|---|---|
| 5173 | Web app (Vite). It forwards `/api` to the API. |
| 3000 | API |
| 5433 | PostgreSQL, on this machine only. Not 5432, to avoid a clash with a local install. |

## API

| Method and path | Result |
|---|---|
| `GET /api/users` | All users with balances |
| `GET /api/users/:id` | One user with their balance |
| `GET /api/users/:id/transactions?before=&limit=` | History, newest first: `{ items, nextCursor }`. `limit` is 1 to 100, default 20. |
| `POST /api/users/:id/grants` | Adds tokens |
| `POST /api/users/:id/spends` | Spends tokens |
| `GET /api/reconciliation` | `{ checkedUsers, mismatches }` |

Both `POST` routes take `{ "amount": 10, "description": "optional" }` and require an
`Idempotency-Key` header of 1 to 255 characters. A new operation returns `201`. Repeating it with the
same key returns `200` and the original transaction.

Errors look like `{ statusCode, code, message }`:

| Status | Codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `IDEMPOTENCY_KEY_REQUIRED` |
| 404 | `USER_NOT_FOUND`, `NOT_FOUND` |
| 409 | `IDEMPOTENCY_CONFLICT`: the key was already used for a different request |
| 422 | `INSUFFICIENT_BALANCE`, `BALANCE_LIMIT_EXCEEDED` |
| 500 | `INTERNAL_ERROR`: something unexpected failed. The details are logged, not returned. |

## Troubleshooting

- **The API or tests cannot connect to the database.** Check that `docker compose ps` shows
  `postgres` as healthy. If not, run `docker compose up -d --wait` again.
- **Port 5433 is taken.** Change it in `docker-compose.yml`, then set `DATABASE_URL` and
  `TEST_DATABASE_URL` to match. The defaults are
  `postgres://credits:credits@localhost:5433/credits` and the same address ending in `credits_test`.
- **Port 3000 is taken.** Set `PORT` for the API and change the address in `web/vite.config.ts`.
- **The web app says the server did not answer.** The API is not running, or is still starting.
- **The user list is empty, or tables are missing.** Run `npm run migrate`, then `npm run seed`.
- **Start again from an empty database.** `docker compose down -v` deletes all local data. Then
  repeat the setup from `docker compose up -d --wait`.
