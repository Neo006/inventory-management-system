import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSessionLock } from '../../features/auth/session/sessionLock';
import { createSessionManager } from '../../features/auth/session/sessionManager';
import type { Role } from '../../features/auth/types';
import { createI18n } from '../../lib/i18n';
import { createFakeServer, makeUser, type FakeServer } from '../../test/fakeAuthServer';
import { createFakeWebLocks } from '../../test/fakeTabs';
import { AppProviders } from '../providers/AppProviders';
import { routes } from './routes';

let server: FakeServer;

beforeEach(() => {
  server = createFakeServer([makeUser('anna')]);
  vi.stubGlobal('fetch', server.fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const session = createSessionManager({
    lock: createSessionLock({ webLocks: createFakeWebLocks(), indexedDb: null }),
    createChannel: () => null,
  });

  render(
    <AppProviders i18n={createI18n()} session={session}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, session };
}

function renderAs(role: Role, path: string) {
  server.update('anna', { role });
  server.signIn('anna');
  return renderAt(path);
}

const heading = (name: string): Promise<HTMLElement> =>
  screen.findByRole('heading', { level: 1, name });

async function signIn(email = 'anna@example.com', password = 'secret'): Promise<void> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

const pages = [
  ['/', 'Dashboard'],
  ['/products', 'Products'],
  ['/categories', 'Categories'],
  ['/suppliers', 'Suppliers'],
  ['/stock', 'Inventory'],
  ['/stock/history', 'Stock history'],
  ['/stock/in', 'Stock in'],
  ['/stock/out', 'Stock out'],
  ['/forbidden', 'Access denied'],
] as const;

describe('signed in', () => {
  it.each(pages)('shows the page for %s to an employee', async (path, name) => {
    renderAs('EMPLOYEE', path);

    expect(await heading(name)).toBeInTheDocument();
  });

  it('shows the users page to an admin', async () => {
    renderAs('ADMIN', '/users');

    expect(await heading('Users')).toBeInTheDocument();
  });

  it.each(['MANAGER', 'EMPLOYEE'] as const)(
    'forbids the users page to %s',
    async (role) => {
      const { router } = renderAs(role, '/users');

      expect(await heading('Access denied')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/forbidden');
    },
  );

  it('leaves a page that the new role does not allow', async () => {
    const { session } = renderAs('ADMIN', '/users');
    await heading('Users');
    server.update('anna', { role: 'EMPLOYEE' });
    server.failNext('/users', [403, 'FORBIDDEN']);

    await act(() => session.api.get('/users').catch(() => undefined));

    expect(await heading('Access denied')).toBeInTheDocument();
  });

  it('redirects away from the login page', async () => {
    renderAs('EMPLOYEE', '/login');

    expect(await heading('Dashboard')).toBeInTheDocument();
  });

  it('logs out, and the next login starts at the dashboard', async () => {
    const { router } = renderAs('EMPLOYEE', '/products');
    await heading('Products');

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await heading('Sign in');
    await signIn();

    expect(await heading('Dashboard')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('says that a logout failed and keeps the page', async () => {
    renderAs('EMPLOYEE', '/products');
    await heading('Products');
    server.failNext('/auth/logout', [500, 'INTERNAL_SERVER_ERROR']);

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign out failed');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Products' }),
    ).toBeInTheDocument();
  });
});

describe('signed out', () => {
  it.each([...pages, ['/users', 'Users'] as const])(
    'sends a visitor of %s to the login page',
    async (path) => {
      const { router } = renderAt(path);

      expect(await heading('Sign in')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
    },
  );

  it('returns to the requested page after login', async () => {
    const { router } = renderAt('/stock/history?page=2');
    await heading('Sign in');

    await signIn();

    expect(await heading('Stock history')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
  });

  it.each(['/unknown', '/stock/unknown'])('shows not found for %s', async (path) => {
    renderAt(path);

    expect(await heading('Page not found')).toBeInTheDocument();
  });
});

describe('while restoring', () => {
  it('decides nothing', async () => {
    const release = server.holdNext('/auth/refresh');
    const { router } = renderAs('EMPLOYEE', '/users');

    expect(screen.getByRole('status')).toHaveTextContent('Restoring your session');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/users');

    release();
    expect(await heading('Access denied')).toBeInTheDocument();
  });

  it('offers a retry after a transient failure', async () => {
    server.failNext('/auth/refresh', [429, 'TOO_MANY_REQUESTS']);
    const { router } = renderAs('EMPLOYEE', '/products');

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await heading('Products')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/products');
  });
});

describe('login form', () => {
  it('validates before sending', async () => {
    renderAt('/login');
    await heading('Sign in');

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(server.count('/auth/login')).toBe(0);
  });

  it.each([
    [[401, 'UNAUTHORIZED'], 'The email or password is incorrect.'],
    [[403, 'ACCOUNT_INACTIVE'], 'This account is inactive.'],
    [[429, 'TOO_MANY_REQUESTS'], 'Too many attempts. Try again later.'],
    [[500, 'INTERNAL_SERVER_ERROR'], 'Something went wrong. Try again.'],
  ] as const)('explains %s in its own words', async ([status, code], text) => {
    server.failNext('/auth/login', [status, code]);
    renderAt('/login');
    await heading('Sign in');

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('says why the session ended', async () => {
    const { session } = renderAs('EMPLOYEE', '/products');
    await heading('Products');
    server.update('anna', { status: 'INACTIVE' });

    await act(() => session.api.get('/products').catch(() => undefined));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'This account is inactive.',
    );
  });
});
