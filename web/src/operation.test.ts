import { describe, expect, it } from 'vitest';
import { ApiError, UnknownOutcomeError } from './api.ts';
import {
  edit,
  fieldsLocked,
  newOperation,
  outcomeFromError,
  parseAmount,
  restore,
  settle,
  submit,
  type Operation,
  type Outcome,
} from './operation.ts';

function keys() {
  let n = 0;
  return () => `key-${++n}`;
}

// An operation with filled fields that has been sent once.
function sent(makeKey: () => string): Operation {
  return submit(edit(newOperation(makeKey), { amount: '10', description: 'coffee' }, makeKey));
}

function after(outcome: Outcome) {
  const makeKey = keys();
  const pending = sent(makeKey);
  return {
    pending,
    makeKey,
    settled: settle(pending, { outcome, message: outcome }, makeKey),
  };
}

describe('key rules', () => {
  it('submit: keeps the key and disables the form while pending', () => {
    const makeKey = keys();
    const filled = edit(newOperation(makeKey), { amount: '10' }, makeKey);

    const pending = submit(filled);

    expect(pending.key).toBe(filled.key);
    expect(pending.phase).toBe('pending');
    expect(fieldsLocked(pending)).toBe(true);
  });

  it('unknown: keeps the key and locks the fields', () => {
    const { pending, settled, makeKey } = after('unknown');

    expect(settled).toMatchObject({ key: pending.key, amount: '10', description: 'coffee' });
    expect(fieldsLocked(settled)).toBe(true);
    expect(edit(settled, { amount: '12' }, makeKey)).toBe(settled);
  });

  it('retry: sends the same key and values again', () => {
    const { pending, settled } = after('unknown');

    const retry = submit(settled);

    expect(retry).toMatchObject({ key: pending.key, amount: '10', phase: 'pending' });
  });

  it('insufficient: keeps the key and leaves the fields editable', () => {
    const { pending, settled } = after('insufficient');

    expect(settled).toMatchObject({ key: pending.key, amount: '10', message: 'insufficient' });
    expect(fieldsLocked(settled)).toBe(false);
    expect(submit(settled).key).toBe(pending.key);
  });

  it('rejected: takes a new key, keeps the values and stays editable', () => {
    const { pending, settled } = after('rejected');

    expect(settled.key).not.toBe(pending.key);
    expect(settled).toMatchObject({ amount: '10', description: 'coffee', message: 'rejected' });
    expect(fieldsLocked(settled)).toBe(false);
  });

  it.each(['amount', 'description'] as const)('editing the %s takes a new key', (field) => {
    const { settled, makeKey } = after('insufficient');

    const edited = edit(settled, { [field]: '5' }, makeKey);

    expect(edited.key).not.toBe(settled.key);
    expect(edited).toMatchObject({ [field]: '5', phase: 'idle', message: null });
  });

  it('an unchanged value is not an edit', () => {
    const { settled, makeKey } = after('insufficient');

    expect(edit(settled, { amount: '10' }, makeKey)).toBe(settled);
  });

  it('success: takes a new key and clears the fields', () => {
    const { pending, settled } = after('success');

    expect(settled.key).not.toBe(pending.key);
    expect(settled).toMatchObject({ amount: '', description: '', message: 'success' });
    expect(fieldsLocked(settled)).toBe(false);
  });

  it('ignores a second submit and a stale result', () => {
    const makeKey = keys();
    const pending = sent(makeKey);
    const done = settle(pending, { outcome: 'success', message: 'ok' }, makeKey);

    expect(submit(pending)).toBe(pending);
    expect(settle(done, { outcome: 'success', message: 'ok' }, makeKey)).toBe(done);
  });
});

describe('restore', () => {
  it('brings a saved operation back as unknown: same key, fields locked', () => {
    const saved = { key: 'saved-key', amount: '10', description: 'coffee' };

    const restored = restore(saved, keys());

    expect(restored).toMatchObject({ ...saved, phase: 'unknown' });
    expect(restored.message).toBe(outcomeFromError(new UnknownOutcomeError('timeout')).message);
    expect(fieldsLocked(restored)).toBe(true);
    expect(submit(restored).key).toBe('saved-key');
  });

  it('starts empty when nothing was saved', () => {
    expect(restore(null, keys())).toEqual(newOperation(keys()));
  });
});

describe('outcomeFromError', () => {
  it('maps INSUFFICIENT_BALANCE to insufficient', () => {
    const error = new ApiError(422, 'INSUFFICIENT_BALANCE', 'Insufficient balance.');

    expect(outcomeFromError(error)).toEqual({
      outcome: 'insufficient',
      message: 'Insufficient balance.',
    });
  });

  it.each([
    [400, 'VALIDATION_ERROR'],
    [404, 'USER_NOT_FOUND'],
    [409, 'IDEMPOTENCY_CONFLICT'],
    [422, 'BALANCE_LIMIT_EXCEEDED'],
  ])('maps a %i %s to rejected', (status, code) => {
    expect(outcomeFromError(new ApiError(status, code, 'no')).outcome).toBe('rejected');
  });

  it.each([new UnknownOutcomeError('timeout'), new TypeError('boom')])(
    'maps %s to unknown',
    (error) => {
      expect(outcomeFromError(error).outcome).toBe('unknown');
    },
  );
});

describe('the unknown message', () => {
  it('warns that the balance shown may be out of date', () => {
    const { message } = outcomeFromError(new UnknownOutcomeError('timeout'));

    expect(message).toContain('The balance shown may be out of date.');
  });
});

describe('parseAmount', () => {
  it.each([
    ['1', 1],
    ['150', 150],
    ['007', 7],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
  ])('accepts %s', (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });

  it.each(['', '0', '-1', '+1', '1.5', '1e3', '0x10', '1,000', ' 10', '10 ', 'abc', '9007199254740992'])(
    'rejects "%s"',
    (text) => {
      expect(parseAmount(text)).toBeNull();
    },
  );
});
