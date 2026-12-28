// An operation that was sent but has no definite answer yet, kept in
// sessionStorage so a reload or a navigation cannot lose its idempotency key.
import { applyTokens, type TransactionKind } from './api.ts';
import { formatTokens } from './format.ts';
import { outcomeFromError, parseAmount, type ActionResult, type SentOperation } from './operation.ts';

const storageKey = (userId: string, kind: TransactionKind) =>
  `pending-operation:${userId}:${kind}`;

// Storage can be missing, blocked or full. That must not break the form, so
// every access is allowed to fail; the only loss is surviving a reload.
export function loadSent(userId: string, kind: TransactionKind): SentOperation | null {
  try {
    const text = sessionStorage.getItem(storageKey(userId, kind));
    if (text === null) return null;
    const sent = parseSent(text);
    if (!sent) sessionStorage.removeItem(storageKey(userId, kind));
    return sent;
  } catch {
    return null;
  }
}

function parseSent(text: string): SentOperation | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const { key, amount, description } = (value ?? {}) as Record<string, unknown>;
  const valid =
    typeof key === 'string' &&
    // The key goes into a header, so anything else could never be sent.
    /^[!-~]{1,255}$/.test(key) &&
    typeof amount === 'string' &&
    parseAmount(amount) !== null &&
    typeof description === 'string' &&
    description.length <= 200;
  return valid ? { key, amount, description } : null;
}

function saveSent(userId: string, kind: TransactionKind, sent: SentOperation) {
  try {
    sessionStorage.setItem(storageKey(userId, kind), JSON.stringify(sent));
  } catch {
    // See loadSent.
  }
}

// Only removes the entry for this key: a slow, older request must not erase a
// newer operation saved in the same slot.
function forgetSent(userId: string, kind: TransactionKind, key: string) {
  if (loadSent(userId, kind)?.key !== key) return;
  try {
    sessionStorage.removeItem(storageKey(userId, kind));
  } catch {
    // See loadSent.
  }
}

// Runs in the route action, which finishes even if the form is gone by then.
export async function sendOperation(
  userId: string,
  kind: TransactionKind,
  sent: SentOperation,
): Promise<ActionResult> {
  const amount = parseAmount(sent.amount)!;
  saveSent(userId, kind, sent);

  let result: ActionResult;
  try {
    const { replayed } = await applyTokens(
      userId,
      kind,
      { amount, description: sent.description },
      sent.key,
    );
    const done = `${kind === 'grant' ? 'Granted' : 'Spent'} ${formatTokens(amount)}.`;
    result = {
      outcome: 'success',
      message: replayed ? `${done} The first attempt had worked; it was applied once.` : done,
    };
  } catch (error) {
    result = outcomeFromError(error);
  }

  // Success, insufficient and rejected are definite answers. Unknown is not.
  if (result.outcome !== 'unknown') forgetSent(userId, kind, sent.key);
  return result;
}
