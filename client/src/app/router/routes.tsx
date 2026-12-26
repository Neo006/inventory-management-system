import type { RouteObject } from 'react-router-dom';

import { PlaceholderPage } from './PlaceholderPage';

// Access rules (architecture.md 5.4) are added with authentication.
export const routes: RouteObject[] = [
  { path: '/login', element: <PlaceholderPage page="login" /> },
  { path: '/', element: <PlaceholderPage page="dashboard" /> },
  { path: '/products', element: <PlaceholderPage page="products" /> },
  { path: '/categories', element: <PlaceholderPage page="categories" /> },
  { path: '/suppliers', element: <PlaceholderPage page="suppliers" /> },
  { path: '/stock', element: <PlaceholderPage page="stock" /> },
  { path: '/stock/history', element: <PlaceholderPage page="stockHistory" /> },
  { path: '/stock/in', element: <PlaceholderPage page="stockIn" /> },
  { path: '/stock/out', element: <PlaceholderPage page="stockOut" /> },
  { path: '/users', element: <PlaceholderPage page="users" /> },
  { path: '/forbidden', element: <PlaceholderPage page="forbidden" /> },
  { path: '*', element: <PlaceholderPage page="notFound" /> },
];
