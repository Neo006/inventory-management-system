import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../../../components/shared/ConfirmDialog';
import { Pagination } from '../../../components/shared/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { useStatusListParams } from '../../../hooks/useStatusListParams';
import { useSession } from '../../auth/session/sessionContext';
import { supplierErrorKey } from '../supplierErrors';
import { SupplierDetailsModal } from '../components/SupplierDetailsModal';
import { SupplierFilters } from '../components/SupplierFilters';
import { SupplierFormModal } from '../components/SupplierFormModal';
import { SupplierTable } from '../components/SupplierTable';
import {
  useSupplierList,
  useDeleteSupplier,
  useUpdateSupplier,
} from '../hooks/useSuppliers';
import type { Supplier, SupplierStatus } from '../types';

type Dialog =
  | { type: 'create' }
  | { type: 'view' | 'edit' | 'deactivate' | 'delete'; supplier: Supplier };

export function SuppliersPage(): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const session = useSession();
  const { params, setSearch, setStatus, setPage } = useStatusListParams();
  const list = useSupplierList(params);
  const statusChange = useUpdateSupplier();
  const removal = useDeleteSupplier();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // For usability only. The server enforces the same rules.
  const role = session.status === 'authenticated' ? session.user.role : null;
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canDelete = role === 'ADMIN';

  // For example after the last supplier of the last page was deleted.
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
    supplier: Supplier,
    status: SupplierStatus,
  ): Promise<void> => {
    try {
      await statusChange.mutateAsync({ id: supplier.id, changes: { status } });
      toast.success(
        t(
          status === 'ACTIVE'
            ? 'suppliers.toast.activated'
            : 'suppliers.toast.deactivated',
        ),
      );
    } catch (error) {
      toast.error(t(supplierErrorKey(error)));
    }
    // Activation has no dialog, and another may have been opened meanwhile.
    setDialog((current) => (current?.type === 'deactivate' ? null : current));
  };

  const remove = async (supplier: Supplier): Promise<void> => {
    try {
      await removal.mutateAsync(supplier.id);
      toast.success(t('suppliers.toast.deleted'));
    } catch (error) {
      toast.error(t(supplierErrorKey(error)));
    }
    close();
  };

  const toggleStatus = (supplier: Supplier): void => {
    if (statusChange.isPending) {
      return;
    }
    // Deactivating stops new assignments, so it is confirmed first.
    if (supplier.status === 'ACTIVE') {
      setDialog({ type: 'deactivate', supplier });
    } else {
      void changeStatus(supplier, 'ACTIVE');
    }
  };

  const createButton = canManage && (
    <Button variant="primary" onClick={() => setDialog({ type: 'create' })}>
      {t('suppliers.new')}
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
        <EmptyState message={t(filtered ? 'suppliers.noMatches' : 'suppliers.empty')} />
      );
    }
    return (
      <SupplierTable
        suppliers={data.items}
        canManage={canManage}
        canDelete={canDelete}
        pendingId={statusChange.isPending ? statusChange.variables.id : undefined}
        onView={(supplier) => setDialog({ type: 'view', supplier })}
        onEdit={(supplier) => setDialog({ type: 'edit', supplier })}
        onToggleStatus={toggleStatus}
        onDelete={(supplier) => setDialog({ type: 'delete', supplier })}
      />
    );
  };

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.suppliers')}</h1>
        {createButton}
      </div>
      <SupplierFilters
        search={params.search}
        status={params.status}
        onSearchChange={setSearch}
        onStatusChange={setStatus}
      />
      {list.isError && (
        <ErrorState
          message={t(supplierErrorKey(list.error))}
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

      {dialog?.type === 'view' && (
        <SupplierDetailsModal id={dialog.supplier.id} onClose={close} />
      )}
      {/* A role can change while a dialog is open. */}
      {canManage && dialog?.type === 'create' && <SupplierFormModal onClose={close} />}
      {canManage && dialog?.type === 'edit' && (
        <SupplierFormModal supplier={dialog.supplier} onClose={close} />
      )}
      {canManage && dialog?.type === 'deactivate' && (
        <ConfirmDialog
          title={t('suppliers.confirm.deactivateTitle')}
          message={t('suppliers.confirm.deactivateMessage', {
            name: dialog.supplier.name,
          })}
          confirmLabel={t('suppliers.actions.deactivate')}
          pending={statusChange.isPending}
          onConfirm={() => void changeStatus(dialog.supplier, 'INACTIVE')}
          onCancel={close}
        />
      )}
      {canDelete && dialog?.type === 'delete' && (
        <ConfirmDialog
          title={t('suppliers.confirm.deleteTitle')}
          message={t('suppliers.confirm.deleteMessage', {
            name: dialog.supplier.name,
          })}
          confirmLabel={t('suppliers.actions.delete')}
          destructive
          pending={removal.isPending}
          onConfirm={() => void remove(dialog.supplier)}
          onCancel={close}
        />
      )}
    </>
  );
}
