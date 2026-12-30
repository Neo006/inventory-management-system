import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../../../components/shared/ConfirmDialog';
import { Pagination } from '../../../components/shared/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { useStatusListParams } from '../../../hooks/useStatusListParams';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useSession } from '../../auth/session/sessionContext';
import { categoryErrorKey } from '../categoryErrors';
import { CategoryFilters } from '../components/CategoryFilters';
import { CategoryFormModal } from '../components/CategoryFormModal';
import { CategoryTable } from '../components/CategoryTable';
import {
  useCategoryList,
  useDeleteCategory,
  useUpdateCategory,
} from '../hooks/useCategories';
import type { Category, CategoryStatus } from '../types';

type Dialog =
  { type: 'create' } | { type: 'edit' | 'deactivate' | 'delete'; category: Category };

export function CategoriesPage(): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const toast = useToast();
  const session = useSession();
  const { params, setSearch, setStatus, setPage } = useStatusListParams();
  const list = useCategoryList(params);
  const statusChange = useUpdateCategory();
  const removal = useDeleteCategory();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // For usability only. The server enforces the same rules.
  const role = session.status === 'authenticated' ? session.user.role : null;
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canDelete = role === 'ADMIN';

  // For example after the last category of the last page was deleted.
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

  const changeStatus = async (
    category: Category,
    status: CategoryStatus,
  ): Promise<void> => {
    try {
      await statusChange.mutateAsync({ id: category.id, changes: { status } });
      toast.success(
        t(
          status === 'ACTIVE'
            ? 'categories.toast.activated'
            : 'categories.toast.deactivated',
        ),
      );
    } catch (error) {
      toast.error(t(categoryErrorKey(error)));
    }
    // Activation has no dialog, and another may have been opened meanwhile.
    setDialog((current) => (current?.type === 'deactivate' ? null : current));
  };

  const remove = async (category: Category): Promise<void> => {
    try {
      await removal.mutateAsync(category.id);
      toast.success(t('categories.toast.deleted'));
    } catch (error) {
      toast.error(t(categoryErrorKey(error)));
    }
    close();
  };

  const toggleStatus = (category: Category): void => {
    if (statusChange.isPending) {
      return;
    }
    // Deactivating stops new assignments, so it is confirmed first.
    if (category.status === 'ACTIVE') {
      setDialog({ type: 'deactivate', category });
    } else {
      void changeStatus(category, 'ACTIVE');
    }
  };

  const createButton = canManage && (
    <Button variant="primary" onClick={() => setDialog({ type: 'create' })}>
      {t('categories.new')}
    </Button>
  );
  const filtered = params.search !== '' || params.status !== undefined;

  const content = (): ReactElement | null => {
    if (!data) {
      return list.isError ? null : <LoadingState />;
    }
    if (beyondLastPage) {
      return <LoadingState />;
    }
    if (data.items.length === 0) {
      return (
        <EmptyState message={t(filtered ? 'categories.noMatches' : 'categories.empty')} />
      );
    }
    return (
      <CategoryTable
        categories={data.items}
        canManage={canManage}
        canDelete={canDelete}
        pendingId={statusChange.isPending ? statusChange.variables.id : undefined}
        onEdit={(category) => setDialog({ type: 'edit', category })}
        onToggleStatus={toggleStatus}
        onDelete={(category) => setDialog({ type: 'delete', category })}
      />
    );
  };

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.categories')}</h1>
        {createButton}
      </div>
      <CategoryFilters
        search={params.search}
        status={params.status}
        onSearchChange={setSearch}
        onStatusChange={setStatus}
      />
      {list.isError && (
        <ErrorState
          message={t(categoryErrorKey(list.error))}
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

      {/* A role can change while a dialog is open. */}
      {canManage && dialog?.type === 'create' && <CategoryFormModal onClose={close} />}
      {canManage && dialog?.type === 'edit' && (
        <CategoryFormModal category={dialog.category} onClose={close} />
      )}
      {canManage && dialog?.type === 'deactivate' && (
        <ConfirmDialog
          title={t('categories.confirm.deactivateTitle')}
          message={t('categories.confirm.deactivateMessage', {
            name: localizedName(dialog.category, language),
          })}
          confirmLabel={t('categories.actions.deactivate')}
          pending={statusChange.isPending}
          onConfirm={() => void changeStatus(dialog.category, 'INACTIVE')}
          onCancel={close}
        />
      )}
      {canDelete && dialog?.type === 'delete' && (
        <ConfirmDialog
          title={t('categories.confirm.deleteTitle')}
          message={t('categories.confirm.deleteMessage', {
            name: localizedName(dialog.category, language),
          })}
          confirmLabel={t('categories.actions.delete')}
          destructive
          pending={removal.isPending}
          onConfirm={() => void remove(dialog.category)}
          onCancel={close}
        />
      )}
    </>
  );
}
