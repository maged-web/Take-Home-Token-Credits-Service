import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useFetcher } from 'react-router';
import type { TransactionKind } from '../api.ts';
import {
  edit,
  fieldsLocked,
  parseAmount,
  restore,
  settle,
  submit,
  type ActionResult,
} from '../operation.ts';
import { loadSent } from '../pending.ts';

const makeKey = () => crypto.randomUUID();

const TEXT = {
  grant: { title: 'Grant tokens', button: 'Grant', busy: 'Granting…', retry: 'Retry grant' },
  spend: { title: 'Spend tokens', button: 'Spend', busy: 'Spending…', retry: 'Retry spend' },
};

export function TokenForm({
  userId,
  kind,
  onSuccess,
}: {
  userId: string;
  kind: TransactionKind;
  onSuccess: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  // An operation left over from before a reload or navigation comes back as unknown.
  const [operation, setOperation] = useState(() => restore(loadSent(userId, kind), makeKey));
  const [amountMissing, setAmountMissing] = useState(false);
  const handled = useRef<ActionResult>(undefined);
  const text = TEXT[kind];

  // Apply each result from the action exactly once.
  useEffect(() => {
    const result = fetcher.data;
    if (!result || handled.current === result) return;
    handled.current = result;
    setOperation((current) => settle(current, result, makeKey));
    if (result.outcome === 'success') onSuccess();
  }, [fetcher.data, onSuccess]);

  const locked = fieldsLocked(operation);
  const pending = operation.phase === 'pending';
  const invalid = operation.amount !== '' && parseAmount(operation.amount) === null;
  const amountError = invalid
    ? 'Use digits only, for example 150. The smallest amount is 1.'
    : amountMissing
      ? 'Enter an amount.'
      : null;

  function change(field: 'amount' | 'description', value: string) {
    setAmountMissing(false);
    setOperation((current) => edit(current, { [field]: value }, makeKey));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (parseAmount(operation.amount) === null) {
      setAmountMissing(operation.amount === '');
      return;
    }
    setOperation(submit(operation));
    const { key, amount, description } = operation;
    fetcher.submit({ kind, key, amount, description }, { method: 'post' });
  }

  const errorId = `${kind}-amount-error`;

  return (
    <form className={`panel token-form ${kind}`} onSubmit={handleSubmit} noValidate>
      <h2>{text.title}</h2>

      <label htmlFor={`${kind}-amount`}>Amount</label>
      <input
        id={`${kind}-amount`}
        inputMode="numeric"
        autoComplete="off"
        value={operation.amount}
        onChange={(event) => change('amount', event.target.value)}
        disabled={locked}
        aria-invalid={amountError !== null}
        aria-describedby={amountError ? errorId : undefined}
      />
      {amountError && (
        <p className="field-error" id={errorId}>
          {amountError}
        </p>
      )}

      <label htmlFor={`${kind}-description`}>Description (optional)</label>
      <input
        id={`${kind}-description`}
        maxLength={200}
        value={operation.description}
        onChange={(event) => change('description', event.target.value)}
        disabled={locked}
      />

      <button type="submit" disabled={pending}>
        {pending ? text.busy : operation.phase === 'unknown' ? text.retry : text.button}
      </button>

      {/* Both regions are always present, so screen readers announce what appears
          inside. They share one box so every message starts at the same height. */}
      <div>
        <div role="status">
          {operation.phase === 'success' && <p className="notice success">{operation.message}</p>}
        </div>
        <div role="alert">
          {(operation.phase === 'insufficient' || operation.phase === 'rejected') && (
            <p className="notice danger">{operation.message}</p>
          )}
          {operation.phase === 'unknown' && <p className="notice warning">{operation.message}</p>}
        </div>
      </div>
    </form>
  );
}
