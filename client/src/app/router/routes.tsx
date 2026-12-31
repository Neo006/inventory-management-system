import type { RouteObject } from 'react-router-dom';

import { LoginPage } from '../../features/auth/pages/LoginPage';
import { CategoriesPage } from '../../features/categories/pages/CategoriesPage';
import { ProductDetailsPage } from '../../features/products/pages/ProductDetailsPage';
import { ProductsPage } from '../../features/products/pages/ProductsPage';
import { StockHistoryPage } from '../../features/stock-history/pages/StockHistoryPage';
import { StockInPage } from '../../features/stock/pages/StockInPage';
import { StockOutPage } from '../../features/stock/pages/StockOutPage';
import { StockPage } from '../../features/stock/pages/StockPage';
import { SuppliersPage } from '../../features/suppliers/pages/SuppliersPage';
import { UsersPage } from '../../features/users/pages/UsersPage';
import { AuthLayout } from '../layouts/AuthLayout';
import { MainLayout } from '../layouts/MainLayout';
import { RequireAnonymous, RequireAuth, RequireRole } from './guards';
import { PlaceholderPage } from './PlaceholderPage';
import { StatusPage } from './StatusPage';

// Access rules: architecture.md 5.4.
export const routes: RouteObject[] = [
  {
    element: <RequireAnonymous />,
    children: [
      {
        element: <AuthLayout />,
        children: [{ path: '/login', element: <LoginPage /> }],
      },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/', element: <PlaceholderPage page="dashboard" /> },
          { path: '/products', element: <ProductsPage /> },
          { path: '/products/:id', element: <ProductDetailsPage /> },
          { path: '/categories', element: <CategoriesPage /> },
          { path: '/suppliers', element: <SuppliersPage /> },
          { path: '/stock', element: <StockPage /> },
          { path: '/stock/history', element: <StockHistoryPage /> },
          { path: '/stock/in', element: <StockInPage /> },
          { path: '/stock/out', element: <StockOutPage /> },
          {
            element: <RequireRole roles={['ADMIN']} />,
            children: [{ path: '/users', element: <UsersPage /> }],
          },
          { path: '/forbidden', element: <StatusPage page="forbidden" /> },
        ],
      },
    ],
  },
  {
    path: '*',
    element: (
      <main>
        <StatusPage page="notFound" />
      </main>
    ),
  },
];
