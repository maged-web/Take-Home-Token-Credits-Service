export type User = { id: string; name: string; balance: number };

export type TransactionKind = 'grant' | 'spend';

export type Transaction = {
  id: string;
  type: TransactionKind;
  amount: number;
  balanceAfter: number;
  description: string | null;
  createdAt: string;
};

export type TransactionPage = { items: Transaction[]; nextCursor: string | null };

export type Mismatch = {
  userId: string;
  name: string;
  balance: string | null;
  expected: string;
  difference: string;
};

export type Reconciliation = { checkedUsers: number; mismatches: Mismatch[] };

// The server answered and refused: nothing was saved.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

// No trustworthy answer: a write may or may not have been applied.
export class UnknownOutcomeError extends Error {}

const TIMEOUT_MS = 10_000;

export async function request<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = TIMEOUT_MS,
): Promise<{ status: number; data: T }> {
  // The signal stays attached to the response, so it also limits reading the body.
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;

  let status: number;
  let data: unknown;
  try {
    const response = await fetch(url, { ...init, signal });
    status = response.status;
    data = JSON.parse(await response.text());
  } catch (cause) {
    throw new UnknownOutcomeError('The server did not answer.', { cause });
  }

  if (status >= 200 && status < 300) return { status, data: data as T };

  const { code, message } = (data ?? {}) as { code?: unknown; message?: unknown };
  if (status >= 400 && status < 500 && typeof code === 'string' && typeof message === 'string') {
    throw new ApiError(status, code, message);
  }
  throw new UnknownOutcomeError(`The server answered with status ${status}.`);
}

const userPath = (userId: string) => `/api/users/${encodeURIComponent(userId)}`;

export async function getUsers(signal?: AbortSignal) {
  return (await request<User[]>('/api/users', { signal })).data;
}

export async function getUser(userId: string, signal?: AbortSignal) {
  return (await request<User>(userPath(userId), { signal })).data;
}

export async function getTransactions(userId: string, before: string | null, signal?: AbortSignal) {
  const query = before === null ? '' : `?${new URLSearchParams({ before })}`;
  const url = `${userPath(userId)}/transactions${query}`;
  return (await request<TransactionPage>(url, { signal })).data;
}

export async function getReconciliation(signal?: AbortSignal) {
  return (await request<Reconciliation>('/api/reconciliation', { signal })).data;
}

// No abort signal from the caller: cancelling a write would not undo it.
export async function applyTokens(
  userId: string,
  kind: TransactionKind,
  body: { amount: number; description: string },
  idempotencyKey: string,
) {
  const { status, data } = await request<Transaction>(`${userPath(userId)}/${kind}s`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
    body: JSON.stringify(body),
  });
  // Valid JSON that is not a transaction does not prove the write happened.
  if (typeof data?.id !== 'string') throw new UnknownOutcomeError('Unexpected response.');
  return { transaction: data, replayed: status === 200 };
}
