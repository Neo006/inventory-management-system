import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState, type ReactElement, type Ref } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../../test/renderWithI18n';
import { Modal } from '../ui/Modal';
import {
  SEARCH_DEBOUNCE_MS,
  SearchableSelect,
  type SearchableSelectProps,
  type SelectOption,
} from './SearchableSelect';

const options: SelectOption[] = [
  { value: '1', label: 'Bolt' },
  { value: '2', label: 'Nut' },
];

type ExampleProps = Partial<SearchableSelectProps> & {
  initial?: SelectOption;
  inputRef?: Ref<HTMLInputElement>;
};

function Example({ initial, inputRef, onChange, ...props }: ExampleProps): ReactElement {
  const [value, setValue] = useState<SelectOption | null>(initial ?? null);

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <SearchableSelect
        label="Product"
        options={options}
        onSearch={() => undefined}
        {...props}
        ref={inputRef}
        value={value}
        onChange={(option) => {
          setValue(option);
          onChange?.(option);
        }}
      />
    </form>
  );
}

const combobox = () => screen.getByRole('combobox', { name: 'Product' });

afterEach(() => {
  vi.useRealTimers();
});

describe('SearchableSelect', () => {
  it('searches after a pause in typing and hides older results meanwhile', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    renderWithI18n(<Example onSearch={onSearch} />);

    fireEvent.click(combobox());
    expect(onSearch.mock.calls).toEqual([['']]);
    expect(screen.getAllByRole('option')).toHaveLength(2);

    fireEvent.change(combobox(), { target: { value: 'b' } });
    fireEvent.change(combobox(), { target: { value: 'bo ' } });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    fireEvent.keyDown(combobox(), { key: 'ArrowDown' });
    expect(combobox()).not.toHaveAttribute('aria-activedescendant');

    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));

    expect(onSearch.mock.calls).toEqual([[''], ['bo']]);
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('selects with the keyboard', async () => {
    const onChange = vi.fn();
    renderWithI18n(<Example onChange={onChange} />);
    const user = userEvent.setup();

    await user.tab();
    await user.keyboard('{ArrowDown}{ArrowUp}');
    expect(combobox()).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: 'Nut' }).id,
    );
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith(options[1]);
    expect(combobox()).toHaveValue('Nut');
    expect(combobox()).toHaveAttribute('aria-expanded', 'false');
  });

  it('selects with the pointer and clears', async () => {
    const onChange = vi.fn();
    renderWithI18n(<Example onChange={onChange} />);

    await userEvent.click(combobox());
    await userEvent.click(screen.getByRole('option', { name: 'Bolt' }));
    expect(combobox()).toHaveValue('Bolt');

    await userEvent.click(screen.getByRole('button', { name: 'Clear Product' }));
    expect(combobox()).toHaveValue('');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('keeps the selection when a search is abandoned', async () => {
    renderWithI18n(<Example initial={options[0]!} />);

    await userEvent.type(combobox(), 'xyz');
    await userEvent.tab();

    expect(combobox()).toHaveValue('Bolt');
  });

  it.each<[Partial<SearchableSelectProps>, string]>([
    [{ loading: true }, 'Loading…'],
    [{ failed: true }, 'The options could not be loaded.'],
    [{ options: [] }, 'No matches.'],
    [{ hasMore: true }, 'Only the first matches are shown. Type to narrow the search.'],
    [{}, '2 matches'],
  ])('says what the list holds for %o', async (props, text) => {
    renderWithI18n(<Example {...props} />);

    await userEvent.click(combobox());

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('closes its list before a surrounding dialog', async () => {
    const onClose = vi.fn();
    renderWithI18n(
      <Modal title="Stock" onClose={onClose}>
        <Example />
      </Modal>,
    );
    const user = userEvent.setup();

    await user.click(combobox());
    await user.keyboard('{Escape}');
    expect(combobox()).toHaveAttribute('aria-expanded', 'false');
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it('gives its input to a ref, so that a form can focus it', () => {
  const ref = createRef<HTMLInputElement>();
  renderWithI18n(<Example inputRef={ref} />);

  expect(ref.current).toBe(combobox());
});
