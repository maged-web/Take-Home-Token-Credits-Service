import { Link, useLoaderData, type LoaderFunctionArgs } from 'react-router';
import { getUsers } from '../api.ts';
import { formatNumber, tokenWord } from '../format.ts';

export function usersLoader({ request }: LoaderFunctionArgs) {
  return getUsers(request.signal);
}

export function Users() {
  const users = useLoaderData<typeof usersLoader>();

  return (
    <>
      <h1>Users</h1>
      {users.length === 0 ? (
        <p className="panel empty">No users yet. Run the seed script to add some.</p>
      ) : (
        <ul className="panel user-list">
          {users.map((user) => (
            <li key={user.id}>
              <Link to={`/users/${user.id}`}>
                <span className="user-row">
                  <span className="user-name">{user.name}</span>
                  <span className="user-balance">
                    <strong>{formatNumber(user.balance)}</strong> {tokenWord(user.balance)}
                  </span>
                </span>
                <span className="user-arrow" aria-hidden="true">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
