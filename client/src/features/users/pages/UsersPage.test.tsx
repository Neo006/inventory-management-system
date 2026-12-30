import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer } from '../../../test/fakeAuthServer';
import { createFakeUsers, makeAccount } from '../../../test/fakeUsers';
import { renderAt } from '../../../test/renderApp';
import type { User } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const ANNA = makeAccount('anna', { firstName: 'Anna', role: 'ADMIN' });
const BEN = makeAccount('ben', { firstName: 'Ben', role: 'MANAGER' });
const CARA = makeAccount('cara', { firstName: 'Cara', status: 'INACTIVE' });

/** Signed in as Anna, an Admin. */
function open({
  path = '/users',
  users = [ANNA, BEN, CARA],
}: { path?: string; users?: User[] } = {}) {
  const auth = createFakeServer([ANNA]);
  const server = createFakeUsers(users, auth);
  vi.stubGlobal('fetch', server.fetch);
  auth.signIn('anna');
  return { ...renderAt(path), auth, server, user: userEvent.setup() };
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const findButton = (name: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name });
const table = (): Promise<HTMLElement> => screen.findByRole('table');
// Within the dialog, as the filters behind it share a label.
const field = (label: string): HTMLElement =>
  within(screen.getByRole('dialog')).getByLabelText(label, {
    selector: 'input, select',
  });
const PASSWORD = 'correct horse battery';

async function typePassword(
  user: ReturnType<typeof userEvent.setup>,
  password = PASSWORD,
  confirmation = password,
): Promise<void> {
  await user.type(field('Password'), password);
  await user.type(field('Confirm password'), confirmation);
}

describe('list', () => {
  it('shows the users', async () => {
    const { server } = open();

    const row = within(await table()).getByRole('row', { name: /Ben/ });
    for (const text of ['Ben User', 'ben@example.com', 'Manager', 'Active', 'UTC']) {
      expect(row).toHaveTextContent(text);
    }
    expect(server.calls[0]?.url).toBe('/users?page=1&limit=20');
  });

  it('takes the filters from the URL', async () => {
    const { server } = open({ path: '/users?search=be&role=MANAGER&status=ACTIVE' });

    await table();

    expect(server.calls[0]?.url).toBe(
      '/users?page=1&limit=20&search=be&role=MANAGER&status=ACTIVE',
    );
    expect(screen.getByLabelText('Role')).toHaveValue('MANAGER');
    expect(screen.getByLabelText('Status')).toHaveValue('ACTIVE');
  });

  it('ignores an unknown role', async () => {
    const { server } = open({ path: '/users?role=OWNER' });

    await table();

    expect(server.calls[0]?.url).toBe('/users?page=1&limit=20');
  });

  it('filters by role and returns to the first page', async () => {
    const many = Array.from({ length: 25 }, (_, index) => makeAccount(`user${index}`));
    const { user, router } = open({ users: [...many, BEN], path: '/users?page=2' });
    await table();

    await user.selectOptions(screen.getByLabelText('Role'), 'MANAGER');

    expect(await screen.findByText('Ben User')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?role=MANAGER');
  });

  it('explains that nothing matches', async () => {
    open({ path: '/users?search=zz' });

    expect(await screen.findByText('No users match.')).toBeInTheDocument();
  });

  it('offers a retry after a failure', async () => {
    const { user, server } = open();
    server.failNext('GET', [500, 'INTERNAL_SERVER_ERROR']);

    await user.click(await findButton('Try again'));

    expect(await table()).toBeInTheDocument();
  });

  it('offers no role or status change on the own account', async () => {
    open();
    await table();

    expect(button('Edit Anna User')).toBeInTheDocument();
    expect(button('Reset the password of Anna User')).toBeInTheDocument();
    for (const name of ['Change the role of Anna User', 'Deactivate Anna User']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(button('Change the role of Ben User')).toBeInTheDocument();
  });
});

describe('create', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(await findButton('New user'));
    await user.type(field('First name'), '  Dan ');
    await user.type(field('Last name'), 'Smith');
    await user.type(field('Email'), 'dan@example.com');
  }

  it('requires every field', async () => {
    const { user, server } = open();
    await user.click(await findButton('New user'));

    await user.click(button('Create'));

    for (const message of [
      'Enter a first name.',
      'Enter a last name.',
      'Enter a valid email address.',
      'Use at least 12 characters.',
    ]) {
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(field('Role')).toHaveAttribute('aria-required', 'true');
    expect(server.writes()).toEqual([]);
  });

  it.each([
    // Eleven characters, although twenty-two UTF-16 units.
    ['😀'.repeat(11), 'Use at least 12 characters.'],
    // Thirty-seven characters, but seventy-four bytes.
    ['ж'.repeat(37), /at most 72 bytes/],
    [' '.repeat(12), /only of spaces/],
  ])('refuses the password "%s"', async (password, message) => {
    const { user, server } = open();
    await fill(user);
    await typePassword(user, password);

    await user.click(button('Create'));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('refuses a confirmation that differs', async () => {
    const { user, server } = open();
    await fill(user);
    await typePassword(user, PASSWORD, `${PASSWORD}!`);

    await user.click(button('Create'));

    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('sends the password as typed and the names trimmed', async () => {
    const { user, server } = open();
    await fill(user);
    await typePassword(user, `  ${PASSWORD}  `);

    await user.click(button('Create'));

    expect(await screen.findByText('User created.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      {
        method: 'POST',
        url: '/users',
        body: {
          firstName: 'Dan',
          lastName: 'Smith',
          email: 'dan@example.com',
          role: 'EMPLOYEE',
          password: `  ${PASSWORD}  `,
        },
      },
    ]);
    expect(await screen.findByRole('row', { name: /Dan Smith/ })).toBeInTheDocument();
  });

  it('shows a taken email at its field', async () => {
    const { user, server } = open();
    server.failNext('POST', [409, 'DUPLICATE_RESOURCE']);
    await fill(user);
    await typePassword(user);

    await user.click(button('Create'));

    expect(
      await screen.findByText('Another user already has this email.'),
    ).toBeInTheDocument();
    expect(field('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Email')).toHaveFocus();
  });
});

describe('edit', () => {
  it('sends only the changed fields', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Ben User'));

    await user.clear(field('Last name'));
    await user.type(field('Last name'), 'Jones');
    await user.click(button('Save'));

    expect(await screen.findByText('User updated.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'PATCH', url: '/users/ben', body: { lastName: 'Jones' } },
    ]);
  });

  it('sends nothing when nothing changed', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Ben User'));

    await user.click(button('Save'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.writes()).toEqual([]);
  });

  it('updates the header after a change to the own name', async () => {
    const { user, auth } = open();
    await user.click(await findButton('Edit Anna User'));
    const before = auth.count('/auth/me');

    await user.clear(field('First name'));
    await user.type(field('First name'), 'Anahit');
    await user.click(button('Save'));

    expect(await findButton('Account menu for Anahit User')).toBeInTheDocument();
    expect(auth.count('/auth/me')).toBe(before + 1);
  });

  it('does not reload the own details after editing someone else', async () => {
    const { user, auth } = open();
    await user.click(await findButton('Edit Ben User'));
    const before = auth.count('/auth/me');

    await user.type(field('First name'), 'jamin');
    await user.click(button('Save'));

    expect(await screen.findByText('User updated.')).toBeInTheDocument();
    expect(auth.count('/auth/me')).toBe(before);
  });
});

describe('role and status', () => {
  it('changes a role', async () => {
    const { user, server } = open();
    await user.click(await findButton('Change the role of Ben User'));
    expect(field('Role')).toHaveValue('MANAGER');

    await user.selectOptions(field('Role'), 'ADMIN');
    await user.click(button('Save'));

    expect(await screen.findByText('Role changed.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'PATCH', url: '/users/ben/role', body: { role: 'ADMIN' } },
    ]);
  });

  it('explains a refused change', async () => {
    const { user, server } = open();
    server.failNext('PATCH', [409, 'INVALID_OPERATION']);
    await user.click(await findButton('Change the role of Ben User'));
    await user.selectOptions(field('Role'), 'EMPLOYEE');

    await user.click(button('Save'));

    expect(await screen.findByText(/This change is not allowed/)).toBeInTheDocument();
  });

  it('leaves the page when the own Admin access is gone', async () => {
    const { user, server, auth, router } = open();
    await user.click(await findButton('Change the role of Ben User'));
    await user.selectOptions(field('Role'), 'EMPLOYEE');
    auth.update('anna', { role: 'EMPLOYEE' });
    server.failNext('PATCH', [403, 'FORBIDDEN']);

    await user.click(button('Save'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/forbidden'));
  });

  it('deactivates only after a confirmation', async () => {
    const { user, server } = open();
    await user.click(await findButton('Deactivate Ben User'));
    expect(server.writes()).toEqual([]);

    await user.click(button('Deactivate'));

    expect(await screen.findByText('User deactivated.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'PATCH', url: '/users/ben/status', body: { status: 'INACTIVE' } },
    ]);
    expect(await findButton('Activate Ben User')).toBeInTheDocument();
  });

  it('activates directly', async () => {
    const { user } = open();

    await user.click(await findButton('Activate Cara User'));

    expect(await screen.findByText('User activated.')).toBeInTheDocument();
  });
});

describe('password reset', () => {
  it('resets the password of another user and stays signed in', async () => {
    const { user, server, auth } = open();
    await user.click(await findButton('Reset the password of Ben User'));
    await typePassword(user);

    await user.click(button('Reset password'));

    expect(await screen.findByText('Password reset.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'PATCH', url: '/users/ben/password', body: { password: PASSWORD } },
    ]);
    expect(auth.count('/auth/logout')).toBe(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('signs out after the own password, and says why', async () => {
    const { user, auth, router } = open();
    await user.click(await findButton('Reset the password of Anna User'));
    await typePassword(user);

    await user.click(button('Reset password'));

    expect(
      await screen.findByText(
        'Your password was changed. Sign in with the new password.',
      ),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(auth.count('/auth/logout')).toBe(1);
  });

  it('says when signing out failed', async () => {
    const { user, auth } = open();
    await user.click(await findButton('Reset the password of Anna User'));
    await typePassword(user);
    auth.failNext('/auth/logout', [500, 'INTERNAL_SERVER_ERROR']);

    await user.click(button('Reset password'));

    expect(await screen.findByText(/but signing out failed/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the session when the reset fails', async () => {
    const { user, server, auth } = open();
    server.failNext('PATCH', [500, 'INTERNAL_SERVER_ERROR']);
    await user.click(await findButton('Reset the password of Anna User'));
    await typePassword(user);

    await user.click(button('Reset password'));

    expect(
      await within(screen.getByRole('dialog')).findByRole('alert'),
    ).toBeInTheDocument();
    expect(auth.count('/auth/logout')).toBe(0);
  });
});

describe('languages', () => {
  it.each([
    ['hy', 'Նոր օգտատեր', 'Խմբագրել «Ben User»'],
    ['ru', 'Новый пользователь', 'Изменить «Ben User»'],
  ])('is shown in "%s"', async (language, create, edit) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

    open();

    expect(await findButton(edit)).toBeInTheDocument();
    expect(button(create)).toBeInTheDocument();
  });
});
