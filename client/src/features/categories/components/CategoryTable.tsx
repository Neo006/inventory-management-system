import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { TruncatedText } from '../../../components/ui/TruncatedText';
import { localizedDescription, localizedName, useLanguage } from '../../../lib/localized';
import type { Category } from '../types';

interface CategoryTableProps {
  categories: readonly Category[];
  canManage: boolean;
  canDelete: boolean;
  /** The category whose status is being changed. */
  pendingId: string | undefined;
  onEdit: (category: Category) => void;
  onToggleStatus: (category: Category) => void;
  onDelete: (category: Category) => void;
}

export function CategoryTable({
  categories,
  canManage,
  canDelete,
  pendingId,
  onEdit,
  onToggleStatus,
  onDelete,
}: CategoryTableProps): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();

  const columns: TableColumn<Category>[] = [
    {
      key: 'name',
      header: t('categories.columns.name'),
      cell: (row) => localizedName(row, language),
    },
    {
      key: 'description',
      header: t('categories.columns.description'),
      cell: (row) => (
        <TruncatedText
          className="description"
          text={localizedDescription(row, language)}
        />
      ),
    },
    {
      key: 'products',
      header: t('categories.columns.products'),
      cell: (row) => row.productCount,
      align: 'end',
    },
    {
      key: 'status',
      header: t('categories.columns.status'),
      cell: (row) => (
        <span className={`badge badge--${row.status.toLowerCase()}`}>
          {t(`categories.status.${row.status}`)}
        </span>
      ),
    },
  ];

  if (canManage) {
    columns.push({
      key: 'actions',
      header: t('categories.columns.actions'),
      align: 'end',
      cell: (row) => {
        const name = localizedName(row, language);
        const active = row.status === 'ACTIVE';
        return (
          <div className="row-actions">
            <Button
              aria-label={t('categories.actions.editNamed', { name })}
              onClick={() => onEdit(row)}
            >
              {t('categories.actions.edit')}
            </Button>
            <Button
              aria-label={t(
                active
                  ? 'categories.actions.deactivateNamed'
                  : 'categories.actions.activateNamed',
                { name },
              )}
              loading={pendingId === row.id}
              onClick={() => onToggleStatus(row)}
            >
              {t(
                active ? 'categories.actions.deactivate' : 'categories.actions.activate',
              )}
            </Button>
            {canDelete && (
              <Button
                variant="danger"
                aria-label={t('categories.actions.deleteNamed', { name })}
                onClick={() => onDelete(row)}
              >
                {t('categories.actions.delete')}
              </Button>
            )}
          </div>
        );
      },
    });
  }

  return (
    <Table
      caption={t('categories.tableCaption')}
      columns={columns}
      rows={categories}
      getRowKey={(row) => row.id}
    />
  );
}
