import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer, makeUser } from '../../../test/fakeAuthServer';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { StockHistoryItem, StockMovementDetails } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const MOUSE_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const BORIS_ID = 'cccccccc-1111-4111-8111-111111111111';

const MOUSE = {
  id: MOUSE_ID,
  name: 'Mouse',
  nameHy: 'Մկնիկ',
  nameRu: 'Мышь',
  sku: 'WM-1',
};

const RECEIPT: StockHistoryItem = {
  id: 'receipt',
  product: MOUSE,
  user: { id: BORIS_ID, firstName: 'Boris', lastName: 'Stone' },
  type: 'IN',
  quantity: 5,
  previousStock: 10,
  newStock: 15,
  reason: 'PURCHASE',
  supplier: { id: 'acme', name: 'Acme' },
  reference: 'INV-7',
  notes: 'Box torn',
  correctsMovementId: null,
  createdAt: '2026-12-02T08:05:00.000Z',
};

const CORRECTION: StockHistoryItem = {
  ...RECEIPT,
  id: 'correction',
  type: 'OUT',
  previousStock: 15,
  newStock: 10,
  reason: 'OTHER',
  supplier: null,
  reference: null,
  notes: null,
  correctsMovementId: 'receipt',
  createdAt: '2026-12-03T09:00:00.000Z',
};

const DETAILS: Record<string, StockMovementDetails> = {
  receipt: { ...RECEIPT, correctedByMovementId: 'correction' },
  correction: { ...CORRECTION, correctedByMovementId: null },
};

const BORIS = {
  ...makeUser(BORIS_ID, { firstName: 'Boris', lastName: 'Stone', status: 'INACTIVE' }),
  email: 'boris@example.com',
  createdAt: '2026-12-01T10:30:00.000Z',
};

const reply = (data: unknown): Response =>
  new Response(JSON.stringify({ success: true, data }));
const refuse = (status: number, code: string): Response =>
  new Response(JSON.stringify({ success: false, error: { code, message: code } }), {
    status,
  });

interface Options {
  role?: Role;
  path?: string;
  items?: StockHistoryItem[];
  totalPages?: number;
}

function open({
  role = 'EMPLOYEE',
  path = '/stock/history',
  items = [CORRECTION, RECEIPT],
  totalPages = 1,
}: Options = {}) {
  const auth = createFakeServer([makeUser('anna', { role })]);
  const server = { items, totalPages, listFails: false, detailsFail: false };
  /** The queries of the history list, in order. */
  const queries: Record<string, string>[] = [];
  const reads: string[] = [];

  vi.stubGlobal('fetch', async (url: string, init: RequestInit): Promise<Response> => {
    const { pathname, searchParams } = new URL(url);
    const resource = pathname.replace('/api/v1', '');
    const authenticated = await auth.fetch(url, init);
    if (resource.startsWith('/auth/') || !authenticated.ok) {
      return authenticated;
    }
    reads.push(resource);

    const paged = (list: unknown[], pages: number) =>
      reply({
        items: list,
        pagination: {
          page: Number(searchParams.get('page') ?? 1),
          limit: 20,
          totalItems: pages > 1 ? pages * 20 : list.length,
          totalPages: pages,
        },
      });

    if (resource === '/stock/history') {
      queries.push(Object.fromEntries(searchParams));
      if (server.listFails) {
        return refuse(500, 'INTERNAL_SERVER_ERROR');
      }
      return paged(
        Number(searchParams.get('page') ?? 1) > server.totalPages ? [] : server.items,
        server.totalPages,
      );
    }
    if (resource.startsWith('/stock/history/')) {
      if (server.detailsFail) {
        return refuse(500, 'INTERNAL_SERVER_ERROR');
      }
      const movement = DETAILS[resource.split('/')[3]!];
      return movement ? reply(movement) : refuse(404, 'RESOURCE_NOT_FOUND');
    }
    if (resource === '/users') {
      return paged([BORIS], 1);
    }
    if (resource === `/users/${BORIS_ID}`) {
      return reply(BORIS);
    }
    if (resource.startsWith('/products/')) {
      return refuse(404, 'RESOURCE_NOT_FOUND');
    }
    return authenticated;
  });
  auth.signIn('anna');

  return {
    ...renderAt(path),
    server,
    queries,
    reads,
    user: userEvent.setup(),
    lastQuery: () => queries[queries.length - 1],
  };
}

const table = (): Promise<HTMLElement> =>
  screen.findByRole('table', { name: 'Stock movements' });
const field = (label: string): HTMLElement => screen.getByLabelText(label);
const texts = (elements: HTMLElement[]) => elements.map((item) => item.textContent);

describe('stock history list', () => {
  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is shown to %s', async (role) => {
    const view = open({ role });

    const rows = within(await table()).getAllByRole('row');
    expect(texts(within(rows[0]!).getAllByRole('columnheader'))).toEqual([
      'Date',
      'Product',
      'Movement',
      'Quantity',
      'Reason',
      'User',
      'Actions',
    ]);
    expect(texts(within(rows[1]!).getAllByRole('cell')).slice(1, 6)).toEqual([
      'Mouse (WM-1)',
      'Stock out (correction) −5',
      '10',
      'Other',
      'Boris Stone',
    ]);
    expect(texts(within(rows[2]!).getAllByRole('cell')).slice(2, 4)).toEqual([
      'Stock in +5',
      '15',
    ]);
    expect(view.lastQuery()).toEqual({ page: '1', limit: '20' });
  });

  it('offers the user filter to an admin only', async () => {
    open({ role: 'ADMIN' });
    await table();
    expect(screen.getByRole('combobox', { name: 'User' })).toBeInTheDocument();
  });

  it.each(['MANAGER', 'EMPLOYEE'] as const)(
    'neither offers %s the user filter nor applies one from the address',
    async (role) => {
      const view = open({ role, path: `/stock/history?userId=${BORIS_ID}` });
      await table();

      expect(screen.queryByRole('combobox', { name: 'User' })).not.toBeInTheDocument();
      expect(view.lastQuery()).not.toHaveProperty('userId');
      expect(view.reads).not.toContain('/users');
    },
  );

  it('says that there are no movements', async () => {
    open({ items: [] });
    expect(
      await screen.findByText('There are no stock movements yet.'),
    ).toBeInTheDocument();
  });

  it('says that the list could not be loaded, and tries again', async () => {
    const view = open();
    view.server.listFails = true;

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    view.server.listFails = false;
    await view.user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await table()).toBeInTheDocument();
  });
});

describe('stock history filters', () => {
  it('sends the search, type, reason and dates', async () => {
    const view = open();
    await table();

    await view.user.type(field('Search by product name or SKU'), ' mouse ');
    await view.user.selectOptions(field('Type'), 'OUT');
    await view.user.selectOptions(field('Reason'), 'DAMAGED');
    fireEvent.change(field('From date (UTC)'), { target: { value: '2026-12-01' } });
    fireEvent.change(field('To date (UTC)'), { target: { value: '2026-12-31' } });

    await waitFor(() =>
      expect(view.lastQuery()).toEqual({
        page: '1',
        limit: '20',
        search: 'mouse',
        type: 'OUT',
        reason: 'DAMAGED',
        from: '2026-12-01',
        to: '2026-12-31',
      }),
    );
  });

  it('offers the reasons of the chosen type and drops one that it lacks', async () => {
    const view = open();
    await table();
    const reasons = () =>
      within(field('Reason'))
        .getAllByRole('option')
        .map((option) => option.getAttribute('value'));
    expect(reasons()).toHaveLength(10);

    await view.user.selectOptions(field('Reason'), 'PURCHASE');
    await view.user.selectOptions(field('Type'), 'OUT');

    expect(reasons()).toEqual([
      '',
      'DAMAGED',
      'EXPIRED',
      'LOST',
      'INTERNAL_USE',
      'OTHER',
    ]);
    await waitFor(() => expect(view.lastQuery()).toHaveProperty('type', 'OUT'));
    expect(view.lastQuery()).not.toHaveProperty('reason');
  });

  // A browser reports a date after each digit of its year. Writing each report to the
  // address put the field back in between, and the year could not be typed. jsdom neither
  // types dates nor shows that, so the reports are made here by hand.
  it.each([
    ['From date (UTC)', 'from'],
    ['To date (UTC)', 'to'],
  ])('keeps "%s" while its year is typed', async (label, name) => {
    const view = open();
    await table();

    for (const year of ['0002', '0020', '0202']) {
      fireEvent.change(field(label), { target: { value: `${year}-12-15` } });
      expect(field(label)).toHaveValue(`${year}-12-15`);
    }
    fireEvent.change(field(label), { target: { value: '2026-12-15' } });
    expect(field(label)).toHaveValue('2026-12-15');

    await waitFor(() => expect(view.lastQuery()).toHaveProperty(name, '2026-12-15'));
    // Only the finished date is asked for.
    expect(view.queries.map((query) => query[name])).toEqual([undefined, '2026-12-15']);
  });

  it('shows the applied date again when a year is left unfinished', async () => {
    open({ path: '/stock/history?from=2026-12-01' });
    await table();

    fireEvent.change(field('From date (UTC)'), { target: { value: '0020-12-01' } });
    fireEvent.blur(field('From date (UTC)'));

    expect(field('From date (UTC)')).toHaveValue('2026-12-01');
  });
  it('does not ask for a range that ends before it starts', async () => {
    const view = open({ path: '/stock/history?from=2026-12-05&to=2026-12-01' });

    expect(
      await screen.findByText('Must not be before the first date.'),
    ).toBeInTheDocument();
    expect(view.queries).toEqual([]);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('ignores invalid values in the address', async () => {
    const view = open({
      path: '/stock/history?page=-1&type=UP&reason=GIFT&from=2026-02-30&productId=1',
    });
    await table();

    expect(view.lastQuery()).toEqual({ page: '1', limit: '20' });
  });

  it('lets an admin filter by any user, inactive ones too', async () => {
    const view = open({ role: 'ADMIN' });
    await table();

    await view.user.click(screen.getByRole('combobox', { name: 'User' }));
    await view.user.click(
      await screen.findByRole('option', { name: 'Boris Stone (boris@example.com)' }),
    );

    await waitFor(() => expect(view.lastQuery()).toHaveProperty('userId', BORIS_ID));
    expect(screen.getByRole('combobox', { name: 'User' })).toHaveValue(
      'Boris Stone (boris@example.com)',
    );
  });

  it('says that nothing matches', async () => {
    open({ items: [], path: '/stock/history?type=IN' });
    expect(await screen.findByText('No movements match.')).toBeInTheDocument();
  });

  it('shows the history of one product, even a deleted one, until cleared', async () => {
    const view = open({ path: `/stock/history?productId=${MOUSE_ID}` });
    await table();

    expect(view.lastQuery()).toHaveProperty('productId', MOUSE_ID);
    expect(screen.getByText('Showing the history of “Mouse” (WM-1).')).toBeVisible();

    await view.user.click(screen.getByRole('button', { name: 'Show all products' }));

    await waitFor(() => expect(view.lastQuery()).not.toHaveProperty('productId'));
    expect(screen.queryByText(/Showing the history of/)).not.toBeInTheDocument();
  });
});

describe('stock history pagination', () => {
  it('moves between pages and returns to the first on a new filter', async () => {
    const view = open({ totalPages: 3 });
    await table();

    await view.user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(view.lastQuery()).toHaveProperty('page', '2'));
    expect(await screen.findByText(/Page 2 of 3/)).toBeInTheDocument();

    await view.user.selectOptions(field('Type'), 'IN');
    await waitFor(() =>
      expect(view.lastQuery()).toMatchObject({ page: '1', type: 'IN' }),
    );
  });

  it('goes to the last page from one beyond it', async () => {
    const view = open({ totalPages: 2, path: '/stock/history?page=9' });

    expect(await screen.findByText(/Page 2 of 2/)).toBeInTheDocument();
    expect(view.lastQuery()).toHaveProperty('page', '2');
  });
});

describe('movement details', () => {
  async function openDetails(options: Options = {}) {
    const view = open({ items: [RECEIPT], ...options });
    await view.user.click(
      await screen.findByRole('button', { name: /^Details of the movement of “Mouse”/ }),
    );
    return { ...view, dialog: screen.getByRole('dialog', { name: 'Movement details' }) };
  }

  const fact = (dialog: HTMLElement, term: string): string | null | undefined =>
    within(dialog).getByText(term).nextElementSibling?.textContent;

  it('shows everything that was recorded', async () => {
    const { dialog } = await openDetails();
    await within(dialog).findByText('INV-7');

    expect(
      [
        'Product',
        'SKU',
        'Movement',
        'Previous stock',
        'Resulting stock',
        'Reason',
        'User',
        'Supplier',
        'Reference',
        'Notes',
      ].map((term) => fact(dialog, term)),
    ).toEqual([
      'Mouse',
      'WM-1',
      'Stock in +5',
      '10',
      '15',
      'Purchase',
      'Boris Stone',
      'Acme',
      'INV-7',
      'Box torn',
    ]);
    expect(within(dialog).getByRole('link', { name: 'Mouse' })).toHaveAttribute(
      'href',
      `/products/${MOUSE_ID}`,
    );
  });

  it('leads to the correction and back', async () => {
    const view = await openDetails({ role: 'ADMIN' });

    await view.user.click(
      await within(view.dialog).findByRole('button', { name: 'View the correction' }),
    );
    await within(view.dialog).findByText('Stock out (correction) −5');
    // The fake server knows no product, as after a deletion.
    expect(await within(view.dialog).findByText(/has been deleted/)).toBeInTheDocument();
    expect(fact(view.dialog, 'Supplier')).toBe('Not provided');
    expect(view.dialog).toContainElement(document.activeElement as HTMLElement);

    await view.user.click(
      within(view.dialog).getByRole('button', { name: 'View the corrected movement' }),
    );
    expect(await within(view.dialog).findByText('INV-7')).toBeInTheDocument();
  });

  it('says that the details could not be loaded, and tries again', async () => {
    const view = open({ items: [RECEIPT] });
    view.server.detailsFail = true;
    await view.user.click(await screen.findByRole('button', { name: /^Details of/ }));
    const dialog = screen.getByRole('dialog');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Something went wrong.',
    );
    view.server.detailsFail = false;
    await view.user.click(within(dialog).getByRole('button', { name: 'Try again' }));

    expect(await within(dialog).findByText('INV-7')).toBeInTheDocument();
  });

  it('says that a movement was not found, and closes', async () => {
    const view = open({ items: [{ ...RECEIPT, id: 'gone' }] });
    await view.user.click(await screen.findByRole('button', { name: /^Details of/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This movement was not found.',
    );
    await view.user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('stock history translations', () => {
  it.each([
    ['hy', 'Պաշարի շարժեր', 'Մանրամասներ', 'Շարժի մանրամասներ', 'Մուտք +5'],
    ['ru', 'Движения товаров', 'Подробнее', 'Сведения о движении', 'Приход +5'],
  ])('is shown in %s', async (language, caption, button, title, movement) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    const view = open({ items: [RECEIPT] });

    const list = await screen.findByRole('table', { name: caption });
    expect(within(list).getByText(movement)).toBeInTheDocument();
    const details = within(list).getByRole('button', { name: /«/ });
    expect(details).toHaveTextContent(button);
    await view.user.click(details);

    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
  });
});
