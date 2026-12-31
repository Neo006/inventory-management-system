import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer, deferred, makeUser } from '../../../test/fakeAuthServer';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { Product } from '../../products/types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const MOUSE: Product = {
  id: 'mouse',
  name: 'Mouse',
  nameHy: 'Մկնիկ',
  nameRu: 'Мышь',
  sku: 'WM-1',
  description: null,
  descriptionHy: null,
  descriptionRu: null,
  category: { id: 'tools', name: 'Tools', nameHy: null, nameRu: null },
  supplier: null,
  costPrice: '10.00',
  sellingPrice: '15.00',
  minimumStock: 1,
  status: 'ACTIVE',
  quantity: 10,
  createdAt: '2026-12-01T10:30:00.000Z',
  updatedAt: '2026-12-01T10:30:00.000Z',
};

const MOVEMENT = {
  id: 'earlier',
  user: { id: 'anna', firstName: 'anna', lastName: 'User' },
  type: 'IN',
  quantity: 4,
  previousStock: 6,
  newStock: 10,
  reason: 'PURCHASE',
  correctsMovementId: null,
  createdAt: '2026-12-01T10:30:00.000Z',
};

type PostAnswer =
  | 'network'
  | 'html'
  | {
      status: number;
      code: string;
      details?: { field: string; message: string }[];
    };

const reply = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify({ success: true, data }), { status });
const refuse = (status: number, code: string, details?: unknown): Response =>
  new Response(
    JSON.stringify({ success: false, error: { code, message: code, details } }),
    { status },
  );
const page = (items: unknown[]) => ({
  items,
  pagination: { page: 1, limit: 20, totalItems: items.length, totalPages: 1 },
});

function open({ role = 'EMPLOYEE' }: { role?: Role } = {}) {
  const auth = createFakeServer([makeUser('anna', { role })]);
  /** What the server holds. Tests change it to stand for others' changes. */
  const server = {
    product: { ...MOUSE } as Product | null,
    movements: [MOVEMENT],
    historyFails: false,
  };
  const bodies: unknown[] = [];
  const reads: string[] = [];
  const answers: PostAnswer[] = [];
  let gate: Promise<void> | undefined;

  vi.stubGlobal('fetch', async (url: string, init: RequestInit): Promise<Response> => {
    const { pathname, search } = new URL(url);
    const path = pathname.replace('/api/v1', '');
    const authenticated = await auth.fetch(url, init);
    if (path.startsWith('/auth/') || !authenticated.ok) {
      return authenticated;
    }

    if (path === '/stock/out') {
      bodies.push(JSON.parse(String(init.body)));
      await gate;
      const answer = answers.shift();
      if (answer === 'network') {
        throw new TypeError('Failed to fetch');
      }
      if (answer === 'html') {
        return new Response('<html>Bad gateway</html>', { status: 502 });
      }
      if (answer) {
        return refuse(answer.status, answer.code, answer.details);
      }
      const { quantity } = bodies[bodies.length - 1] as { quantity: number };
      const previousStock = server.product?.quantity ?? 0;
      const newStock = previousStock - quantity;
      return reply(
        {
          movement: { id: 'new', previousStock, newStock },
          balance: { productId: MOUSE.id, quantity: newStock },
        },
        201,
      );
    }

    reads.push(`${path}${search}`);
    if (path === '/products') {
      return reply(page(server.product ? [server.product] : []));
    }
    if (path === `/products/${MOUSE.id}`) {
      return server.product ? reply(server.product) : refuse(404, 'RESOURCE_NOT_FOUND');
    }
    if (path === '/stock/history') {
      return server.historyFails
        ? refuse(500, 'INTERNAL_SERVER_ERROR')
        : reply(page(server.movements));
    }
    return authenticated;
  });
  auth.signIn('anna');

  const user = userEvent.setup();
  const field = (label: string): HTMLElement => screen.getByLabelText(label);
  const submitButton = (): HTMLElement =>
    screen.getByRole('button', { name: 'Record stock out' });

  async function choose(label: string, option: string): Promise<void> {
    await user.click(screen.getByRole('combobox', { name: label }));
    await user.click(await screen.findByRole('option', { name: option }));
  }

  return {
    ...renderAt('/stock/out'),
    auth,
    server,
    bodies,
    reads,
    user,
    field,
    choose,
    submitButton,
    answer: (next: PostAnswer) => answers.push(next),
    hold: () => {
      const held = deferred();
      gate = held.promise;
      return held.resolve;
    },
    submit: () => user.click(submitButton()),
    ready: () => screen.findByRole('heading', { level: 1, name: 'Stock out' }),
    /** The required fields, and whatever else is asked for. */
    async fill({
      quantity = '5',
      reason = 'DAMAGED',
      reference = '',
      notes = '',
    } = {}): Promise<void> {
      await screen.findByRole('heading', { level: 1, name: 'Stock out' });
      await choose('Product', 'Mouse (WM-1)');
      await user.type(field('Quantity'), quantity);
      await user.selectOptions(field('Reason'), reason);
      if (reference) {
        await user.type(field('Reference'), reference);
      }
      if (notes) {
        await user.type(field('Notes'), notes);
      }
    },
    expectPreserved(): void {
      expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue(
        'Mouse (WM-1)',
      );
      expect(field('Quantity')).toHaveValue('5');
      expect(field('Reason')).toHaveValue('DAMAGED');
      expect(field('Reference')).toHaveValue('INV-7');
      expect(field('Notes')).toHaveValue('Box torn');
    },
  };
}

const EVERYTHING = { reference: 'INV-7', notes: 'Box torn' };

describe('stock out page', () => {
  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is shown to %s', async (role) => {
    const view = open({ role });

    await view.ready();
    expect(view.submitButton()).toBeEnabled();
  });

  it('offers only active products, by name, and shows the stock', async () => {
    const view = open();
    await view.fill();

    expect(view.reads).toContain(
      '/products?page=1&status=ACTIVE&sortBy=name&sortOrder=asc&limit=20&lang=en',
    );
    expect(await screen.findByText('In stock now: 10')).toBeInTheDocument();
  });

  it('shows that there is no stock', async () => {
    const view = open();
    view.server.product = { ...MOUSE, quantity: 0 };
    await view.fill();

    expect(await screen.findByText('In stock now: 0')).toBeInTheDocument();
  });

  it('offers the reasons of a stock out only, and no supplier', async () => {
    const view = open();
    await view.ready();

    const options = within(view.field('Reason')).getAllByRole('option');

    expect(options.map((option) => option.getAttribute('value'))).toEqual([
      '',
      'DAMAGED',
      'EXPIRED',
      'LOST',
      'INTERNAL_USE',
      'OTHER',
    ]);
    expect(screen.queryByRole('combobox', { name: 'Supplier' })).not.toBeInTheDocument();
  });
});

describe('stock out validation', () => {
  it('requires a product, a quantity and a reason', async () => {
    const view = open();
    await view.ready();

    await view.submit();

    expect(await screen.findByText('Choose a product.')).toBeInTheDocument();
    expect(screen.getByText(/Enter a whole number from 1/)).toBeInTheDocument();
    expect(screen.getByText('Choose a reason.')).toBeInTheDocument();
    expect(view.bodies).toEqual([]);
  });

  it.each(['0', '-1', '1.5', '1,5', '1e3', 'ten', '2147483648'])(
    'refuses the quantity "%s"',
    async (quantity) => {
      const view = open();
      await view.fill({ quantity });

      await view.submit();

      expect(await screen.findByText(/Enter a whole number from 1/)).toBeInTheDocument();
      expect(view.field('Quantity')).toHaveAttribute('aria-invalid', 'true');
      expect(view.bodies).toEqual([]);
    },
  );

  it('accepts the largest quantity', async () => {
    const view = open();
    await view.fill({ quantity: '2147483647' });

    await view.submit();

    await waitFor(() => expect(view.bodies).toHaveLength(1));
    expect(view.bodies[0]).toMatchObject({ quantity: 2_147_483_647 });
  });

  it.each([
    ['Reference', 150, 'Use at most 150 characters.'],
    ['Notes', 2000, 'Use at most 2000 characters.'],
  ])('limits the %s to %i characters', async (label, max, message) => {
    const view = open();
    await view.fill();
    await view.user.click(view.field(label));
    await view.user.paste('a'.repeat(max + 1));

    await view.submit();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(view.bodies).toEqual([]);

    // Counted as the server counts: an emoji is one character.
    await view.user.clear(view.field(label));
    await view.user.paste('\u{1F4E6}'.repeat(max));
    await view.submit();
    await waitFor(() => expect(view.bodies).toHaveLength(1));
  });
});

describe('a successful stock out', () => {
  it('sends only what was filled in, then shows the result and clears the form', async () => {
    const view = open();
    await view.fill({ reference: '   ' });

    await view.submit();

    expect(
      await screen.findByText('Stock removed for “Mouse” (WM-1). Quantity: 10 → 5.'),
    ).toBeInTheDocument();
    expect(view.bodies).toEqual([{ productId: 'mouse', quantity: 5, reason: 'DAMAGED' }]);
    expect(screen.getByText('Stock removed.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View product' })).toHaveAttribute(
      'href',
      '/products/mouse',
    );
    expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('');
    expect(view.field('Quantity')).toHaveValue('');
    expect(view.field('Reason')).toHaveValue('');
  });

  it('sends the optional fields, trimmed', async () => {
    const view = open();
    await view.fill({ reference: ' INV-7 ', notes: ' Box torn ' });

    await view.submit();

    await waitFor(() => expect(view.bodies).toHaveLength(1));
    expect(view.bodies[0]).toEqual({
      productId: 'mouse',
      quantity: 5,
      reason: 'DAMAGED',
      reference: 'INV-7',
      notes: 'Box torn',
    });
  });

  it('marks products, balances and movements as out of date', async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const view = open();
    await view.fill();

    await view.submit();
    await screen.findByText(/Quantity: 10 → 5/);

    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
    expect(keys).toEqual(
      expect.arrayContaining(['products', 'stockBalances', 'stockHistory']),
    );
  });

  it('is sent once however often the button is pressed, with the inputs locked', async () => {
    const view = open();
    await view.fill();
    const release = view.hold();

    await view.submit();
    await waitFor(() => expect(view.bodies).toHaveLength(1));
    await view.submit();
    await view.submit();

    expect(view.field('Quantity')).toBeDisabled();
    expect(view.submitButton()).toHaveAttribute('aria-busy', 'true');
    release();
    await screen.findByText(/Quantity: 10 → 5/);
    expect(view.bodies).toHaveLength(1);
  });

  it('renews an expired session before sending, so the stock out is sent once', async () => {
    const view = open();
    await view.fill();
    view.auth.expireAccessTokens();

    await view.submit();

    expect(await screen.findByText(/Quantity: 10 → 5/)).toBeInTheDocument();
    expect(view.auth.count('/stock/out')).toBe(1);
  });
});

describe('a refused stock out', () => {
  it('is not replayed after a 401', async () => {
    const view = open();
    await view.fill(EVERYTHING);
    view.answer({ status: 401, code: 'UNAUTHORIZED' });

    await view.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(view.auth.count('/stock/out')).toBe(1);
    view.expectPreserved();
  });

  it('puts invalid fields reported by the server on the form', async () => {
    const view = open();
    await view.fill(EVERYTHING);
    view.answer({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'reference', message: 'server text' }],
    });

    await view.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the marked fields.',
    );
    expect(view.field('Reference')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    view.expectPreserved();
  });

  it.each([
    [429, 'TOO_MANY_REQUESTS', 'Too many attempts. Try again later.'],
    [403, 'FORBIDDEN', 'You do not have permission to do this.'],
    [415, 'VALIDATION_ERROR', 'Something went wrong. Try again.'],
  ])('explains a %i %s and keeps the values', async (status, code, message) => {
    const view = open();
    await view.fill(EVERYTHING);
    view.answer({ status, code });

    await view.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    view.expectPreserved();
    expect(view.submitButton()).toBeEnabled();
  });

  it('marks the quantity when there is not enough stock and reads it again', async () => {
    const view = open();
    await view.fill(EVERYTHING);
    await screen.findByText('In stock now: 10');
    view.server.product = { ...MOUSE, quantity: 3 };
    view.answer({ status: 409, code: 'INSUFFICIENT_STOCK' });

    await view.submit();

    expect(
      await screen.findByText('Not enough stock. Check the quantity in stock.'),
    ).toBeInTheDocument();
    expect(view.field('Quantity')).toHaveAttribute('aria-invalid', 'true');
    expect(await screen.findByText('In stock now: 3')).toBeInTheDocument();
    view.expectPreserved();
  });

  it('leaves a quantity above the shown stock to the server', async () => {
    const view = open();
    await view.fill({ quantity: '11' });
    await screen.findByText('In stock now: 10');

    await view.submit();

    await waitFor(() => expect(view.bodies).toHaveLength(1));
  });

  type Server = ReturnType<typeof open>['server'];

  it.each<[string, number, (server: Server) => void, string]>([
    [
      'became inactive',
      409,
      (server) => (server.product = { ...MOUSE, status: 'INACTIVE' }),
      'This product is inactive. Choose another.',
    ],
    [
      'was deleted',
      404,
      (server) => (server.product = null),
      'This product no longer exists.',
    ],
  ])('marks the product when it %s', async (_case, status, change, message) => {
    const view = open();
    await view.fill();
    change(view.server);
    view.answer({
      status,
      code: status === 404 ? 'RESOURCE_NOT_FOUND' : 'INVALID_OPERATION',
    });

    await view.submit();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Product' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(view.field('Quantity')).toHaveValue('5');
  });

  it('gives a general explanation when the product is not at fault', async () => {
    const view = open();
    await view.fill();
    view.answer({ status: 409, code: 'INVALID_OPERATION' });

    await view.submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The product or its stock may have changed',
    );
  });
});

describe('a stock out with an unknown outcome', () => {
  const warning = 'The stock out may already have been recorded.';
  const notRecorded = 'It was not recorded – allow another attempt';
  const recorded = 'It was recorded – clear the form';

  const button = (name: string): HTMLElement => screen.getByRole('button', { name });

  async function fail(answer: PostAnswer = 'network') {
    const view = open();
    await view.fill(EVERYTHING);
    view.answer(answer);
    await view.submit();
    await screen.findByText(warning);
    return view;
  }

  it.each<[string, PostAnswer]>([
    ['the connection fails', 'network'],
    ['the answer cannot be read', 'html'],
    ['the server fails', { status: 500, code: 'INTERNAL_SERVER_ERROR' }],
  ])('warns when %s, keeps every value and never resends', async (_case, answer) => {
    const view = await fail(answer);

    view.expectPreserved();
    expect(view.field('Quantity')).toBeDisabled();
    expect(view.submitButton()).toBeDisabled();
    await view.submit();
    expect(view.auth.count('/stock/out')).toBe(1);
    expect(screen.queryByText('Stock removed.')).not.toBeInTheDocument();
  });

  it('shows the recent movements of the product and reads the stock again', async () => {
    const view = open();
    await view.fill(EVERYTHING);
    await screen.findByText('In stock now: 10');
    // The server recorded it, and only the answer was lost.
    view.server.product = { ...MOUSE, quantity: 5 };
    view.answer('network');

    await view.submit();

    const table = await screen.findByRole('table', { name: 'Recent stock movements' });
    expect(
      within(table).getByRole('row', { name: /Stock in \+4 10 Purchase/ }),
    ).toBeInTheDocument();
    expect(view.reads).toContain('/stock/history?productId=mouse&limit=10');
    expect(await screen.findByText('In stock now: 5')).toBeInTheDocument();
  });

  it('reads the movements again on request', async () => {
    const view = await fail();
    await screen.findByRole('table');
    view.server.movements = [{ ...MOVEMENT, previousStock: 10, newStock: 15 }];

    await view.user.click(button('Check again'));

    expect(
      await screen.findByRole('row', { name: /Stock in \+4 15 Purchase/ }),
    ).toBeInTheDocument();
  });

  it('allows nothing until the movements could be read', async () => {
    const view = open();
    await view.fill(EVERYTHING);
    view.server.historyFails = true;
    view.answer('network');
    await view.submit();
    await screen.findByText('The stock movements could not be loaded.');

    expect(button(notRecorded)).toBeDisabled();
    expect(button(recorded)).toBeDisabled();

    view.server.historyFails = false;
    await view.user.click(button('Check again'));
    await waitFor(() => expect(button(notRecorded)).toBeEnabled());
  });

  it('can be sent again once the user says it was not recorded', async () => {
    const view = await fail();
    await waitFor(() => expect(button(notRecorded)).toBeEnabled());

    await view.user.click(button(notRecorded));

    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    view.expectPreserved();
    expect(view.bodies).toHaveLength(1);
    await view.submit();
    expect(await screen.findByText(/Quantity: 10 → 5/)).toBeInTheDocument();
    expect(view.bodies).toHaveLength(2);
    expect(view.bodies[1]).toEqual(view.bodies[0]);
  });

  it('clears the form once the user says it was recorded', async () => {
    const view = await fail();
    await waitFor(() => expect(button(recorded)).toBeEnabled());

    await view.user.click(button(recorded));

    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    expect(view.field('Quantity')).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('');
    expect(view.bodies).toHaveLength(1);
  });
});

describe('stock out translations', () => {
  it.each([
    ['hy', 'Ապրանքի ելք', 'Գրանցել ելքը', 'Ընտրեք ապրանք։'],
    ['ru', 'Расход', 'Оформить расход', 'Выберите товар.'],
  ])('is shown in %s', async (language, title, submit, error) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    const view = open();
    await screen.findByRole('heading', { level: 1, name: title });

    await view.user.click(screen.getByRole('button', { name: submit }));

    expect(await screen.findByText(error)).toBeInTheDocument();
  });
});
