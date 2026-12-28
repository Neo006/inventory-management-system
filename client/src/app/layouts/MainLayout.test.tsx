import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Role } from '../../features/auth/types';
import { LANGUAGE_STORAGE_KEY } from '../../lib/i18n';
import { createFakeServer, makeUser, type FakeServer } from '../../test/fakeAuthServer';
import { renderAt } from '../../test/renderApp';

let server: FakeServer;
let wide: boolean;
const mediaListeners = new Set<() => void>();

function resize(toWide: boolean): void {
  wide = toWide;
  act(() => mediaListeners.forEach((listener) => listener()));
}

beforeEach(() => {
  server = createFakeServer([makeUser('anna')]);
  wide = true;
  vi.stubGlobal('fetch', server.fetch);
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return wide;
    },
    addEventListener: (_type: string, listener: () => void) =>
      mediaListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) =>
      mediaListeners.delete(listener),
  }));
  window.localStorage.clear();
});

afterEach(() => {
  mediaListeners.clear();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

async function open(path = '/products', role: Role = 'EMPLOYEE') {
  server.update('anna', { role });
  server.signIn('anna');
  const app = renderAt(path);
  await screen.findByRole('heading', { level: 1 });
  return { ...app, user: userEvent.setup() };
}

const linkNames = (): (string | null)[] =>
  within(screen.getByRole('navigation', { name: 'Main navigation' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

const toggle = (): HTMLElement =>
  screen.getByRole('button', { name: 'Toggle navigation' });
const accountButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Account menu for anna User' });

const commonLinks = [
  'Dashboard',
  'Products',
  'Categories',
  'Suppliers',
  'Inventory',
  'Stock in',
  'Stock out',
  'Stock history',
];

describe('sidebar', () => {
  it.each(['MANAGER', 'EMPLOYEE'] as const)(
    'does not offer users to %s',
    async (role) => {
      await open('/products', role);

      expect(linkNames()).toEqual(commonLinks);
    },
  );

  it('offers users to an admin', async () => {
    await open('/products', 'ADMIN');

    expect(linkNames()).toEqual([...commonLinks, 'Users']);
  });

  it('marks only the current page', async () => {
    const { user } = await open('/stock/history');

    expect(screen.getByRole('link', { name: 'Stock history' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Inventory' })).not.toHaveAttribute(
      'aria-current',
    );

    await user.click(screen.getByRole('link', { name: 'Suppliers' }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'Suppliers' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Suppliers' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('collapses and expands on a wide screen', async () => {
    const { user } = await open();
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle());

    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    await user.click(toggle());

    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(toggle()).toHaveAttribute(
      'aria-controls',
      screen.getByRole('navigation').parentElement!.id,
    );
  });

  it('lets the keyboard skip to the content', async () => {
    const { user, router } = await open();

    await user.tab();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('main')).toHaveFocus();
    expect(router.state.location.hash).toBe('');
  });
});

describe('drawer on a small screen', () => {
  async function openDrawer() {
    wide = false;
    const app = await open();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    await app.user.click(toggle());
    return app;
  }

  it('is a modal dialog that takes the focus', async () => {
    const { container } = await openDrawer();

    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(dialog).getByRole('navigation')).toBeInTheDocument();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(container).toHaveAttribute('inert');
  });

  it('closes with Escape and returns the focus', async () => {
    const { user, container } = await openDrawer();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toggle()).toHaveFocus();
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(container).not.toHaveAttribute('inert');
  });

  it('closes on a click outside, but not inside', async () => {
    const { user } = await openDrawer();
    const dialog = screen.getByRole('dialog');

    await user.click(within(dialog).getByRole('navigation'));
    expect(dialog).toBeInTheDocument();

    await user.click(dialog.parentElement!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each(['Suppliers', 'Products'])('closes after choosing %s', async (name) => {
    const { user } = await openDrawer();

    await user.click(screen.getByRole('link', { name }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name })).toBeInTheDocument();
  });

  it('does not come back through the history', async () => {
    const { user, router } = await openDrawer();
    await user.click(screen.getByRole('link', { name: 'Suppliers' }));

    await act(() => router.navigate(-1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await act(() => router.navigate(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not come back after the screen was widened', async () => {
    const { container } = await openDrawer();

    resize(true);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(container).not.toHaveAttribute('inert');

    resize(false);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('user menu', () => {
  it('shows who is signed in', async () => {
    const { user } = await open('/products', 'MANAGER');
    expect(screen.queryByText('anna@example.com')).not.toBeVisible();

    await user.click(accountButton());

    expect(accountButton()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('anna@example.com')).toBeVisible();
    expect(screen.getByText('Manager')).toBeVisible();
  });

  it('closes with Escape and returns the focus', async () => {
    const { user } = await open();
    await user.click(accountButton());
    await user.tab();

    await user.keyboard('{Escape}');

    expect(accountButton()).toHaveAttribute('aria-expanded', 'false');
    expect(accountButton()).toHaveFocus();
  });

  it.each([
    ['a click outside', 'click'],
    ['the focus leaving', 'tab'],
  ])('closes on %s', async (_name, how) => {
    const { user } = await open();
    await user.click(accountButton());

    if (how === 'click') {
      await user.click(screen.getByRole('main'));
    } else {
      await user.tab();
      await user.tab();
    }

    expect(accountButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on navigation', async () => {
    const { router } = await open();
    await userEvent.click(accountButton());

    await act(() => router.navigate('/suppliers'));

    expect(accountButton()).toHaveAttribute('aria-expanded', 'false');

    await act(() => router.navigate(-1));
    expect(accountButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('reports a failed logout after the menu was closed, and sends it once', async () => {
    const { user } = await open();
    server.failNext('/auth/logout', [500, 'INTERNAL_SERVER_ERROR']);
    const release = server.holdNext('/auth/logout');
    await user.click(accountButton());
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    await user.click(signOut);
    await user.click(signOut);
    await user.click(screen.getByRole('main'));

    release();

    expect(
      await screen.findByText('Sign out failed. You are still signed in.'),
    ).toBeVisible();
    expect(server.count('/auth/logout')).toBe(1);
  });
});

describe('session changes', () => {
  it('removes the users link when the admin role is taken away', async () => {
    const { session } = await open('/products', 'ADMIN');
    server.update('anna', { role: 'EMPLOYEE' });
    server.failNext('/users', [403, 'FORBIDDEN']);

    await act(() => session.api.get('/users').catch(() => undefined));

    expect(linkNames()).toEqual(commonLinks);
  });

  it('says that the session cannot be refreshed without a lock', async () => {
    renderAt('/login', null);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Email'), 'anna@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { level: 1, name: 'Dashboard' });

    expect(
      screen.getByText(/This browser cannot keep you signed in/),
    ).toBeInTheDocument();
  });
});

describe('language switcher', () => {
  it('offers the three languages, each in itself', async () => {
    await open();

    const options = within(
      screen.getByRole('combobox', { name: 'Language' }),
    ).getAllByRole('option');

    expect(options.map((option) => option.textContent)).toEqual([
      'English',
      'Հայերեն',
      'Русский',
    ]);
  });

  it.each([
    ['hy', 'Ապրանքներ', 'Լեզու'],
    ['ru', 'Товары', 'Язык'],
  ])('translates the page to %s and remembers it', async (code, products, label) => {
    const { user, unmount } = await open();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), code);

    expect(screen.getByRole('heading', { level: 1, name: products })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: products })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe(code);
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe(code);

    unmount();
    renderAt('/login');

    expect(await screen.findByRole('combobox', { name: label })).toHaveValue(code);
  });

  it('is on the login page and translates its errors', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    await screen.findByText('Enter your password.');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'ru');

    expect(screen.getByRole('heading', { level: 1, name: 'Вход' })).toBeInTheDocument();
    expect(screen.getByText('Введите пароль.')).toBeInTheDocument();
  });
});
