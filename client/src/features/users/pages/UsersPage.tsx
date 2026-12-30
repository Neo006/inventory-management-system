import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../../../components/shared/ConfirmDialog';
import { Pagination } from '../../../components/shared/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { useSession } from '../../auth/session/sessionContext';
import { CreateUserModal } from '../components/CreateUserModal';
import { EditUserModal } from '../components/EditUserModal';
import { ResetPasswordModal } from '../components/ResetPasswordModal';
import { RoleModal } from '../components/RoleModal';
import { UserFilters } from '../components/UserFilters';
import { UserTable, type UserAction } from '../components/UserTable';
import { useUpdateUserStatus, useUserList } from '../hooks/useUsers';
import type { User, UserStatus } from '../types';
import { userErrorKey } from '../userErrors';
import { fullName } from '../userName';
import { useUserListParams } from './useUserListParams';

type Dialog =
  { type: 'create' } | { type: 'edit' | 'role' | 'password' | 'deactivate'; user: User };

export function UsersPage(): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const session = useSession();
  const { params, setSearch, setStatus, setRole, setPage } = useUserListParams();
  const list = useUserList(params);
  const statusChange = useUpdateUserStatus();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  // The route admits Admins only, and the server enforces the same.
  const currentUserId = session.status === 'authenticated' ? session.user.id : '';

  // For example after the last user of the last page left the filter.
  const { data, isPlaceholderData } = list;
  const beyondLastPage =
    data !== undefined &&
    !isPlaceholderData &&
    data.items.length === 0 &&
    params.page > 1;
  const lastPage = Math.max(data?.pagination.totalPages ?? 1, 1);

  useEffect(() => {
    if (beyondLastPage) {
      setPage(lastPage, { replace: true });
    }
  }, [beyondLastPage, lastPage, setPage]);

  const close = (): void => setDialog(null);

  const changeStatus = async (user: User, status: UserStatus): Promise<void> => {
    try {
      await statusChange.mutateAsync({ id: user.id, status });
      toast.success(
        t(status === 'ACTIVE' ? 'users.toast.activated' : 'users.toast.deactivated'),
      );
    } catch (error) {
      toast.error(t(userErrorKey(error)));
    }
    // Activation has no dialog, and another may have been opened meanwhile.
    setDialog((current) => (current?.type === 'deactivate' ? null : current));
  };

  const act = (action: UserAction, user: User): void => {
    if (action !== 'toggleStatus') {
      setDialog({ type: action, user });
    } else if (!statusChange.isPending) {
      // Deactivating ends the user's sessions, so it is confirmed first.
      if (user.status === 'ACTIVE') {
        setDialog({ type: 'deactivate', user });
      } else {
        void changeStatus(user, 'ACTIVE');
      }
    }
  };

  const filtered =
    params.search !== '' || params.status !== undefined || params.role !== undefined;

  const content = (): ReactElement | null => {
    if (!data) {
      return list.isError ? null : <LoadingState />;
    }
    if (beyondLastPage) {
      return <LoadingState />;
    }
    if (data.items.length === 0) {
      return <EmptyState message={t(filtered ? 'users.noMatches' : 'users.empty')} />;
    }
    return (
      <UserTable
        users={data.items}
        currentUserId={currentUserId}
        pendingId={statusChange.isPending ? statusChange.variables.id : undefined}
        onAction={act}
      />
    );
  };

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.users')}</h1>
        <Button variant="primary" onClick={() => setDialog({ type: 'create' })}>
          {t('users.new')}
        </Button>
      </div>
      <UserFilters
        search={params.search}
        role={params.role}
        status={params.status}
        onSearchChange={setSearch}
        onRoleChange={setRole}
        onStatusChange={setStatus}
      />
      {list.isError && (
        <ErrorState
          message={t(userErrorKey(list.error))}
          onRetry={() => void list.refetch()}
        />
      )}
      {content()}
      {data && (
        <Pagination
          page={params.page}
          totalPages={data.pagination.totalPages}
          totalItems={data.pagination.totalItems}
          onPageChange={setPage}
          disabled={isPlaceholderData}
        />
      )}

      {dialog?.type === 'create' && <CreateUserModal onClose={close} />}
      {dialog?.type === 'edit' && (
        <EditUserModal
          user={dialog.user}
          own={dialog.user.id === currentUserId}
          onClose={close}
        />
      )}
      {dialog?.type === 'role' && <RoleModal user={dialog.user} onClose={close} />}
      {dialog?.type === 'password' && (
        <ResetPasswordModal
          user={dialog.user}
          own={dialog.user.id === currentUserId}
          onClose={close}
        />
      )}
      {dialog?.type === 'deactivate' && (
        <ConfirmDialog
          title={t('users.confirm.deactivateTitle')}
          message={t('users.confirm.deactivateMessage', { name: fullName(dialog.user) })}
          confirmLabel={t('users.actions.deactivate')}
          pending={statusChange.isPending}
          onConfirm={() => void changeStatus(dialog.user, 'INACTIVE')}
          onCancel={close}
        />
      )}
    </>
  );
}
