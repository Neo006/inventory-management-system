import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { formatDateTime } from '../../../lib/dates';
import { useLanguage } from '../../../lib/localized';
import type { User } from '../types';
import { fullName } from '../userName';

export type UserAction = 'edit' | 'role' | 'password' | 'toggleStatus';

interface UserTableProps {
  users: readonly User[];
  /** The signed-in user, who cannot change their own role or status. */
  currentUserId: string;
  /** The user whose status is being changed. */
  pendingId: string | undefined;
  onAction: (action: UserAction, user: User) => void;
}

export function UserTable({
  users,
  currentUserId,
  pendingId,
  onAction,
}: UserTableProps): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();

  const columns: TableColumn<User>[] = [
    { key: 'name', header: t('users.columns.name'), cell: fullName },
    { key: 'email', header: t('users.columns.email'), cell: (row) => row.email },
    {
      key: 'role',
      header: t('users.columns.role'),
      cell: (row) => t(`roles.${row.role}`),
    },
    {
      key: 'status',
      header: t('users.columns.status'),
      cell: (row) => (
        <span className={`badge badge--${row.status.toLowerCase()}`}>
          {t(`users.status.${row.status}`)}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: t('users.columns.createdAt'),
      cell: (row) => formatDateTime(row.createdAt, language),
    },
    {
      key: 'actions',
      header: t('users.columns.actions'),
      align: 'end',
      cell: (row) => {
        const name = fullName(row);
        const own = row.id === currentUserId;
        const active = row.status === 'ACTIVE';
        return (
          <div className="row-actions">
            <Button
              aria-label={t('users.actions.editNamed', { name })}
              onClick={() => onAction('edit', row)}
            >
              {t('users.actions.edit')}
            </Button>
            {!own && (
              <Button
                aria-label={t('users.actions.roleNamed', { name })}
                onClick={() => onAction('role', row)}
              >
                {t('users.actions.role')}
              </Button>
            )}
            <Button
              aria-label={t('users.actions.passwordNamed', { name })}
              onClick={() => onAction('password', row)}
            >
              {t('users.actions.password')}
            </Button>
            {!own && (
              <Button
                aria-label={t(
                  active
                    ? 'users.actions.deactivateNamed'
                    : 'users.actions.activateNamed',
                  { name },
                )}
                loading={pendingId === row.id}
                onClick={() => onAction('toggleStatus', row)}
              >
                {t(active ? 'users.actions.deactivate' : 'users.actions.activate')}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <Table
      caption={t('users.tableCaption')}
      columns={columns}
      rows={users}
      getRowKey={(row) => row.id}
    />
  );
}
