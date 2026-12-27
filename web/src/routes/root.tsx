import { Link, Outlet, useNavigation } from 'react-router';

export function Loading() {
  return (
    <p className="page-loading" role="status">
      Loading…
    </p>
  );
}

export function Root() {
  // Form submissions use fetchers, so this only tracks page loads.
  const loading = useNavigation().state === 'loading';

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          Token credits
        </Link>
        <span className="topbar-status" role="status">
          {loading ? 'Loading…' : ''}
        </span>
      </header>
      <main className="page" aria-busy={loading}>
        <Outlet />
      </main>
    </>
  );
}
