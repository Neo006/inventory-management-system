import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFakeServer, makeUser } from '../../../test/fakeAuthServer';
import { createFakeCategories, makeCategory } from '../../../test/fakeCategories';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { Category } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
});

const TOOLS = makeCategory('Tools', { description: 'Hand tools', productCount: 3 });
const PAINT = makeCategory('Paint', { status: 'INACTIVE' });

function open({
  role = 'ADMIN',
  path = '/categories',
  categories = [TOOLS, PAINT],
}: { role?: Role; path?: string; categories?: Category[] } = {}) {
  const auth = createFakeServer([makeUser('anna', { role })]);
  const server = createFakeCategories(categories, auth.fetch);
  vi.stubGlobal('fetch', server.fetch);
  auth.signIn('anna');
  return { ...renderAt(path), server, user: userEvent.setup() };
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const findButton = (name: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name });
const table = (): Promise<HTMLElement> => screen.findByRole('table');

describe('list', () => {
  it('shows the categories', async () => {
    const { server } = open();

    const row = within(await table()).getByRole('row', { name: /Tools/ });
    expect(row).toHaveTextContent('Hand tools');
    expect(row).toHaveTextContent('3');
    expect(row).toHaveTextContent('Active');
    expect(server.calls[0]?.url).toBe('/categories?page=1&limit=20');
  });

  it('takes search, status and page from the URL', async () => {
    const { server } = open({ path: '/categories?search=too&status=ACTIVE&page=1' });

    await table();

    expect(server.calls[0]?.url).toBe(
      '/categories?page=1&limit=20&search=too&status=ACTIVE',
    );
    expect(screen.getByLabelText('Search by name')).toHaveValue('too');
    expect(screen.getByLabelText('Status')).toHaveValue('ACTIVE');
  });

  it('ignores invalid URL parameters', async () => {
    const { server } = open({ path: '/categories?status=DELETED&page=-2' });

    await table();

    expect(server.calls[0]?.url).toBe('/categories?page=1&limit=20');
  });

  it('searches after a pause and returns to the first page', async () => {
    const many = Array.from({ length: 25 }, (_, index) => makeCategory(`Item ${index}`));
    const { user, server, router } = open({ categories: many });
    await user.click(await findButton('Next'));
    await screen.findByText('Page 2 of 2');

    await user.type(screen.getByLabelText('Search by name'), 'item 2');

    await waitFor(() => expect(router.state.location.search).toBe('?search=item+2'));
    await waitFor(() =>
      expect(server.calls[server.calls.length - 1]?.url).toBe(
        '/categories?page=1&limit=20&search=item+2',
      ),
    );
    expect(server.calls.filter((call) => call.url.includes('search='))).toHaveLength(1);
  });

  it('filters by status', async () => {
    const { user, router } = open();
    await table();

    await user.selectOptions(screen.getByLabelText('Status'), 'INACTIVE');

    await waitFor(() => expect(screen.queryByText('Tools')).not.toBeInTheDocument());
    expect(screen.getByText('Paint')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=INACTIVE');
  });

  it('steps back from a page beyond the last one', async () => {
    const { router } = open({ path: '/categories?page=4' });

    await table();

    expect(router.state.location.search).toBe('');
  });

  it.each([
    ['/categories', 'There are no categories yet.'],
    ['/categories?search=zz', 'No categories match.'],
  ])('explains an empty list at %s', async (path, message) => {
    open({ path, categories: [] });

    expect(await screen.findByText(message)).toBeInTheDocument();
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

    for (const name of ['New category', 'Edit Tools', 'Deactivate Tools']) {
      expect(screen.queryByRole('button', { name }) !== null).toBe(manage);
    }
    expect(screen.queryByRole('button', { name: 'Delete Tools' }) !== null).toBe(remove);
  });
});

describe('create and edit', () => {
  it('validates before sending', async () => {
    const { user, server } = open();
    await user.click(await findButton('New category'));

    await user.click(button('Create'));

    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'a'.repeat(151));
    await user.click(button('Create'));
    expect(await screen.findByText('Use at most 150 characters.')).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('creates a category with trimmed values', async () => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    expect(screen.getByLabelText('Name')).toHaveFocus();

    await user.type(screen.getByLabelText('Name'), '  Garden  ');
    await user.click(button('Create'));

    expect(await screen.findByText('Category created.')).toBeInTheDocument();
    expect(server.writes()).toEqual([
      { method: 'POST', url: '/categories', body: { name: 'Garden' } },
    ]);
    expect(await screen.findByRole('row', { name: /Garden/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sends only the changed fields', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Tools'));

    await user.clear(screen.getByLabelText('Description'));
    await user.click(button('Save'));

    expect(await screen.findByText('Category updated.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({ description: '' });
  });

  it('sends nothing when nothing changed', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Tools'));

    await user.click(button('Save'));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.writes()).toEqual([]);
  });

  it.each([
    [[409, 'DUPLICATE_RESOURCE'], 'A category with this name already exists.'],
    [[413, 'VALIDATION_ERROR'], 'The description is too long.'],
    [
      [400, 'VALIDATION_ERROR', [{ field: 'name', message: 'server text' }]],
      'Enter a valid value.',
    ],
    [[500, 'INTERNAL_SERVER_ERROR'], 'Something went wrong. Try again.'],
  ] as const)('explains %s and keeps the input', async (failure, message) => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    await user.type(screen.getByLabelText('Name'), 'Garden');
    server.failNext('POST', [failure[0], failure[1], failure[2] && [...failure[2]]]);

    await user.click(button('Create'));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Garden');
  });

  it('closes when the category no longer exists', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Tools'));
    await user.type(screen.getByLabelText('Name'), ' 2');
    server.failNext('PATCH', [404, 'RESOURCE_NOT_FOUND']);

    await user.click(button('Save'));

    expect(
      await screen.findByText('This category no longer exists.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('status', () => {
  it('deactivates only after a confirmation', async () => {
    const { user, server } = open();
    await user.click(await findButton('Deactivate Tools'));
    expect(server.writes()).toEqual([]);

    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }),
    );

    expect(await screen.findByText('Category deactivated.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({ status: 'INACTIVE' });
    expect(await findButton('Activate Tools')).toBeInTheDocument();
  });

  it('keeps a dialog that was opened while activating', async () => {
    const { user, server } = open();
    const release = server.holdNext('PATCH');
    await user.click(await findButton('Activate Paint'));
    await user.click(button('New category'));

    release();

    expect(await screen.findByText('Category activated.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'New category' })).toBeInTheDocument();
  });

  it('activates directly', async () => {
    const { user, server } = open();

    await user.click(await findButton('Activate Paint'));

    expect(await screen.findByText('Category activated.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({ status: 'ACTIVE' });
  });
});

describe('delete', () => {
  const confirm = () =>
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' });

  it('can be cancelled', async () => {
    const { user, server } = open();
    await user.click(await findButton('Delete Tools'));

    await user.click(button('Cancel'));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('removes the category', async () => {
    const { user } = open();
    await user.click(await findButton('Delete Tools'));

    await user.click(confirm());

    expect(await screen.findByText('Category deleted.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Tools')).not.toBeInTheDocument());
  });

  it('explains that a category in use cannot be deleted', async () => {
    const { user, server } = open();
    await user.click(await findButton('Delete Tools'));
    server.failNext('DELETE', [409, 'RESOURCE_IN_USE']);

    await user.click(confirm());

    expect(await screen.findByText(/You can deactivate it instead/)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText('Tools')).toBeInTheDocument();
  });
});
