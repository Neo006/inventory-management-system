import type { RouteObject } from 'react-router-dom';

import { LoginPage } from '../../features/auth/pages/LoginPage';
import { RequireAnonymous, RequireAuth, RequireRole } from './guards';
import { PlaceholderPage } from './PlaceholderPage';

// Access rules: architecture.md 5.4.
export const routes: RouteObject[] = [
  {
    element: <RequireAnonymous />,
    children: [{ path: '/login', element: <LoginPage /> }],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <PlaceholderPage page="dashboard" /> },
      { path: '/products', element: <PlaceholderPage page="products" /> },
      { path: '/categories', element: <PlaceholderPage page="categories" /> },
      { path: '/suppliers', element: <PlaceholderPage page="suppliers" /> },
      { path: '/stock', element: <PlaceholderPage page="stock" /> },
      { path: '/stock/history', element: <PlaceholderPage page="stockHistory" /> },
      { path: '/stock/in', element: <PlaceholderPage page="stockIn" /> },
      { path: '/stock/out', element: <PlaceholderPage page="stockOut" /> },
      {
        element: <RequireRole roles={['ADMIN']} />,
        children: [{ path: '/users', element: <PlaceholderPage page="users" /> }],
      },
      { path: '/forbidden', element: <PlaceholderPage page="forbidden" /> },
    ],
  },
  { path: '*', element: <PlaceholderPage page="notFound" /> },
];
