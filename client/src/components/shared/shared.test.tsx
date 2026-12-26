import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../../test/renderWithI18n';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
import { Pagination } from './Pagination';
import { EmptyState, ErrorState, LoadingState } from './states';
import { TOAST_DURATION_MS, ToastProvider } from './toast/ToastProvider';
import { useToast } from './toast/toastContext';

afterEach(() => {
  vi.useRealTimers();
});

describe('states', () => {
  it('announces loading', () => {
    renderWithI18n(<LoadingState />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('shows an empty message and its action', () => {
    renderWithI18n(<EmptyState action={<button type="button">Add</button>} />);

    expect(screen.getByText('Nothing to show.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('announces an error and offers a retry', async () => {
    const onRetry = vi.fn();
    renderWithI18n(<ErrorState message="No connection." onRetry={onRetry} />);

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('alert')).toHaveTextContent('No connection.');
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('Pagination', () => {
  const previous = () => screen.getByRole('button', { name: 'Previous' });
  const next = () => screen.getByRole('button', { name: 'Next' });

  it('moves between pages and counts the items', async () => {
    const onPageChange = vi.fn();
    renderWithI18n(
      <Pagination page={2} totalPages={3} totalItems={45} onPageChange={onPageChange} />,
    );

    await userEvent.click(previous());
    await userEvent.click(next());

    expect(onPageChange.mock.calls).toEqual([[1], [3]]);
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveTextContent(
      'Page 2 of 345 items',
    );
  });

  it.each([
    [1, true, false],
    [3, false, true],
  ])('disables the ends on page %i', (page, noPrevious, noNext) => {
    renderWithI18n(<Pagination page={page} totalPages={3} onPageChange={vi.fn()} />);

    expect((previous() as HTMLButtonElement).disabled).toBe(noPrevious);
    expect((next() as HTMLButtonElement).disabled).toBe(noNext);
  });

  it('is hidden for a single page', () => {
    renderWithI18n(<Pagination page={1} totalPages={1} onPageChange={vi.fn()} />);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('leads back from a page that no longer exists', async () => {
    const onPageChange = vi.fn();
    renderWithI18n(<Pagination page={4} totalPages={0} onPageChange={onPageChange} />);

    await userEvent.click(previous());

    expect(onPageChange).toHaveBeenCalledWith(1);
  });
});

describe('ConfirmDialog', () => {
  const renderDialog = (props: Partial<ConfirmDialogProps> = {}) => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderWithI18n(
      <ConfirmDialog
        title="Delete category"
        message="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      />,
    );
    return { onConfirm, onCancel };
  };

  it('describes the action and focuses Cancel first', async () => {
    const { onConfirm, onCancel } = renderDialog();

    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      'This cannot be undone.',
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirms', async () => {
    const { onConfirm } = renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('cannot be confirmed again or cancelled while pending', async () => {
    const { onConfirm, onCancel } = renderDialog({ pending: true });

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.keyboard('{Escape}');

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

function Notify(): ReactElement {
  const toast = useToast();

  return (
    <>
      <button type="button" onClick={() => toast.success('Saved.')}>
        succeed
      </button>
      <button type="button" onClick={() => toast.error('Not saved.')}>
        fail
      </button>
    </>
  );
}

describe('toasts', () => {
  const renderToasts = () => {
    vi.useFakeTimers();
    renderWithI18n(
      <ToastProvider>
        <Notify />
      </ToastProvider>,
    );
  };
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const wait = () => act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));

  it('removes a success message after a while, but keeps an error', () => {
    renderToasts();
    click('succeed');
    click('fail');
    expect(screen.getByText('Saved.').closest('[aria-live]')).toHaveAttribute(
      'aria-live',
      'polite',
    );
    expect(screen.getByText('Not saved.').closest('[aria-live]')).toHaveAttribute(
      'aria-live',
      'assertive',
    );

    wait();

    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
    expect(screen.getByText('Not saved.')).toBeInTheDocument();
    click('Dismiss');
    expect(screen.queryByText('Not saved.')).not.toBeInTheDocument();
  });

  it('keeps a message while the pointer is on it', () => {
    renderToasts();
    click('succeed');
    const message = screen.getByText('Saved.');

    fireEvent.mouseEnter(message);
    wait();
    expect(message).toBeInTheDocument();

    fireEvent.mouseLeave(message);
    wait();
    expect(message).not.toBeInTheDocument();
  });
});
