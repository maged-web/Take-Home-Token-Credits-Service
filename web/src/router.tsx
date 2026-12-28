import { createBrowserRouter } from 'react-router';
import { ErrorPage, NotFound } from './routes/error.tsx';
import { Reconciliation, reconciliationLoader } from './routes/reconciliation.tsx';
import { Loading, Root } from './routes/root.tsx';
import { userAction, userLoader, userShouldRevalidate, UserRoute } from './routes/user.tsx';
import { Users, usersLoader } from './routes/users.tsx';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: Root,
    HydrateFallback: Loading,
    children: [
      {
        // Errors render here, inside the page header.
        ErrorBoundary: ErrorPage,
        children: [
          { index: true, loader: usersLoader, Component: Users },
          {
            path: 'users/:userId',
            loader: userLoader,
            action: userAction,
            shouldRevalidate: userShouldRevalidate,
            Component: UserRoute,
          },
          { path: 'reconciliation', loader: reconciliationLoader, Component: Reconciliation },
          { path: '*', Component: NotFound },
        ],
      },
    ],
  },
]);
