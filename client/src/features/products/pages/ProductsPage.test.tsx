import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer, makeUser } from '../../../test/fakeAuthServer';
import {
  ACME,
  createFakeProducts,
  ELECTRONICS,
  FURNITURE,
  makeProduct,
  uuid,
} from '../../../test/fakeProducts';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { StockMovement } from '../../stock-history/types';
import type { Product } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  // A chosen language is stored, and would otherwise carry into the next test.
  window.localStorage.clear();
});

const MOUSE = makeProduct('Mouse', {
  sku: 'WM-001',
  nameHy: 'Մկնիկ',
  nameRu: 'Мышь',
  supplier: ACME,
  costPrice: '999999999999.99',
  sellingPrice: '0.05',
});
const DESK = makeProduct('Desk', {
  category: FURNITURE,
  status: 'INACTIVE',
  quantity: 0,
});
const CABLE = makeProduct('Cable', { quantity: 5 });

function open({
  role = 'ADMIN',
  path = '/products',
  products = [MOUSE, DESK, CABLE],
}: { role?: Role; path?: string; products?: Product[] } = {}) {
  const auth = createFakeServer([makeUser('anna', { role })]);
  const server = createFakeProducts(products, auth.fetch);
  vi.stubGlobal('fetch', server.fetch);
  auth.signIn('anna');
  return { ...renderAt(path), server, user: userEvent.setup() };
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const findButton = (name: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name });
const field = (label: string): HTMLElement => screen.getByLabelText(label);
const table = (): Promise<HTMLElement> => screen.findByRole('table');
const row = (name: string): HTMLElement =>
  screen.getByRole('row', { name: new RegExp(name) });
const chooseLanguage = (
  user: ReturnType<typeof open>['user'],
  language: string,
): Promise<void> =>
  user.selectOptions(
    document.querySelector<HTMLSelectElement>('.language-switcher')!,
    language,
  );

async function pick(
  user: ReturnType<typeof open>['user'],
  label: string,
  option: string,
): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('list', () => {
  it('shows products with exact amounts and stock status', async () => {
    const { server } = open();
    await table();

    expect(row('Mouse')).toHaveTextContent('WM-001');
    expect(row('Mouse')).toHaveTextContent('999,999,999,999.99 AMD');
    expect(row('Mouse')).toHaveTextContent('0.05 AMD');
    expect(row('Mouse')).toHaveTextContent('In stock');
    expect(row('Desk')).toHaveTextContent('Out of stock');
    expect(row('Desk')).toHaveTextContent('Inactive');
    // At the minimum is already low.
    expect(row('Cable')).toHaveTextContent('Low stock');
    expect(server.reads('/products')).toEqual([
      '/products?page=1&sortBy=createdAt&sortOrder=desc&limit=20',
    ]);
  });

  it('takes search, filters, sorting and page from the URL', async () => {
    const { server } = open({
      path: `/products?search=mou&categoryId=${ELECTRONICS.id}&supplierId=${ACME.id}&status=ACTIVE&sortBy=sku&sortOrder=asc`,
    });
    await table();

    expect(server.reads('/products')[0]).toBe(
      `/products?page=1&categoryId=${ELECTRONICS.id}&supplierId=${ACME.id}&status=ACTIVE&sortBy=sku&sortOrder=asc&limit=20&search=mou`,
    );
    expect(field('Search by name or SKU')).toHaveValue('mou');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Category filter' })).toHaveValue(
        'Electronics',
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Supplier filter' })).toHaveValue(
        'Acme',
      ),
    );
    expect(field('Status')).toHaveValue('ACTIVE');
    expect(field('Sort by')).toHaveValue('sku');
  });

  it('ignores invalid URL parameters', async () => {
    const { server } = open({
      path: '/products?status=DELETED&page=-2&categoryId=1&sortBy=quantity&sortOrder=up',
    });
    await table();

    expect(server.reads('/products')[0]).toBe(
      '/products?page=1&sortBy=createdAt&sortOrder=desc&limit=20',
    );
  });

  it('searches once typing pauses, and filters by category', async () => {
    const { user, server, router } = open();
    await table();

    await user.type(field('Search by name or SKU'), 'wm-0');
    await waitFor(() => expect(screen.queryByText('Desk')).not.toBeInTheDocument());
    expect(server.reads('/products')).toHaveLength(2);

    await pick(user, 'Category filter', 'Furniture');
    expect(await screen.findByText('No products match.')).toBeInTheDocument();
    expect(router.state.location.search).toContain(`categoryId=${FURNITURE.id}`);
    // A filter offers inactive categories too.
    expect(server.reads('/categories')).toEqual(['/categories?limit=20']);

    await user.click(button('Clear Category filter'));
    await waitFor(() => expect(router.state.location.search).toBe('?search=wm-0'));
  });

  it('sends the language only when sorting by name, and asks again when it changes', async () => {
    const { user, server } = open();
    await table();

    await chooseLanguage(user, 'ru');
    expect(row('Мышь')).toBeInTheDocument();
    expect(server.reads('/products')).toHaveLength(1);

    await user.selectOptions(field('Сортировать по'), 'name');
    await waitFor(() => expect(server.reads('/products')[1]).toContain('lang=ru'));
    await chooseLanguage(user, 'hy');
    await waitFor(() => expect(server.reads('/products')[2]).toContain('lang=hy'));
  });

  it('pages through the list and returns from beyond the last page', async () => {
    const many = Array.from({ length: 21 }, (_, index) => makeProduct(`Item ${index}`));
    const { user, router } = open({ products: many, path: '/products?page=9' });

    await waitFor(() => expect(router.state.location.search).toBe('?page=2'));
    expect(await screen.findByText('Item 20')).toBeInTheDocument();
    await user.click(button('Previous'));
    expect(await screen.findByText('Item 0')).toBeInTheDocument();
  });

  it('says when there is nothing, and offers a retry after a failure', async () => {
    const { user, server } = open({ products: [] });
    server.failNext('GET /products', [500, 'INTERNAL_SERVER_ERROR']);

    expect(await screen.findByText('Something went wrong. Try again.')).toBeVisible();
    await user.click(button('Try again'));
    expect(await screen.findByText('There are no products yet.')).toBeInTheDocument();
  });

  it('gives an employee no way to change anything', async () => {
    open({ role: 'EMPLOYEE' });
    await table();

    expect(screen.queryByRole('button', { name: 'New product' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /^(Edit|Delete|Deactivate)/ }),
    ).toBeNull();
  });
});

describe('create', () => {
  async function fill(user: ReturnType<typeof open>['user']): Promise<void> {
    await user.click(await findButton('New product'));
    await user.type(field('Product code (SKU)'), ' KB-1 ');
    await pick(user, 'Category', 'Electronics');
    await user.type(field('Cost price (AMD)'), '1200.5');
    await user.type(field('Selling price (AMD)'), '1800');
    await user.type(field('Name (En)'), 'Keyboard');
  }

  it('sends the filled fields, with prices as text', async () => {
    const { user, server } = open({ role: 'MANAGER' });
    await fill(user);
    await pick(user, 'Supplier', 'Acme');
    await user.type(field('Name (Hy)'), ' Ստեղնաշար ');
    await user.click(button('Create'));

    expect(await screen.findByText('Product created.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({
      name: 'Keyboard',
      nameHy: 'Ստեղնաշար',
      sku: 'KB-1',
      categoryId: ELECTRONICS.id,
      supplierId: ACME.id,
      costPrice: '1200.5',
      sellingPrice: '1800',
      minimumStock: 0,
    });
    // Only active ones can be assigned.
    expect(server.reads('/categories')).toContain('/categories?limit=20&status=ACTIVE');
    expect(server.reads('/suppliers')).toContain('/suppliers?limit=20&status=ACTIVE');
    expect(screen.queryByLabelText(/^Quantity/)).toBeNull();
  });

  it('validates before sending', async () => {
    const { user, server } = open();
    await user.click(await findButton('New product'));
    await user.type(field('Cost price (AMD)'), '-1');
    await user.type(field('Selling price (AMD)'), '1.005');
    await user.clear(field('Minimum stock'));
    await user.type(field('Minimum stock'), '2.5');
    await user.click(button('Create'));

    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a SKU.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getAllByText(/^Enter an amount/)).toHaveLength(2);
    expect(screen.getByText(/^Enter a whole number/)).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('limits a description by characters, not code units', async () => {
    const { user, server } = open();
    await fill(user);
    await user.click(field('Description (En)'));
    await user.paste('😀'.repeat(2001));
    await user.click(button('Create'));
    expect(await screen.findByText('Use at most 2000 characters.')).toBeVisible();

    await user.clear(field('Description (En)'));
    await user.paste('😀'.repeat(2000));
    await user.click(button('Create'));
    expect(await screen.findByText('Product created.')).toBeInTheDocument();
    expect(server.writes()).toHaveLength(1);
  });

  it('shows a duplicate SKU at its field', async () => {
    const { user, server } = open();
    await fill(user);
    server.failNext('POST /products', [409, 'DUPLICATE_RESOURCE']);
    await user.click(button('Create'));

    await waitFor(() => expect(field('Product code (SKU)')).toHaveFocus());
    expect(field('Product code (SKU)')).toHaveAccessibleDescription(/already exists/);
    expect(field('Name (En)')).toHaveValue('Keyboard');
  });

  it.each([
    [
      [409, 'INVALID_OPERATION'],
      'The selected category or supplier is inactive. Choose another.',
    ],
    [[404, 'RESOURCE_NOT_FOUND'], 'The product, category or supplier no longer exists.'],
    [[500, 'INTERNAL_SERVER_ERROR'], 'Something went wrong. Try again.'],
  ] as const)('explains %s and keeps the input', async ([status, code], message) => {
    const { user, server } = open();
    await fill(user);
    server.failNext('POST /products', [status, code]);
    await user.click(button('Create'));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(field('Name (En)')).toHaveValue('Keyboard');
  });

  it('shows a rejected field at its input', async () => {
    const { user, server } = open();
    await fill(user);
    server.failNext('POST /products', [
      400,
      'VALIDATION_ERROR',
      [{ field: 'categoryId', message: 'server text' }],
    ]);
    await user.click(button('Create'));

    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: 'Category' }),
      ).toHaveAccessibleDescription('Enter a valid value.'),
    );
  });
});

describe('edit and status', () => {
  it('sends only what changed, and can remove the supplier', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Mouse (WM-001)'));
    expect(field('Cost price (AMD)')).toHaveValue('999999999999.99');
    expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue('Electronics');

    await user.click(button('Clear Supplier'));
    await user.clear(field('Name (Ru)'));
    await user.clear(field('Selling price (AMD)'));
    await user.type(field('Selling price (AMD)'), '10');
    await user.click(button('Save'));

    expect(await screen.findByText('Product updated.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({
      nameRu: '',
      supplierId: null,
      sellingPrice: '10',
    });
  });

  it('sends nothing when nothing changed', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Desk (DESK)'));
    await user.click(button('Save'));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(server.writes()).toEqual([]);
  });

  it('confirms a deactivation, and activates directly', async () => {
    const { user, server } = open();
    await user.click(await findButton('Deactivate Mouse (WM-001)'));
    expect(server.writes()).toEqual([]);
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }),
    );
    expect(await screen.findByText('Product deactivated.')).toBeInTheDocument();

    await user.click(await findButton('Activate Desk (DESK)'));
    expect(await screen.findByText('Product activated.')).toBeInTheDocument();
    expect(server.writes().map((call) => call.body)).toEqual([
      { status: 'INACTIVE' },
      { status: 'ACTIVE' },
    ]);
  });

  it('deletes only after a confirmation', async () => {
    const { user, server } = open({ role: 'MANAGER' });
    await user.click(await findButton('Delete Mouse (WM-001)'));
    await user.click(button('Cancel'));
    expect(server.writes()).toEqual([]);

    await user.click(button('Delete Mouse (WM-001)'));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findByText('Product deleted.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('WM-001')).toBeNull());
    expect(server.writes()).toEqual([
      { method: 'DELETE', url: `/products/${MOUSE.id}`, body: undefined },
    ]);
  });
});

describe('details', () => {
  const MOVEMENT = {
    id: uuid(),
    user: { id: uuid(), firstName: 'John', lastName: 'Smith' },
    type: 'IN' as const,
    quantity: 20,
    previousStock: 0,
    newStock: 20,
    reason: 'PURCHASE' as const,
    correctsMovementId: null,
    createdAt: '2026-12-02T08:05:00.000Z',
  };

  function openDetails(
    role: Role,
    product: Product = MOUSE,
    movements: StockMovement[] = [MOVEMENT],
  ) {
    const auth = createFakeServer([makeUser('anna', { role })]);
    const server = createFakeProducts([product], auth.fetch, movements);
    vi.stubGlobal('fetch', server.fetch);
    auth.signIn('anna');
    return {
      ...renderAt(`/products/${product.id}`),
      server,
      user: userEvent.setup(),
    };
  }

  const heading = (name: string): Promise<HTMLElement> =>
    screen.findByRole('heading', { level: 1, name });

  it('is reached from the list', async () => {
    const { user, router } = open();
    await user.click(await screen.findByRole('link', { name: 'Mouse' }));

    expect(await heading('Mouse')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/products/${MOUSE.id}`);
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows the product and its recent movements, read-only to an employee', async () => {
    const { server, user } = openDetails('EMPLOYEE');

    expect(await heading('Mouse')).toBeInTheDocument();
    expect(screen.getByText('999,999,999,999.99 AMD')).toBeInTheDocument();
    expect(screen.getByText('In stock')).toBeInTheDocument();
    const movement = await screen.findByRole('row', { name: /Purchase/ });
    expect(movement).toHaveTextContent('Stock in +20');
    expect(movement).not.toHaveTextContent('→');
    expect(movement).toHaveTextContent('John Smith');
    expect(movement).toHaveTextContent('8:05');
    expect(movement).toHaveTextContent('UTC');
    expect(screen.getByRole('link', { name: 'View full history' })).toHaveAttribute(
      'href',
      `/stock/history?productId=${MOUSE.id}`,
    );
    expect(server.reads('/stock/history')).toEqual([
      `/stock/history?productId=${MOUSE.id}&limit=10`,
    ]);
    expect(
      screen.queryByRole('button', { name: /^(Edit|Delete|Deactivate)/ }),
    ).toBeNull();

    await chooseLanguage(user, 'hy');
    expect(await heading('Մկնիկ')).toBeInTheDocument();
    expect(screen.getByText('Էլեկտրոնիկա')).toBeInTheDocument();
  });

  it.each([
    [
      'en',
      ['Date', 'Movement', 'Quantity', 'Reason', 'User'],
      ['Stock in +5', 'Stock out −2', 'Stock out (correction) −5'],
    ],
    [
      'hy',
      ['Ամսաթիվ', 'Շարժ', 'Քանակ', 'Պատճառ', 'Օգտատեր'],
      ['Մուտք +5', 'Ելք −2', 'Ելք (ուղղում) −5'],
    ],
    [
      'ru',
      ['Дата', 'Движение', 'Количество', 'Причина', 'Пользователь'],
      ['Приход +5', 'Расход −2', 'Расход (корректировка) −5'],
    ],
  ])(
    'shows each movement as a signed change and the balance it left, in %s',
    async (language, headers, changes) => {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      openDetails('EMPLOYEE', MOUSE, [
        { ...MOVEMENT, id: uuid(), quantity: 5, previousStock: 10, newStock: 15 },
        {
          ...MOVEMENT,
          id: uuid(),
          type: 'OUT',
          quantity: 2,
          previousStock: 15,
          newStock: 13,
          reason: 'DAMAGED',
        },
        {
          ...MOVEMENT,
          id: uuid(),
          type: 'OUT',
          quantity: 5,
          previousStock: 13,
          newStock: 8,
          reason: 'OTHER',
          correctsMovementId: uuid(),
        },
      ]);

      const table = await screen.findByRole('table');
      const texts = (cells: HTMLElement[]) => cells.map((cell) => cell.textContent);
      expect(texts(within(table).getAllByRole('columnheader'))).toEqual(headers);
      const rows = within(table).getAllByRole('row').slice(1);
      expect(
        rows.map((row) => texts(within(row).getAllByRole('cell')).slice(1, 3)),
      ).toEqual([
        [changes[0], '15'],
        [changes[1], '13'],
        [changes[2], '8'],
      ]);
    },
  );

  it('shows the product even if the movements cannot be loaded', async () => {
    const { server, user } = openDetails('ADMIN', MOUSE, []);
    server.failNext('GET /stock/history', [500, 'INTERNAL_SERVER_ERROR']);

    expect(await heading('Mouse')).toBeInTheDocument();
    expect(
      await screen.findByText('The stock movements could not be loaded.'),
    ).toBeInTheDocument();
    await user.click(button('Try again'));
    expect(await screen.findByText('There are no stock movements yet.')).toBeVisible();
  });

  it('returns to the list after a deletion, without asking for the product again', async () => {
    const { server, user, router } = openDetails('ADMIN');
    await user.click(await findButton('Delete Mouse (WM-001)'));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );

    expect(await screen.findByText('There are no products yet.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/products');
    expect(server.reads(`/products/${MOUSE.id}`)).toHaveLength(1);
  });

  it.each([
    [404, 'RESOURCE_NOT_FOUND'],
    [400, 'VALIDATION_ERROR'],
  ] as const)('says that a product answering %s does not exist', async (status, code) => {
    const { server } = openDetails('ADMIN');
    server.failNext('GET /products/:id', [status, code]);

    expect(await screen.findByRole('alert')).toHaveTextContent('does not exist');
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  });
});

describe('references, failures and input', () => {
  async function fillRequired(user: ReturnType<typeof open>['user']): Promise<void> {
    await user.click(await findButton('New product'));
    await user.type(field('Product code (SKU)'), 'KB-1');
    await user.type(field('Name (En)'), 'Keyboard');
    await user.type(field('Cost price (AMD)'), '1');
    await user.type(field('Selling price (AMD)'), '2');
    await pick(user, 'Category', 'Electronics');
  }

  it('stops offering a category that was refused', async () => {
    const { user, server } = open();
    await fillRequired(user);
    server.deactivateCategory(ELECTRONICS.id);
    server.failNext('POST /products', [409, 'INVALID_OPERATION']);
    await user.click(button('Create'));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('combobox', { name: 'Category' }));
    expect(await screen.findByRole('option', { name: 'Furniture' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Electronics' })).toBeNull();
  });

  it('keeps an unchanged category out of an edit, and sends a new one', async () => {
    const { user, server } = open();
    server.deactivateCategory(ELECTRONICS.id);
    await user.click(await findButton('Edit Mouse (WM-001)'));
    await user.type(field('Product code (SKU)'), '-B');
    await user.click(button('Save'));
    await screen.findByText('Product updated.');

    await user.click(await findButton('Edit Cable (CABLE)'));
    await pick(user, 'Category', 'Furniture');
    await user.click(button('Save'));

    await waitFor(() => expect(server.writes()).toHaveLength(2));
    expect(server.writes().map((call) => call.body)).toEqual([
      { sku: 'WM-001-B' },
      { categoryId: FURNITURE.id },
    ]);
  });

  it('accepts a decimal comma and sends a dot', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Mouse (WM-001)'));
    await user.clear(field('Selling price (AMD)'));
    await user.type(field('Selling price (AMD)'), '1500,50');
    await user.click(button('Save'));

    await screen.findByText('Product updated.');
    expect(server.writes()[0]?.body).toEqual({ sellingPrice: '1500.50' });
  });

  it('names the SKU before deleting', async () => {
    const { user } = open();
    await user.click(await findButton('Delete Mouse (WM-001)'));

    expect(screen.getByRole('alertdialog')).toHaveTextContent('Mouse (WM-001)');
  });

  it.each([
    ['PATCH /products/:id', 'Deactivate', 'Deactivate Mouse (WM-001)'],
    ['DELETE /products/:id', 'Delete', 'Delete Mouse (WM-001)'],
  ])('reports a failed %s and closes the dialog', async (key, confirm, name) => {
    const { user, server } = open();
    await user.click(await findButton(name));
    server.failNext(key, [500, 'INTERNAL_SERVER_ERROR']);
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: confirm }),
    );

    expect(await screen.findByText('Something went wrong. Try again.')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(row('Mouse')).toBeInTheDocument();
  });

  it('allows one status change at a time', async () => {
    const { user, server } = open();
    const release = server.holdNext('PATCH /products/:id');
    await user.click(await findButton('Activate Desk (DESK)'));

    expect(button('Deactivate Mouse (WM-001)')).toBeDisabled();
    release();
    expect(await screen.findByText('Product activated.')).toBeInTheDocument();
  });
});

describe('required fields', () => {
  it('marks only them', async () => {
    const { user } = open();
    await user.click(await findButton('New product'));

    const dialog = screen.getByRole('dialog');
    const marked = [...dialog.querySelectorAll('.field__label--required')];
    expect(marked.map((label) => label.textContent)).toEqual([
      'Product code (SKU)',
      'Category',
      'Cost price (AMD)',
      'Selling price (AMD)',
      'Name (En)',
    ]);
    expect(dialog.querySelectorAll('[aria-required="true"]')).toHaveLength(5);
  });
});

describe('product code', () => {
  it.each([
    ['en', 'Product code (SKU)', 'e.g. TEST-001'],
    ['hy', 'Ապրանքի կոդ (SKU)', 'օր. TEST-001'],
    ['ru', 'Код товара (SKU)', 'например, TEST-001'],
  ])('is named so in %s, in the list and both forms', async (language, label, hint) => {
    window.localStorage.setItem('ims.language', language);
    const { user } = open({ products: [MOUSE] });
    await table();
    expect(screen.getByRole('columnheader', { name: label })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: label })).toHaveValue('sku');

    for (const opener of ['.page-header button', '.row-actions button']) {
      await user.click(document.querySelector<HTMLElement>(opener)!);
      expect(field(label)).toHaveAttribute('placeholder', hint);
      await user.keyboard('{Escape}');
    }
  });
});
