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
    await user.type(screen.getByLabelText('Name (En)'), 'a'.repeat(151));
    await user.click(button('Create'));
    expect(await screen.findByText('Use at most 150 characters.')).toBeInTheDocument();
    expect(server.writes()).toEqual([]);
  });

  it('creates a category with trimmed values', async () => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    expect(screen.getByLabelText('Name (En)')).toHaveFocus();

    await user.type(screen.getByLabelText('Name (En)'), '  Garden  ');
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

    await user.clear(screen.getByLabelText('Description (En)'));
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
    [[413, 'VALIDATION_ERROR'], 'The descriptions are too long.'],
    [
      [400, 'VALIDATION_ERROR', [{ field: 'name', message: 'server text' }]],
      'Enter a valid value.',
    ],
    [[500, 'INTERNAL_SERVER_ERROR'], 'Something went wrong. Try again.'],
  ] as const)('explains %s and keeps the input', async (failure, message) => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    await user.type(screen.getByLabelText('Name (En)'), 'Garden');
    server.failNext('POST', [failure[0], failure[1], failure[2] && [...failure[2]]]);

    await user.click(button('Create'));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Name (En)')).toHaveValue('Garden');
  });

  it('closes when the category no longer exists', async () => {
    const { user, server } = open();
    await user.click(await findButton('Edit Tools'));
    await user.type(screen.getByLabelText('Name (En)'), ' 2');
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

describe('languages', () => {
  // A chosen language is stored, and would otherwise carry into the next test.
  afterEach(() => window.localStorage.clear());

  const HAMMER = makeCategory('Hammers', {
    nameHy: 'Մուրճեր',
    nameRu: 'Молотки',
    description: 'For nails',
    descriptionHy: 'Մեխերի համար',
    descriptionRu: 'Для гвоздей',
  });
  // Has an Armenian name only, and a Russian description only.
  const SAWS = makeCategory('Saws', {
    nameHy: 'Սղոցներ',
    description: 'For wood',
    descriptionRu: 'Для дерева',
  });
  const LABELS = [
    'Name (En)',
    'Description (En)',
    'Name (Hy)',
    'Description (Hy)',
    'Name (Ru)',
    'Description (Ru)',
  ];

  const field = (label: string): HTMLElement => screen.getByLabelText(label);
  const chooseLanguage = async (
    user: ReturnType<typeof open>['user'],
    language: string,
  ): Promise<void> => {
    await user.selectOptions(
      document.querySelector<HTMLSelectElement>('.language-switcher')!,
      language,
    );
  };
  const row = (name: string): HTMLElement =>
    screen.getByRole('row', { name: new RegExp(name) });

  it('switches names and descriptions without another request', async () => {
    const { user, server } = open({ categories: [HAMMER, SAWS] });
    await table();
    expect(row('Hammers')).toHaveTextContent('For nails');

    await chooseLanguage(user, 'hy');
    expect(row('Մուրճեր')).toHaveTextContent('Մեխերի համար');
    // The name is translated and the description is not.
    expect(row('Սղոցներ')).toHaveTextContent('For wood');

    await chooseLanguage(user, 'ru');
    expect(row('Молотки')).toHaveTextContent('Для гвоздей');
    // And the other way round.
    expect(row('Saws')).toHaveTextContent('Для дерева');

    await chooseLanguage(user, 'en');
    expect(row('Hammers')).toHaveTextContent('For nails');
    expect(server.calls).toHaveLength(1);
  });

  it('names actions and confirmations in the selected language', async () => {
    const { user } = open({ categories: [HAMMER] });
    await table();
    await chooseLanguage(user, 'ru');

    for (const action of ['Изменить', 'Деактивировать', 'Удалить']) {
      expect(
        screen.getByRole('button', { name: new RegExp(`${action}.*Молотки`) }),
      ).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: /Деактивировать.*Молотки/ }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Молотки');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /Удалить.*Молотки/ }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Молотки');
  });

  it('creates a category with translations, trimmed', async () => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    for (const label of LABELS) {
      expect(field(label)).toHaveValue('');
    }
    expect(field('Name (Hy)')).toHaveAttribute('lang', 'hy');

    await user.type(field('Name (En)'), 'Garden');
    await user.type(field('Name (Hy)'), '  Այգի ');
    await user.type(field('Description (Ru)'), ' Для сада ');
    await user.type(field('Name (Ru)'), '   ');
    await user.click(button('Create'));

    expect(await screen.findByText('Category created.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({
      name: 'Garden',
      nameHy: 'Այգի',
      descriptionRu: 'Для сада',
    });
  });

  it('edits every language, sending only what changed', async () => {
    const { user, server } = open({ categories: [HAMMER] });
    await user.click(await findButton('Edit Hammers'));
    expect(LABELS.map((label) => (field(label) as HTMLInputElement).value)).toEqual([
      'Hammers',
      'For nails',
      'Մուրճեր',
      'Մեխերի համար',
      'Молотки',
      'Для гвоздей',
    ]);

    await user.clear(field('Name (Hy)'));
    await user.clear(field('Description (Ru)'));
    await user.type(field('Name (Ru)'), ' и кувалды');
    await user.click(button('Save'));

    expect(await screen.findByText('Category updated.')).toBeInTheDocument();
    expect(server.writes()[0]?.body).toEqual({
      nameHy: '',
      nameRu: 'Молотки и кувалды',
      descriptionRu: '',
    });
  });

  it.each(['Name (Hy)', 'Name (Ru)'])(
    'limits %s and rejects an invisible one',
    async (label) => {
      const { user, server } = open();
      await user.click(await findButton('New category'));
      await user.type(field('Name (En)'), 'Garden');

      await user.type(field(label), 'a'.repeat(151));
      await user.click(button('Create'));
      await waitFor(() =>
        expect(field(label)).toHaveAccessibleDescription('Use at most 150 characters.'),
      );

      await user.clear(field(label));
      await user.type(field(label), '\u200b');
      await user.click(button('Create'));
      await waitFor(() =>
        expect(field(label)).toHaveAccessibleDescription('Enter a valid value.'),
      );
      expect(server.writes()).toEqual([]);
    },
  );

  it.each([
    ['name', 'Name (En)'],
    ['nameHy', 'Name (Hy)'],
    ['nameRu', 'Name (Ru)'],
  ])('shows a duplicate %s at its field', async (name, label) => {
    const { user, server } = open({ categories: [HAMMER] });
    await user.click(await findButton('Edit Hammers'));
    await user.type(field(label), ' 2');
    server.failNext('PATCH', [
      409,
      'DUPLICATE_RESOURCE',
      [{ field: name, message: 'server text' }],
    ]);

    await user.click(button('Save'));

    await waitFor(() => expect(field(label)).toHaveFocus());
    expect(field(label)).toHaveAccessibleDescription(
      'A category with this name already exists.',
    );
    for (const other of LABELS.filter((item) => item !== label)) {
      expect(field(other)).toHaveAttribute('lang');
      expect(field(other)).not.toHaveAttribute('aria-invalid');
    }
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it.each([
    ['nameHy', 'Name (Hy)'],
    ['nameRu', 'Name (Ru)'],
  ])('explains a conflict of %s through the English fallback', async (name, label) => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    await user.type(field('Name (En)'), 'Garden');
    server.failNext('POST', [
      409,
      'DUPLICATE_RESOURCE',
      [{ field: name, message: 'server text' }],
    ]);

    await user.click(button('Create'));

    await waitFor(() => expect(field(label)).toHaveFocus());
    expect(field(label)).toHaveAccessibleDescription(
      /already shows the English name in this language/,
    );

    // Changing the English name instead clears it on the next attempt.
    await user.type(field('Name (En)'), ' tools');
    await user.click(button('Create'));
    expect(await screen.findByText('Category created.')).toBeInTheDocument();
  });

  it('shows a rejected translation at its field', async () => {
    const { user, server } = open();
    await user.click(await findButton('New category'));
    await user.type(field('Name (En)'), 'Garden');
    server.failNext('POST', [
      400,
      'VALIDATION_ERROR',
      [{ field: 'descriptionHy', message: 'server text' }],
    ]);

    await user.click(button('Create'));

    await waitFor(() =>
      expect(field('Description (Hy)')).toHaveAccessibleDescription(
        'Enter a valid value.',
      ),
    );
  });
});

describe('required fields', () => {
  it('marks only them', async () => {
    const { user } = open();
    await user.click(await findButton('New category'));

    const dialog = screen.getByRole('dialog');
    const marked = [...dialog.querySelectorAll('.field__label--required')];
    expect(marked.map((label) => label.textContent)).toEqual(['Name (En)']);
    expect(dialog.querySelectorAll('[aria-required="true"]')).toHaveLength(1);
  });
});

describe('description tooltip', () => {
  afterEach(() => window.localStorage.clear());

  const LONG = makeCategory('Long', {
    description: 'English text. '.repeat(200).trim(),
    descriptionHy: 'Հայերեն տեքստ։ '.repeat(200).trim(),
    descriptionRu: 'Русский текст. '.repeat(200).trim(),
  });

  /** jsdom lays nothing out, so the sizes that tell cut-off text are stated. */
  function cutOff(truncated: boolean): void {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(
      truncated ? 100 : 60,
    );
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(60);
  }

  const tooltip = (): Element | null => document.querySelector('.tooltip');
  const cell = (): HTMLElement => document.querySelector<HTMLElement>('.description')!;

  it.each([
    ['en', LONG.description],
    ['hy', LONG.descriptionHy],
    ['ru', LONG.descriptionRu],
  ])('shows the whole %s description while hovered', async (language, text) => {
    window.localStorage.setItem('ims.language', language);
    const { user } = open({ categories: [LONG] });
    await table();
    cutOff(true);
    expect(tooltip()).toBeNull();

    await user.hover(cell());
    expect(tooltip()?.textContent).toBe(text);

    await user.unhover(cell());
    await waitFor(() => expect(tooltip()).toBeNull());
  });

  it('stays while the pointer is on it, and closes with Escape', async () => {
    const { user } = open({ categories: [LONG] });
    await table();
    cutOff(true);

    await user.hover(cell());
    await user.hover(tooltip()!);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(tooltip()).not.toBeNull();

    await user.keyboard('{Escape}');
    expect(tooltip()).toBeNull();
  });

  it('does not appear for text that fits, or on other cells', async () => {
    const { user } = open({ categories: [LONG] });
    await table();
    cutOff(false);
    await user.hover(cell());
    expect(tooltip()).toBeNull();

    cutOff(true);
    await user.hover(screen.getByRole('cell', { name: 'Long' }));
    expect(tooltip()).toBeNull();
  });
});
