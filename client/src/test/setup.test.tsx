import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

describe('test tooling', () => {
  it('renders with React Testing Library and handles user events', async () => {
    const onClick = vi.fn();
    render(
      <button type="button" onClick={onClick}>
        Press
      </button>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Press' }));

    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('provides IndexedDB through fake-indexeddb', () => {
    expect(indexedDB.open('tooling-check')).toBeInstanceOf(IDBRequest);
  });

  it('uses the test API URL', () => {
    expect(import.meta.env.VITE_API_URL).toBe('http://localhost:5000/api/v1');
  });
});
