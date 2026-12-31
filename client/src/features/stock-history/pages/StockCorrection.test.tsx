import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_STORAGE_KEY } from '../../../lib/i18n';
import { createFakeServer, deferred, makeUser } from '../../../test/fakeAuthServer';
import { makeProduct } from '../../../test/fakeProducts';
import { renderAt } from '../../../test/renderApp';
import type { Role } from '../../auth/types';
import type { Product } from '../../products/types';
import type { MovementType, StockMovementDetails } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const MOUSE = makeProduct('Mouse', { quantity: 20 });

const movement = (
  id: string,
  overrides: Partial<StockMovementDetails> = {},
): StockMovementDetails => ({
  id,
  product: {
    id: MOUSE.id,
    name: 'Mouse',
    nameHy: null,
    nameRu: null,
    sku: MOUSE.sku,
  },
  user: { id: 'boris', firstName: 'Boris', lastName: 'Stone' },
  type: 'IN',
  quantity: 5,
  previousStock: 10,
  newStock: 15,
  reason: 'PURCHASE',
  supplier: null,
  reference: null,
  notes: null,
  correctsMovementId: null,
  correctedByMovementId: null,
  createdAt: '2026-12-02T08:05:00.000Z',
  ...overrides,
});

const reply = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify({ success: true, data }), { status });
const refuse = (
  status: number,
  code: string,
  details?: { field: string; message: string }[],
): Response =>
  new Response(
    JSON.stringify({ success: false, error: { code, message: code, details } }),
    { status },
  );

/**
 * What the next correction request does instead of succeeding. `lost` never reaches the
 * server; `unanswered` is recorded, but its answer does not arrive.
 */
type Outcome = 'lost' | 'unanswered' | (() => Response);

interface Options {
  role?: Role;
  original?: Partial<StockMovementDetails>;
  product?: Partial<Product> | null;
  /** The text of the details button, in a language other than English. */
  language?: string;
}

async function open({ role = 'ADMIN', original, product = {}, language }: Options = {}) {
  const auth = createFakeServer([makeUser('anna', { role }), makeUser('vera')]);
  const first = movement('original', original);
  const server = {
    movements: new Map([[first.id, first]]),
    product: product && { ...MOUSE, ...product },
    outcomes: [] as Outcome[],
    detailsFail: false,
    /** Delays the answer to the next correction. */
    hold: null as Promise<void> | null,
  };
  const posts: { path: string; body: unknown }[] = [];
  let listReads = 0;

  /** Records a correction, as the server would. */
  const record = (id: string, reason = 'OTHER'): StockMovementDetails => {
    const corrected = server.movements.get(id)!;
    const type: MovementType = corrected.type === 'IN' ? 'OUT' : 'IN';
    const previousStock = server.product!.quantity;
    const newStock =
      previousStock + (type === 'IN' ? corrected.quantity : -corrected.quantity);
    const correction = movement(`correction-of-${id}`, {
      type,
      quantity: corrected.quantity,
      previousStock,
      newStock,
      reason: reason as StockMovementDetails['reason'],
      correctsMovementId: id,
      createdAt: '2026-12-03T09:00:00.000Z',
    });
    server.movements.set(correction.id, correction);
    server.movements.set(id, { ...corrected, correctedByMovementId: correction.id });
    server.product = { ...server.product!, quantity: newStock };
    return correction;
  };

  vi.stubGlobal('fetch', async (url: string, init: RequestInit): Promise<Response> => {
    const path = new URL(url).pathname.replace('/api/v1', '');
    const authenticated = await auth.fetch(url, init);
    if (path.startsWith('/auth/') || !authenticated.ok) {
      return authenticated;
    }

    const correcting = /^\/stock\/history\/([^/]+)\/correction$/.exec(path);
    if (correcting) {
      const body = JSON.parse(String(init.body)) as { reason: string };
      posts.push({ path, body });
      await server.hold;
      const outcome = server.outcomes.shift();
      if (typeof outcome === 'function') return outcome();
      if (outcome === 'lost') throw new TypeError('Failed to fetch');
      if (server.movements.get(correcting[1]!)!.correctedByMovementId) {
        return refuse(409, 'INVALID_OPERATION');
      }
      const created = record(correcting[1]!, body.reason);
      if (outcome === 'unanswered') throw new TypeError('Failed to fetch');
      return reply({ movement: created }, 201);
    }
    if (path === '/stock/history') {
      listReads += 1;
      return reply({
        items: [server.movements.get('original') ?? first],
        pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
      });
    }
    if (path.startsWith('/stock/history/')) {
      if (server.detailsFail) return refuse(500, 'INTERNAL_SERVER_ERROR');
      const found = server.movements.get(path.split('/')[3]!);
      return found ? reply(found) : refuse(404, 'RESOURCE_NOT_FOUND');
    }
    if (path === `/products/${MOUSE.id}`) {
      return server.product ? reply(server.product) : refuse(404, 'RESOURCE_NOT_FOUND');
    }
    return authenticated;
  });
  auth.signIn('anna');

  const view = renderAt('/stock/history');
  const user = userEvent.setup();
  await user.click(
    language
      ? await screen.findByText(language)
      : await screen.findByRole('button', { name: /^Details of/ }),
  );
  const details = screen.getByRole('dialog');
  await within(details).findByText(MOUSE.sku);

  return {
    ...view,
    auth,
    server,
    posts,
    record,
    user,
    details,
    listReads: () => listReads,
  };
}

type View = Awaited<ReturnType<typeof open>>;

const action = (view: View): HTMLElement | null =>
  within(view.details).queryByRole('button', { name: 'Correct movement' });

/** Opens the form once the product has been read. */
async function openForm(view: View): Promise<HTMLElement> {
  const button = await within(view.details).findByRole('button', {
    name: 'Correct movement',
  });
  await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  await view.user.click(button);
  const form = screen.getByRole('dialog', { name: 'Correct movement' });
  await within(form).findByText('Current stock');
  return form;
}

const submitButton = (form: HTMLElement): HTMLElement =>
  within(form).getByRole('button', { name: 'Record correction' });

async function submit(view: View, form: HTMLElement, reason = 'OTHER'): Promise<void> {
  await view.user.selectOptions(within(form).getByLabelText('Reason'), reason);
  await view.user.click(submitButton(form));
}

const formClosed = (): Promise<void> =>
  waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Correct movement' }),
    ).not.toBeInTheDocument(),
  );

const fact = (dialog: HTMLElement, term: string): string | null | undefined =>
  within(dialog).queryByText(term)?.nextElementSibling?.textContent;

describe('who and what can be corrected', () => {
  it.each(['MANAGER', 'EMPLOYEE'] as const)('offers %s no correction', async (role) => {
    const view = await open({ role });

    expect(action(view)).not.toBeInTheDocument();
  });

  it('offers none for a movement that already has one', async () => {
    const view = await open({ original: { correctedByMovementId: 'other' } });

    expect(action(view)).not.toBeInTheDocument();
  });

  it('offers one for a correction that has none', async () => {
    const view = await open({ original: { correctsMovementId: 'earlier' } });

    expect(
      await within(view.details).findByRole('button', { name: 'Correct movement' }),
    ).toBeEnabled();
  });

  it('asks for an inactive product to be reactivated', async () => {
    const view = await open({ product: { status: 'INACTIVE' } });

    await within(view.details).findByText(/Reactivate it/);
    expect(action(view)).toBeDisabled();
    expect(action(view)).toHaveAccessibleDescription(/inactive/);
  });

  it('says that a deleted product cannot be corrected', async () => {
    const view = await open({ product: null });

    await within(view.details).findByText(/has been deleted/);
    expect(action(view)).not.toBeInTheDocument();
  });
});

describe('correction form', () => {
  it.each([
    ['IN', ['', 'DAMAGED', 'EXPIRED', 'LOST', 'INTERNAL_USE', 'OTHER'], '15'],
    ['OUT', ['', 'PURCHASE', 'CUSTOMER_RETURN', 'MANUAL_ADDITION', 'OTHER'], '25'],
  ] as const)('reverses a stock %s', async (type, reasons, resulting) => {
    const view = await open({ original: { type } });
    const form = await openForm(view);
    const select = within(form).getByLabelText<HTMLSelectElement>('Reason');

    expect([...select.options].map((option) => option.value)).toEqual(reasons);
    expect(select).toHaveValue('');
    expect(fact(form, 'Current stock')).toBe('20');
    expect(fact(form, 'Stock after correction')).toBe(resulting);
  });

  it('sends nothing without a reason, or with notes that are too long', async () => {
    const view = await open();
    const form = await openForm(view);
    fireEvent.change(within(form).getByLabelText('Notes'), {
      target: { value: 'x'.repeat(2001) },
    });
    await view.user.click(submitButton(form));

    expect(await within(form).findByText('Choose a reason.')).toBeInTheDocument();
    expect(within(form).getByText('Use at most 2000 characters.')).toBeInTheDocument();
    expect(view.posts).toEqual([]);
  });

  it('warns about too little stock, and leaves the decision to the server', async () => {
    const view = await open({ product: { quantity: 3 } });
    view.server.outcomes.push(() => refuse(409, 'INSUFFICIENT_STOCK'));
    const form = await openForm(view);

    expect(within(form).getByText(/may not be enough stock/)).toBeInTheDocument();
    expect(fact(form, 'Stock after correction')).toBeUndefined();
    await submit(view, form);

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'There is not enough stock',
    );
    expect(view.posts).toHaveLength(1);
  });

  it('records the correction and shows it', async () => {
    const view = await open();
    const form = await openForm(view);
    const listReads = view.listReads();
    await view.user.type(within(form).getByLabelText('Notes'), '  Counted twice  ');
    await submit(view, form, 'DAMAGED');

    await formClosed();
    expect(view.posts).toEqual([
      {
        path: '/stock/history/original/correction',
        body: { reason: 'DAMAGED', notes: 'Counted twice' },
      },
    ]);
    expect(screen.getByText(/Correction recorded/)).toHaveTextContent('20 → 15');
    await within(view.details).findByText('Stock out (correction) −5');
    expect(view.details).toContainElement(document.activeElement as HTMLElement);
    expect(view.listReads()).toBeGreaterThan(listReads);

    await view.user.click(
      within(view.details).getByRole('button', { name: 'View the corrected movement' }),
    );
    await within(view.details).findByRole('button', { name: 'View the correction' });
    expect(action(view)).not.toBeInTheDocument();
  });

  it('leaves out empty notes', async () => {
    const view = await open();
    await submit(view, await openForm(view));

    await formClosed();
    expect(view.posts[0]!.body).toEqual({ reason: 'OTHER' });
  });

  it('returns the focus to its button when cancelled', async () => {
    const view = await open();
    const form = await openForm(view);
    await view.user.click(within(form).getByRole('button', { name: 'Cancel' }));

    expect(action(view)).toHaveFocus();
    expect(view.posts).toEqual([]);
  });

  it('sends once, and stays open until there is an answer', async () => {
    const view = await open();
    const form = await openForm(view);
    const gate = deferred();
    view.server.hold = gate.promise;
    await submit(view, form);
    await waitFor(() => expect(view.posts).toHaveLength(1));

    await view.user.click(submitButton(form));
    fireEvent.submit(form.querySelector('form')!);
    await view.user.keyboard('{Escape}');

    expect(form).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(within(form).getByLabelText('Reason')).toBeDisabled();
    gate.resolve();
    await formClosed();
    expect(view.posts).toHaveLength(1);
  });
});

describe('refused corrections', () => {
  it('shows the correction that someone else made', async () => {
    const view = await open();
    const form = await openForm(view);
    view.record('original');
    await submit(view, form);

    await formClosed();
    expect(screen.getByText('This movement already has a correction.')).toBeVisible();
    expect(screen.queryByText(RECORDED)).not.toBeInTheDocument();
    await within(view.details).findByText('Stock out (correction) −5');
  });

  it('says that the product has become inactive, and stops further attempts', async () => {
    const view = await open();
    const form = await openForm(view);
    view.server.product = { ...view.server.product!, status: 'INACTIVE' };
    view.server.outcomes.push(() => refuse(409, 'INVALID_OPERATION'));
    await submit(view, form);

    await waitFor(() => expect(submitButton(form)).toBeDisabled());
    expect(within(form).getByRole('alert')).toHaveTextContent(
      'The correction was not recorded. This product is inactive.',
    );
    expect(within(form).getAllByText(/This product is inactive/)).toHaveLength(1);
  });

  it('says that the product has been deleted', async () => {
    const view = await open();
    const form = await openForm(view);
    view.server.product = null;
    view.server.outcomes.push(() => refuse(404, 'RESOURCE_NOT_FOUND'));
    await submit(view, form);

    await waitFor(() => expect(submitButton(form)).toBeDisabled());
    expect(within(form).getByRole('alert')).toHaveTextContent(
      'The correction was not recorded. This product has been deleted',
    );
    expect(within(form).getAllByText(/This product has been deleted/)).toHaveLength(1);
  });

  it('says that the resulting stock would be too large', async () => {
    const view = await open({
      original: { type: 'OUT' },
      product: { quantity: 2_147_483_647 },
    });
    view.server.outcomes.push(() => refuse(409, 'INVALID_OPERATION'));
    const form = await openForm(view);
    await submit(view, form);

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'would exceed the largest',
    );
  });

  it('leaves a movement that no longer exists', async () => {
    const view = await open();
    const form = await openForm(view);
    view.server.movements.delete('original');
    view.server.outcomes.push(() => refuse(404, 'RESOURCE_NOT_FOUND'));
    await submit(view, form);

    await formClosed();
    expect(screen.getAllByText('This movement was not found.')).not.toHaveLength(0);
  });

  it('marks the field that the server rejects', async () => {
    const view = await open();
    view.server.outcomes.push(() =>
      refuse(400, 'VALIDATION_ERROR', [{ field: 'reason', message: 'No.' }]),
    );
    const form = await openForm(view);
    await submit(view, form);

    expect(await within(form).findByText('Enter a valid value.')).toBeInTheDocument();
    expect(within(form).getByRole('alert')).toHaveTextContent('Check the marked fields');
  });

  it('closes, and withdraws the action, when the role has been taken away', async () => {
    const view = await open();
    const form = await openForm(view);
    view.auth.update('anna', { role: 'MANAGER' });
    view.server.outcomes.push(() => refuse(403, 'FORBIDDEN'));
    await submit(view, form);

    await formClosed();
    expect(
      await screen.findByText('You do not have permission to do this.'),
    ).toBeInTheDocument();
    expect(action(view)).not.toBeInTheDocument();
    expect(view.details).toContainElement(document.activeElement as HTMLElement);
  });

  it('sends nothing if another user has signed in meanwhile', async () => {
    const view = await open();
    const form = await openForm(view);
    const release = view.auth.holdNext('/auth/me');
    await submit(view, form);
    await view.session.login({ email: 'vera@example.com', password: 'secret' });
    release();

    await formClosed();
    expect(view.posts).toEqual([]);
  });
});

const RECORDED = 'The correction is recorded for this movement.';

/** A neutral message, and none that reads as a failure. */
function expectRecorded(): void {
  expect(screen.getByText(RECORDED).closest('.toast')).toHaveClass('toast--success');
  expect(
    screen.queryByText('This movement already has a correction.'),
  ).not.toBeInTheDocument();
}

describe('unknown outcome', () => {
  it('shows the correction if it was recorded after all', async () => {
    const view = await open();
    view.server.outcomes.push('unanswered');
    await submit(view, await openForm(view));

    await formClosed();
    await within(view.details).findByText('Stock out (correction) −5');
    expect(view.posts).toHaveLength(1);
    expectRecorded();
  });

  it('says the same when a late first request refuses the second', async () => {
    const view = await open();
    view.server.outcomes.push('lost');
    const form = await openForm(view);
    await submit(view, form);
    await within(form).findByText(/no correction is recorded/);
    view.record('original');
    await view.user.click(submitButton(form));

    await formClosed();
    expectRecorded();
  });

  it('says the same when the form was closed before the second attempt', async () => {
    const view = await open();
    view.server.outcomes.push('lost');
    const first = await openForm(view);
    await submit(view, first);
    await within(first).findByText(/no correction is recorded/);
    await view.user.click(within(first).getByRole('button', { name: 'Cancel' }));
    const second = await openForm(view);
    view.record('original');
    await submit(view, second);

    await formClosed();
    expectRecorded();
  });

  it.each([
    ['the connection fails', 'lost'],
    ['the server fails', () => refuse(500, 'INTERNAL_SERVER_ERROR')],
  ] as const)(
    'allows another attempt when %s and nothing is there',
    async (_n, fault) => {
      const view = await open();
      view.server.outcomes.push(fault);
      const form = await openForm(view);
      await submit(view, form);

      expect(await within(form).findByText(/no correction is recorded/)).toBeVisible();
      // Never sent again by itself.
      expect(view.posts).toHaveLength(1);
      await view.user.click(submitButton(form));

      await formClosed();
      expect(view.posts).toHaveLength(2);
    },
  );

  it('blocks another attempt until the movement can be read', async () => {
    const view = await open();
    view.server.outcomes.push('unanswered');
    const form = await openForm(view);
    view.server.detailsFail = true;
    await submit(view, form);

    expect(await within(form).findByText(/not known whether/)).toBeVisible();
    expect(submitButton(form)).toBeDisabled();
    expect(within(form).getByLabelText('Reason')).toBeDisabled();
    fireEvent.submit(form.querySelector('form')!);

    view.server.detailsFail = false;
    await view.user.click(within(form).getByRole('button', { name: 'Check again' }));

    await formClosed();
    expect(view.posts).toHaveLength(1);
    expectRecorded();
  });

  it('does not offer a second correction from stale details', async () => {
    const view = await open();
    view.server.outcomes.push('unanswered');
    const form = await openForm(view);
    view.server.detailsFail = true;
    await submit(view, form);
    await within(form).findByText(/not known whether/);
    await view.user.click(within(form).getByRole('button', { name: 'Cancel' }));

    expect(action(view)).not.toBeInTheDocument();
  });
});

describe('correction translations', () => {
  it.each([
    ['hy', 'Մանրամասներ', 'Ուղղել շարժը', 'Շարժի ուղղում', 'Գրանցել ուղղումը'],
    [
      'ru',
      'Подробнее',
      'Исправить движение',
      'Корректировка движения',
      'Записать корректировку',
    ],
  ])('shows the form in %s', async (language, detailsText, name, title, send) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    const view = await open({ language: detailsText });
    const button = await screen.findByRole('button', { name });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    await view.user.click(button);

    const form = screen.getByRole('dialog', { name: title });
    await view.user.click(within(form).getByRole('button', { name: send }));
    expect(await within(form).findAllByText(/\.|։/)).not.toHaveLength(0);
    expect(within(form).queryByText(/stockHistory\./)).not.toBeInTheDocument();
  });
});
