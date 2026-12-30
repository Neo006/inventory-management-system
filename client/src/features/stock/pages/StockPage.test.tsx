import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer, deferred, makeUser } from '../../../test/fakeAuthServer';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { StockBalance } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const FURNITURE = {
  id: '7f4df1a2-7f2b-4d0e-9a57-3a4b5c6d7e8f',
  name: 'Furniture',
  nameHy: null,
  nameRu: null,
  status: 'ACTIVE',
};

function balance(sku: string, overrides: Partial<StockBalance> = {}): StockBalance {
  return {
    productId: sku.toLowerCase(),
    productName: `Product ${sku}`,
    productNameHy: null,
    productNameRu: null,
    sku,
    category: { id: 'tools', name: 'Tools', nameHy: null, nameRu: null },
    quantity: 10,
    minimumStock: 3,
    productStatus: 'ACTIVE',
    updatedAt: '2026-12-01T10:30:00.000Z',
    ...overrides,
  };
}

const ELECTRONICS = {
  id: 'electronics',
  name: 'Electronics',
  nameHy: 'Էլեկտրոնիկա',
  nameRu: 'Электроника',
};

const BALANCES = [
  balance('IN-1', {
    productNameHy: 'Մկնիկ',
    productNameRu: 'Мышь',
    category: ELECTRONICS,
  }),
  balance('LOW-1', { quantity: 3 }),
  balance('OUT-1', { quantity: 0, minimumStock: 0, productStatus: 'INACTIVE' }),
];

function open({
  path = '/stock',
  role = 'EMPLOYEE',
  items = BALANCES,
}: { path?: string; role?: Role; items?: StockBalance[] } = {}) {
  const auth = createFakeServer([makeUser('anna', { role })]);
  /** The query of each request for balances. */
  const queries: string[] = [];
  const failures: number[] = [];
  let gate: Promise<void> | undefined;

  const reply = (data: unknown): Response =>
    new Response(JSON.stringify({ success: true, data }));
  const page = <Item,>(all: Item[], number: number) => ({
    items: all.slice((number - 1) * 20, number * 20),
    pagination: {
      page: number,
      limit: 20,
      totalItems: all.length,
      totalPages: Math.ceil(all.length / 20),
    },
  });

  vi.stubGlobal('fetch', async (url: string, init: RequestInit): Promise<Response> => {
    const { pathname, search, searchParams } = new URL(url);
    if (pathname.endsWith(`/categories/${FURNITURE.id}`)) {
      return reply(FURNITURE);
    }
    if (pathname.endsWith('/categories')) {
      return reply(page([FURNITURE], 1));
    }
    if (!pathname.endsWith('/stock/balances')) {
      return auth.fetch(url, init);
    }
    queries.push(search);
    await gate;
    const status = failures.shift();
    if (status) {
      return new Response(
        JSON.stringify({ success: false, error: { code: 'X', message: 'x' } }),
        { status },
      );
    }
    const term = searchParams.get('search')?.toLowerCase() ?? '';
    const found = items.filter((item) => item.sku.toLowerCase().includes(term));
    return reply(page(found, Number(searchParams.get('page'))));
  });
  auth.signIn('anna');

  return {
    ...renderAt(path),
    queries,
    failNext: (status: number) => failures.push(status),
    hold: () => {
      const held = deferred();
      gate = held.promise;
      return held.resolve;
    },
    user: userEvent.setup(),
  };
}

const table = (): Promise<HTMLElement> => screen.findByRole('table');
const row = async (sku: string): Promise<HTMLElement> =>
  within(await table()).getByRole('row', { name: new RegExp(sku) });
const many = Array.from({ length: 25 }, (_, index) => balance(`SKU-${index}`));

describe('inventory page', () => {
  it('shows each balance with its statuses and date', async () => {
    const { queries } = open();

    const inStock = await row('IN-1');
    for (const text of ['Product IN-1', '10', 'In stock', 'Active', 'UTC']) {
      expect(inStock).toHaveTextContent(text);
    }
    // A quantity equal to the minimum is low.
    expect(await row('LOW-1')).toHaveTextContent('Low stock');
    const out = await row('OUT-1');
    expect(out).toHaveTextContent('Out of stock');
    expect(out).toHaveTextContent('Inactive');
    expect(within(inStock).getByRole('link', { name: 'Product IN-1' })).toHaveAttribute(
      'href',
      '/products/in-1',
    );
    expect(queries).toEqual(['?page=1&limit=20&lang=en']);
  });

  it('has the category between the product and the SKU', async () => {
    open();
    await table();

    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers.slice(0, 3)).toEqual(['Product', 'Category', 'SKU']);
  });

  it.each([
    ['en', 'Electronics'],
    ['hy', 'Էլեկտրոնիկա'],
    ['ru', 'Электроника'],
  ])('shows the category in "%s"', async (language, name) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

    open();

    expect(await row('IN-1')).toHaveTextContent(name);
    // Null translations: the English name.
    expect(await row('LOW-1')).toHaveTextContent('Tools');
  });

  it.each([
    ['hy', { nameHy: null, nameRu: 'Электроника' }],
    ['ru', { nameHy: 'Էլեկտրոնիկա', nameRu: null }],
    ['hy', { nameHy: '  ', nameRu: null }],
  ])(
    'falls back to English in "%s", not to another language',
    async (language, translations) => {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

      open({
        items: [balance('A-1', { category: { ...ELECTRONICS, ...translations } })],
      });

      const found = await row('A-1');
      expect(found).toHaveTextContent('Electronics');
      expect(found).not.toHaveTextContent(/Электроника|Էլեկտրոնիկա/);
    },
  );

  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is shown to %s', async (role) => {
    open({ role });

    expect(await table()).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Inventory' })).toBeInTheDocument();
  });

  it('takes the search, category and page from the URL', async () => {
    const { queries } = open({
      path: `/stock?search=sku&categoryId=${FURNITURE.id}&page=2`,
      items: many,
    });

    await table();

    expect(queries[0]).toBe(
      `?page=2&limit=20&search=sku&categoryId=${FURNITURE.id}&lang=en`,
    );
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Category filter' })).toHaveValue(
        'Furniture',
      ),
    );
  });

  it('ignores invalid URL values', async () => {
    const { queries } = open({ path: '/stock?page=-1&categoryId=1&status=LOW_STOCK' });

    await table();

    expect(queries).toEqual(['?page=1&limit=20&lang=en']);
  });

  it('searches once typing pauses, from the first page', async () => {
    const { user, router, queries } = open({ path: '/stock?page=2', items: many });
    await table();

    await user.type(screen.getByRole('searchbox'), 'sku-2');

    await waitFor(() => expect(router.state.location.search).toBe('?search=sku-2'));
    await waitFor(() =>
      expect(queries[queries.length - 1]).toBe('?page=1&limit=20&search=sku-2&lang=en'),
    );
    expect(queries).toHaveLength(2);
  });

  it('filters by category from the first page, and clears it', async () => {
    const { user, router } = open({ path: '/stock?page=2', items: many });
    await table();

    await user.click(screen.getByRole('combobox', { name: 'Category filter' }));
    await user.click(await screen.findByRole('option', { name: 'Furniture' }));

    await waitFor(() =>
      expect(router.state.location.search).toBe(`?categoryId=${FURNITURE.id}`),
    );
    await user.click(screen.getByRole('button', { name: 'Clear Category filter' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('pages through the list', async () => {
    const { user, router } = open({ items: many });
    await table();

    await user.click(screen.getByRole('button', { name: /Next/ }));

    expect(await screen.findByText('Product SKU-24')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
  });

  it('moves a page beyond the end to the last one', async () => {
    const { router } = open({ path: '/stock?page=9', items: many });

    expect(await screen.findByText('Product SKU-24')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
  });

  it('shows that it is loading', async () => {
    const view = open();
    const release = view.hold();

    await waitFor(() => expect(view.queries).toHaveLength(1));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    release();

    expect(await table()).toBeInTheDocument();
  });

  it.each([
    ['/stock', 'There are no products yet.'],
    ['/stock?search=zz', 'No products match.'],
  ])('explains an empty list at %s', async (path, message) => {
    open({ path, items: [] });

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('offers a retry after a failure', async () => {
    const view = open();
    view.failNext(500);

    await view.user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await table()).toBeInTheDocument();
  });

  it.each([
    ['hy', 'Մկնիկ', 'Պաշարի վիճակ'],
    ['ru', 'Мышь', 'Состояние запаса'],
  ])('asks and shows names in "%s"', async (language, name, column) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

    const { queries } = open();

    expect(await screen.findByRole('link', { name })).toBeInTheDocument();
    // Without a translation, the English name is shown.
    expect(screen.getByRole('link', { name: 'Product LOW-1' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: column })).toBeInTheDocument();
    expect(queries).toEqual([`?page=1&limit=20&lang=${language}`]);
  });
});
