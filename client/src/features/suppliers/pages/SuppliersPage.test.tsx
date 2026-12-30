import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer, makeUser } from '../../../test/fakeAuthServer';
import { createFakeSuppliers, makeSupplier } from '../../../test/fakeSuppliers';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { Supplier } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const ACME = makeSupplier('Acme', {
  contactPerson: 'John Smith',
  email: 'john@acme.example',
  phone: '+37400000000',
  address: 'Yerevan',
  productCount: 3,
});
const BOLT = makeSupplier('Bolt', { status: 'INACTIVE' });

function open({
  role = 'ADMIN',
  path = '/suppliers',
  suppliers = [ACME, BOLT],
}: { role?: Role; path?: string; suppliers?: Supplier[] } = {}) {
  const auth = createFakeServer([makeUser('anna', { role })]);
  const server = createFakeSuppliers(suppliers, auth.fetch);
  vi.stubGlobal('fetch', server.fetch);
  auth.signIn('anna');
  return { ...renderAt(path), server, user: userEvent.setup() };
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const findButton = (name: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name });
const table = (): Promise<HTMLElement> => screen.findByRole('table');
const input = (label: RegExp): HTMLElement =>
  screen.getByRole('textbox', { name: label });

describe('list', () => {
  it('shows the suppliers', async () => {
    const { server } = open();

    const row = within(await table()).getByRole('row', { name: /Acme/ });
    for (const text of ['John Smith', 'john@acme.example', '+37400000000', 'Active']) {
      expect(row).toHaveTextContent(text);
    }
    expect(server.calls[0]?.url).toBe('/suppliers?page=1&limit=20');
  });

  it('takes search, status and page from the URL', async () => {
    const { server } = open({ path: '/suppliers?search=ac&status=ACTIVE' });

    await table();

    expect(server.calls[0]?.url).toBe(
      '/suppliers?page=1&limit=20&search=ac&status=ACTIVE',
    );
    expect(screen.getByLabelText('Search by name')).toHaveValue('ac');
    expect(screen.getByLabelText('Status')).toHaveValue('ACTIVE');
  });

  it('searches and filters', async () => {
    const { user, router } = open();
    await table();

    await user.selectOptions(screen.getByLabelText('Status'), 'INACTIVE');
    await waitFor(() => expect(screen.queryByText('Acme')).not.toBeInTheDocument());
    await user.type(screen.getByLabelText('Search by name'), 'zz');

    expect(await screen.findByText('No suppliers match.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=INACTIVE&search=zz');
  });

  it('pages through the list', async () => {
    const many = Array.from({ length: 25 }, (_, index) => makeSupplier(`Firm ${index}`));
    const { user, router } = open({ suppliers: many });

    await user.click(await findButton('Next'));

    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
  });

  it('explains an empty list', async () => {
    open({ suppliers: [] });

    expect(await screen.findByText('There are no suppliers yet.')).toBeInTheDocument();
  });

  it('offers a retry after a failure', async () => {
    const { user, server } = open();
    server.failNext('GET', [500, 'INTERNAL_SERVER_ERROR']);

    await user.click(await findButton('Try again'));

    expect(await table()).toBeInTheDocument();
  });
});

describe('roles', () => {
  it.each([
    ['ADMIN', true, true],
    ['MANAGER', true, false],
    ['EMPLOYEE', false, false],
  ] as const)('shows %s the allowed actions', async (role, manage, remove) => {
    open({ role });
    await table();

    expect(button('View Acme')).toBeInTheDocument();
    for (const name of ['New supplier', 'Edit Acme', 'Deactivate Acme']) {
      expect(screen.queryByRole('button', { name }) !== null).toBe(manage);
    }
    expect(screen.queryByRole('button', { name: 'Delete Acme' }) !== null).toBe(remove);
  });
});

describe('details', () => {
  it('shows every field, read-only, to an employee', async () => {
    const { user, server } = open({ role: 'EMPLOYEE' });

    await user.click(await findButton('View Acme'));

    const dialog = screen.getByRole('dialog', { name: 'Supplier details' });
    expect(await within(dialog).findByText('Yerevan')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('John Smith');
    // The description is missing.
    expect(within(dialog).getByText('Not provided')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(server.calls[server.calls.length - 1]?.url).toBe('/suppliers/acme');

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button('View Acme')).toHaveFocus();
  });

  it('says when the supplier no longer exists', async () => {
    const { user, server } = open();
    await table();
    server.forget('acme');

    await user.click(button('View Acme'));

    expect(
      await screen.findByText('This supplier no longer exists.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Yerevan')).not.toBeInTheDocument();
  });

  it('offers a retry after a failure', async () => {
    const { user, server } = open();
    await table();
    server.failNext('GET', [500, 'INTERNAL_SERVER_ERROR']);
    await user.click(button('View Acme'));

    await user.click(await findButton('Try again'));

    expect(
      await within(screen.getByRole('dialog')).findByText('Yerevan'),
    ).toBeInTheDocument();
  });
});

describe('create and edit', () => {
  it('marks only the name as required, and adds nothing to the other labels', async () => {
    const { user } = open();
    await user.click(await findButton('New supplier'));

    const field = (name: string) => screen.getByRole('textbox', { name });
    expect(field('Name')).toHaveAttribute('aria-required', 'true');
    for (const name of ['Contact person', 'Email', 'Phone', 'Address', 'Description']) {
      expect(field(name)).not.toHaveAttribute('aria-required');
    }
  });

  it('validates before sending', async () => {
    const { user, server } = open();
    await user.click(await findButton('New supplier'));
    await user.click(button('Create'));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();

    await user.type(input(/^Name/), 'a'.repeat(201));
    await user.type(input(/^Email/), 'not-an-address');
    await user.type(input(/^Phone/), '1'.repeat(51));
    await user.click(button('Create'));

    expect(await screen.findByText('Use at most 200 characters.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at most 50 characters.')).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('creates a supplier with trimmed values, leaving out empty ones', async () => {
    const { user, server } = open();
    await user.click(await findButton('New supplier'));

    await user.type(input(/^Name/), '  Delta  ');
    await user.type(input(/^Phone/), ' 123 ');
    await user.click(button('Create'));

    expect(await screen.findByText('Supplier created.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'POST', url: '/suppliers', body: { name: 'Delta', phone: '123' } },
    ]);
    expect(await screen.findByRole('row', { name: /Delta/ })).toBeInTheDocument();
  });

  it('sends only the changed fields, and an empty one to remove it', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Acme'));

    await user.clear(input(/^Email/));
    await user.click(button('Save'));

    expect(await screen.findByText('Supplier updated.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'PATCH', url: '/suppliers/acme', body: { email: '' } },
    ]);
  });

  it('sends nothing when nothing changed', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Acme'));

    await user.click(button('Save'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.writes()).toEqual([]);
  });

  it('shows a rejected value at its field', async () => {
    const { user, server } = open();
    server.failNext('PATCH', [
      400,
      'VALIDATION_ERROR',
      [{ field: 'email', message: 'Invalid email' }],
    ]);
    await user.click(await findButton('Edit Acme'));
    await user.type(input(/^Contact person/), 'x');

    await user.click(button('Save'));

    expect(await screen.findByText('Enter a valid value.')).toBeInTheDocument();
    expect(input(/^Email/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('closes when the supplier no longer exists', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Acme'));
    server.forget('acme');
    await user.type(input(/^Name/), ' Ltd');

    await user.click(button('Save'));

    expect(
      await screen.findByText('This supplier no longer exists.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('status and delete', () => {
  it('deactivates only after a confirmation', async () => {
    const { user, server } = open();
    await user.click(await findButton('Deactivate Acme'));
    expect(server.writes()).toEqual([]);

    await user.click(button('Deactivate'));

    expect(await screen.findByText('Supplier deactivated.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'PATCH', url: '/suppliers/acme', body: { status: 'INACTIVE' } },
    ]);
    expect(await findButton('Activate Acme')).toBeInTheDocument();
  });

  it('activates directly', async () => {
    const { user } = open();

    await user.click(await findButton('Activate Bolt'));

    expect(await screen.findByText('Supplier activated.')).toBeInTheDocument();
  });

  it('removes a supplier after a confirmation', async () => {
    const { user } = open();
    await user.click(await findButton('Delete Acme'));

    await user.click(button('Delete'));

    expect(await screen.findByText('Supplier deleted.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Acme')).not.toBeInTheDocument());
  });

  it('explains that a supplier in use cannot be deleted', async () => {
    const { user, server } = open();
    server.failNext('DELETE', [409, 'RESOURCE_IN_USE']);
    await user.click(await findButton('Delete Acme'));

    await user.click(button('Delete'));

    expect(await screen.findByText(/cannot be deleted/)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Acme/ })).toBeInTheDocument();
  });
});

describe('languages', () => {
  it.each([
    ['hy', 'Նոր մատակարար', 'Դիտել «Acme»'],
    ['ru', 'Новый поставщик', 'Просмотреть «Acme»'],
  ])('is shown in "%s"', async (language, create, view) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

    open();

    expect(await findButton(view)).toBeInTheDocument();
    expect(button(create)).toBeInTheDocument();
  });
});
