import { Link, useRevalidator, useRouteError } from 'react-router';
import { ApiError } from '../api.ts';

export function ErrorPanel({ title, message }: { title: string; message: string }) {
  const revalidator = useRevalidator();
  const retrying = revalidator.state === 'loading';

  return (
    <section className="panel empty" role="alert">
      <h1>{title}</h1>
      <p>{message}</p>
      <p className="actions">
        <button type="button" onClick={() => revalidator.revalidate()} disabled={retrying}>
          {retrying ? 'Trying again…' : 'Try again'}
        </button>
        <Link to="/">See all users</Link>
      </p>
    </section>
  );
}

export function ErrorPage() {
  const error = useRouteError();
  return (
    <ErrorPanel
      title="This page could not be loaded"
      message={error instanceof ApiError ? error.message : 'The server did not answer.'}
    />
  );
}

export function NotFound() {
  return (
    <section className="panel empty">
      <h1>Page not found</h1>
      <p>
        <Link to="/">See all users</Link>
      </p>
    </section>
  );
}
