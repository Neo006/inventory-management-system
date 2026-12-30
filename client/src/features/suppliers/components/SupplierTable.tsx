import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { Table, type TableColumn } from '../../../components/ui/Table';
import type { Supplier } from '../types';
import { SupplierStatusBadge } from './SupplierStatusBadge';

interface SupplierTableProps {
  suppliers: readonly Supplier[];
  canManage: boolean;
  canDelete: boolean;
  /** The supplier whose status is being changed. */
  pendingId: string | undefined;
  onView: (supplier: Supplier) => void;
  onEdit: (supplier: Supplier) => void;
  onToggleStatus: (supplier: Supplier) => void;
  onDelete: (supplier: Supplier) => void;
}

export function SupplierTable({
  suppliers,
  canManage,
  canDelete,
  pendingId,
  onView,
  onEdit,
  onToggleStatus,
  onDelete,
}: SupplierTableProps): ReactElement {
  const { t } = useTranslation();

  const columns: TableColumn<Supplier>[] = [
    { key: 'name', header: t('suppliers.columns.name'), cell: (row) => row.name },
    {
      key: 'contactPerson',
      header: t('suppliers.columns.contactPerson'),
      cell: (row) => row.contactPerson,
    },
    { key: 'phone', header: t('suppliers.columns.phone'), cell: (row) => row.phone },
    { key: 'email', header: t('suppliers.columns.email'), cell: (row) => row.email },
    {
      key: 'products',
      header: t('suppliers.columns.products'),
      cell: (row) => row.productCount,
      align: 'end',
    },
    {
      key: 'status',
      header: t('suppliers.columns.status'),
      cell: (row) => <SupplierStatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: t('suppliers.columns.actions'),
      align: 'end',
      cell: (row) => {
        const { name } = row;
        const active = row.status === 'ACTIVE';
        return (
          <div className="row-actions">
            <Button
              aria-label={t('suppliers.actions.viewNamed', { name })}
              onClick={() => onView(row)}
            >
              {t('suppliers.actions.view')}
            </Button>
            {canManage && (
              <>
                <Button
                  aria-label={t('suppliers.actions.editNamed', { name })}
                  onClick={() => onEdit(row)}
                >
                  {t('suppliers.actions.edit')}
                </Button>
                <Button
                  aria-label={t(
                    active
                      ? 'suppliers.actions.deactivateNamed'
                      : 'suppliers.actions.activateNamed',
                    { name },
                  )}
                  loading={pendingId === row.id}
                  onClick={() => onToggleStatus(row)}
                >
                  {t(
                    active
                      ? 'suppliers.actions.deactivate'
                      : 'suppliers.actions.activate',
                  )}
                </Button>
              </>
            )}
            {canDelete && (
              <Button
                variant="danger"
                aria-label={t('suppliers.actions.deleteNamed', { name })}
                onClick={() => onDelete(row)}
              >
                {t('suppliers.actions.delete')}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <Table
      caption={t('suppliers.tableCaption')}
      columns={columns}
      rows={suppliers}
      getRowKey={(row) => row.id}
    />
  );
}
