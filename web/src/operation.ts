// The idempotency key rules for one grant or spend form, as pure functions.
// One key stands for one intended operation, not one click.
import { ApiError } from './api.ts';

export type Outcome = 'success' | 'insufficient' | 'rejected' | 'unknown';

export type ActionResult = { outcome: Outcome; message: string };

export type Operation = {
  key: string;
  amount: string;
  description: string;
  phase: 'idle' | 'pending' | Outcome;
  message: string | null;
};

// What goes on the wire, and what is saved until the server gives a definite answer.
export type SentOperation = Pick<Operation, 'key' | 'amount' | 'description'>;

const UNKNOWN_MESSAGE =
  'We could not confirm this went through. The balance shown may be out of date. ' +
  'Retrying is safe: it is applied only once.';

type MakeKey = () => string;

export function newOperation(makeKey: MakeKey): Operation {
  return { key: makeKey(), amount: '', description: '', phase: 'idle', message: null };
}

// A saved operation had no definite answer, so it comes back as unknown.
export function restore(saved: SentOperation | null, makeKey: MakeKey): Operation {
  if (!saved) return newOperation(makeKey);
  return { ...saved, phase: 'unknown', message: UNKNOWN_MESSAGE };
}

// While pending or unknown, the key may already be applied with these values,
// so they must not change.
export function fieldsLocked({ phase }: Operation): boolean {
  return phase === 'pending' || phase === 'unknown';
}

export function edit(
  operation: Operation,
  changes: Partial<Pick<Operation, 'amount' | 'description'>>,
  makeKey: MakeKey,
): Operation {
  if (fieldsLocked(operation)) return operation;
  const next = { ...operation, ...changes };
  if (next.amount === operation.amount && next.description === operation.description) {
    return operation;
  }
  return { ...next, key: makeKey(), phase: 'idle', message: null };
}

// First submit and retry are the same thing: same key, same values.
export function submit(operation: Operation): Operation {
  if (operation.phase === 'pending') return operation;
  return { ...operation, phase: 'pending', message: null };
}

export function settle(operation: Operation, result: ActionResult, makeKey: MakeKey): Operation {
  if (operation.phase !== 'pending') return operation;
  const next = { ...operation, phase: result.outcome, message: result.message };
  switch (result.outcome) {
    case 'success':
      return { ...next, key: makeKey(), amount: '', description: '' };
    case 'rejected':
      return { ...next, key: makeKey() };
    case 'insufficient':
    case 'unknown':
      return next;
  }
}

export function outcomeFromError(error: unknown): ActionResult {
  if (error instanceof ApiError) {
    const outcome = error.code === 'INSUFFICIENT_BALANCE' ? 'insufficient' : 'rejected';
    return { outcome, message: error.message };
  }
  return { outcome: 'unknown', message: UNKNOWN_MESSAGE };
}

// Digits only. Number() alone would accept "1e3", "0x10" and " 10 ".
export function parseAmount(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const amount = Number(text);
  return Number.isSafeInteger(amount) && amount >= 1 ? amount : null;
}
