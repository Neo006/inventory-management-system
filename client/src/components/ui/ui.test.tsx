import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../../test/renderWithI18n';
import { Button } from './Button';
import { Input } from './controls';
import { Field } from './Field';
import { Modal } from './Modal';
import { Table } from './Table';

describe('Button', () => {
  it('does not submit a form unless asked to', async () => {
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <Button>Plain</Button>
      </form>,
    );

    await userEvent.click(screen.getByRole('button'));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('ignores clicks and submits while loading, and keeps the focus', async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading onClick={onClick}>
          Save
        </Button>
      </form>,
    );
    const button = screen.getByRole('button', { name: 'Save' });

    await userEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
  });
});

describe('Field', () => {
  it('connects the label, hint and error to the control', () => {
    render(
      <Field label="SKU" hint="Unique" error="Required">
        {(control) => <Input {...control} />}
      </Field>,
    );
    const input = screen.getByLabelText('SKU');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Unique Required');
  });
});

describe('Table', () => {
  it('has a name, column headers and a row per item', () => {
    render(
      <Table
        caption="Products"
        columns={[{ key: 'name', header: 'Name', cell: (row) => row.name }]}
        rows={[{ name: 'Bolt' }, { name: 'Nut' }]}
        getRowKey={(row) => row.name}
      />,
    );

    expect(screen.getByRole('table', { name: 'Products' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });
});

function ModalExample({ dismissible = true }: { dismissible?: boolean }): ReactElement {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      {open && (
        <Modal
          title="Edit"
          dismissible={dismissible}
          onClose={() => setOpen(false)}
          footer={<Button>Save</Button>}
        >
          <Input aria-label="Name" />
        </Modal>
      )}
    </>
  );
}

describe('Modal', () => {
  const openModal = async (dismissible = true) => {
    const user = userEvent.setup();
    const view = renderWithI18n(<ModalExample dismissible={dismissible} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    return { user, ...view };
  };

  it('is named, takes the focus and makes the page behind inert', async () => {
    const { container } = await openModal();

    expect(screen.getByRole('dialog', { name: 'Edit' })).toHaveAttribute(
      'aria-modal',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    expect(container).toHaveAttribute('inert');
  });

  it('keeps Tab inside', async () => {
    const { user } = await openModal();
    const close = screen.getByRole('button', { name: 'Close' });
    const save = screen.getByRole('button', { name: 'Save' });

    await user.tab({ shift: true });
    expect(save).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
  });

  it('closes with Escape and returns the focus', async () => {
    const { user, container } = await openModal();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
    expect(container).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('');
  });

  it('stays open when it cannot be dismissed', async () => {
    const { user } = await openModal(false);

    await user.keyboard('{Escape}');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  });
});
