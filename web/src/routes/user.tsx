import { useState } from 'react';
import {
  Link,
  useLoaderData,
  useLocation,
  useNavigate,
  useParams,
  useRevalidator,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
} from 'react-router';
import {
  getTransactions,
  getUser,
  UnknownOutcomeError,
  type TransactionKind,
} from '../api.ts';
import { TokenForm } from '../components/TokenForm.tsx';
import { TransactionList } from '../components/TransactionList.tsx';
import { formatNumber, tokenWord } from '../format.ts';
import type { ActionResult } from '../operation.ts';
import { sendOperation } from '../pending.ts';
import { ErrorPanel } from './error.tsx';

export async function userLoader({ params, request }: LoaderFunctionArgs) {
  const userId = params.userId!;
  const before = new URL(request.url).searchParams.get('before');
  try {
    const [user, page] = await Promise.all([
      getUser(userId, request.signal),
      getTransactions(userId, before, request.signal),
    ]);
    return { ok: true as const, user, page };
  } catch (error) {
    // Returned, not thrown: an error page would unmount the forms and lose
    // unsent input and messages. Sent operations are saved, see pending.ts.
    // A refusal such as "user not found" still throws.
    if (error instanceof UnknownOutcomeError) return { ok: false as const };
    throw error;
  }
}

export async function userAction({ params, request }: ActionFunctionArgs): Promise<ActionResult> {
  const form = await request.formData();
  return sendOperation(params.userId!, form.get('kind') as TransactionKind, {
    key: String(form.get('key')),
    amount: String(form.get('amount')),
    description: String(form.get('description')),
  });
}

export function userShouldRevalidate({
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  // The server is probably unreachable; wait for the retry instead of reloading.
  if ((actionResult as ActionResult | undefined)?.outcome === 'unknown') return false;
  return defaultShouldRevalidate;
}

export function UserRoute() {
  // A separate instance per user, so form state never carries over.
  return <UserPage key={useParams().userId} />;
}

function UserPage() {
  // The id as the action sees it, which is what saved operations are filed under.
  const userId = useParams().userId!;
  const result = useLoaderData<typeof userLoader>();
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const before = searchParams.get('before');

  // Keep showing the last page that loaded if a later reload fails.
  const [lastLoaded, setLastLoaded] = useState(result.ok ? result : null);
  if (result.ok && result !== lastLoaded) setLastLoaded(result);
  const data = result.ok ? result : lastLoaded;

  if (!data) {
    return <ErrorPanel title="This user could not be loaded" message="The server did not answer." />;
  }

  // The new transaction is on the newest page.
  function showNewest() {
    if (before !== null) navigate(pathname);
  }

  return (
    <>
      <p className="back">
        <Link to="/">All users</Link>
      </p>

      <section className="balance" aria-label="Current balance">
        <h1>{data.user.name}</h1>
        <p className="balance-figure">
          <strong>{formatNumber(data.user.balance)}</strong> {tokenWord(data.user.balance)}
        </p>
      </section>

      {!result.ok && (
        <div className="notice warning" role="alert">
          <p>Could not refresh. The balance and history below may be out of date.</p>
          <button type="button" className="secondary" onClick={() => revalidator.revalidate()}>
            {revalidator.state === 'loading' ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      )}

      <div className="forms">
        <TokenForm userId={userId} kind="grant" onSuccess={showNewest} />
        <TokenForm userId={userId} kind="spend" onSuccess={showNewest} />
      </div>

      <TransactionList page={data.page} isOlderPage={before !== null} />
    </>
  );
}
