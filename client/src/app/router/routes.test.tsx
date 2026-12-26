import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { createI18n } from '../../lib/i18n';
import { AppProviders } from '../providers/AppProviders';
import { routes } from './routes';

function renderAt(path: string): void {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(
    <AppProviders i18n={createI18n()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

describe('routes', () => {
  it.each([
    ['/login', 'Sign in'],
    ['/', 'Dashboard'],
    ['/products', 'Products'],
    ['/categories', 'Categories'],
    ['/suppliers', 'Suppliers'],
    ['/stock', 'Inventory'],
    ['/stock/history', 'Stock history'],
    ['/stock/in', 'Stock in'],
    ['/stock/out', 'Stock out'],
    ['/users', 'Users'],
    ['/forbidden', 'Access denied'],
    ['/unknown', 'Page not found'],
    ['/stock/unknown', 'Page not found'],
  ])('shows the page for %s', (path, heading) => {
    renderAt(path);

    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });
});
