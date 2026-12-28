import { Link, useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router';
import { getReconciliation } from '../api.ts';
import { formatDecimal, formatDifference, formatNumber } from '../format.ts';

export function reconciliationLoader({ request }: LoaderFunctionArgs) {
  return getReconciliation(request.signal);
}

export function Reconciliation() {
  const { checkedUsers, mismatches } = useLoaderData<typeof reconciliationLoader>();
  const revalidator = useRevalidator();
  const running = revalidator.state === 'loading';
  const users = checkedUsers === 1 ? 'user' : 'users';

  return (
    <>
      <div className="page-title">
        <h1>Reconciliation</h1>
        <button type="button" onClick={() => revalidator.revalidate()} disabled={running}>
          {running ? 'Running…' : 'Run again'}
        </button>
      </div>
      <p className="lead">
        Compares each user's stored balance with their grants minus their spends. It only reads;
        nothing is changed.
      </p>

      <section className="panel" aria-live="polite">
        <p className="checked">
          Checked {formatNumber(checkedUsers)} {users}.
        </p>

        {mismatches.length === 0 ? (
          <p className="notice success">All balances match the transaction history.</p>
        ) : (
          <>
            <p className="notice danger">
              {mismatches.length === 1
                ? '1 balance does not match its history.'
                : `${formatNumber(mismatches.length)} balances do not match their history.`}
            </p>
            <table className="mismatches">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col" className="number">
                    Balance
                  </th>
                  <th scope="col" className="number">
                    Expected
                  </th>
                  <th scope="col" className="number">
                    Difference
                  </th>
                </tr>
              </thead>
              <tbody>
                {mismatches.map((row) => (
                  <tr key={row.userId}>
                    <td>
                      {/* A user page needs a balance row, so there is none to link to. */}
                      {row.balance === null ? (
                        row.name
                      ) : (
                        <Link to={`/users/${row.userId}`}>{row.name}</Link>
                      )}
                    </td>
                    <td className="number" data-label="Balance">
                      {row.balance === null ? 'Missing' : formatDecimal(row.balance)}
                    </td>
                    <td className="number" data-label="Expected">
                      {formatDecimal(row.expected)}
                    </td>
                    <td className="number difference" data-label="Difference">
                      {formatDifference(row.difference)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </>
  );
}
