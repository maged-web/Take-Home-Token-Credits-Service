import { Link } from 'react-router';
import type { TransactionPage } from '../api.ts';
import { formatDate, formatNumber } from '../format.ts';

const TYPE = { grant: 'Grant', spend: 'Spend' };

export function TransactionList({
  page,
  isOlderPage,
}: {
  page: TransactionPage;
  isOlderPage: boolean;
}) {
  return (
    <section className="panel history" aria-labelledby="history-title">
      <h2 id="history-title">History</h2>

      {page.items.length === 0 ? (
        <p className="empty">
          {isOlderPage
            ? 'There are no older transactions.'
            : 'No transactions yet. Grant tokens to get started.'}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Transaction</th>
              <th scope="col" className="number">
                Amount
              </th>
              <th scope="col" className="number">
                Balance
              </th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <span className="what">{item.description ?? TYPE[item.type]}</span>
                  <span className="when">
                    {item.description !== null && `${TYPE[item.type]}, `}
                    <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                  </span>
                </td>
                <td className={`number amount ${item.type}`}>
                  {item.type === 'grant' ? '+' : '−'}
                  {formatNumber(item.amount)}
                </td>
                <td className="number balance-after">{formatNumber(item.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {(isOlderPage || page.nextCursor) && (
        <nav className="pager" aria-label="History pages">
          {isOlderPage && <Link to=".">Back to newest</Link>}
          {page.nextCursor && <Link to={`?before=${page.nextCursor}`}>Older transactions</Link>}
        </nav>
      )}
    </section>
  );
}
