import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Role } from '../../features/auth/types';
import { LANGUAGE_STORAGE_KEY } from '../../lib/i18n';
import { createFakeServer, makeUser, type FakeServer } from '../../test/fakeAuthServer';
import { renderAt } from '../../test/renderApp';

let server: FakeServer;

beforeEach(() => {
  server = createFakeServer([makeUser('anna')]);
  vi.stubGlobal('fetch', server.fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function renderAs(role: Role, path: string) {
  server.update('anna', { role });
  server.signIn('anna');
  return renderAt(path);
}

const heading = (name: string): Promise<HTMLElement> =>
  screen.findByRole('heading', { level: 1, name });

async function signOut(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: /^Account menu/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
}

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

    await signOut();
    await heading('Sign in');
    await signIn();

    expect(await heading('Dashboard')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('says that a logout failed and keeps the page', async () => {
    renderAs('EMPLOYEE', '/products');
    await heading('Products');
    server.failNext('/auth/logout', [500, 'INTERNAL_SERVER_ERROR']);

    await signOut();

    expect(
      await screen.findByText('Sign out failed. You are still signed in.'),
    ).toBeVisible();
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
    const { router } = renderAt('/stock/history?type=IN');
    await heading('Sign in');

    await signIn();

    expect(await heading('Stock history')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?type=IN');
  });

  it.each(['/unknown', '/stock/unknown'])('shows not found for %s', async (path) => {
    renderAt(path);

    expect(await heading('Page not found')).toBeInTheDocument();
  });
});

describe('status pages', () => {
  it.each([
    [
      'en',
      'Access denied',
      'You do not have permission to access this page.',
      'Page not found',
      'The page you requested does not exist.',
    ],
    [
      'hy',
      'Մուտքն արգելված է',
      'Դուք այս էջը բացելու թույլտվություն չունեք։',
      'Էջը չի գտնվել',
      'Ձեր հարցրած էջը գոյություն չունի։',
    ],
    [
      'ru',
      'Доступ запрещён',
      'У вас нет прав на доступ к этой странице.',
      'Страница не найдена',
      'Запрошенная страница не существует.',
    ],
  ])(
    'explain themselves in %s',
    async (language, forbidden, forbiddenText, notFound, notFoundText) => {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      const { router } = renderAs('EMPLOYEE', '/users');

      expect(await heading(forbidden)).toBeInTheDocument();
      expect(screen.getByText(forbiddenText)).toBeVisible();

      await act(() => router.navigate('/unknown'));

      expect(await heading(notFound)).toBeInTheDocument();
      expect(screen.getByText(notFoundText)).toBeVisible();
    },
  );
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
