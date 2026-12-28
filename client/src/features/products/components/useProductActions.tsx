import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../../../components/shared/ConfirmDialog';
import { useToast } from '../../../components/shared/toast/toastContext';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useSession } from '../../auth/session/sessionContext';
import { useDeleteProduct, useUpdateProduct } from '../hooks/useProducts';
import { productErrorKey } from '../productErrors';
import type { Product, ProductStatus } from '../types';
import { ProductFormModal } from './ProductFormModal';

type Dialog =
  { type: 'create' } | { type: 'edit' | 'deactivate' | 'delete'; product: Product };

export interface ProductActions {
  /** For usability only. The server enforces the same rules. */
  canManage: boolean;
  /** The product whose status is being changed. */
  pendingId: string | undefined;
  create: () => void;
  edit: (product: Product) => void;
  toggleStatus: (product: Product) => void;
  remove: (product: Product) => void;
  dialogs: ReactElement | null;
}

/** What can be done to a product, shared by the list and a product's own page. */
export function useProductActions(onDeleted?: () => void): ProductActions {
  const { t } = useTranslation();
  const language = useLanguage();
  const toast = useToast();
  const session = useSession();
  const statusChange = useUpdateProduct();
  const removal = useDeleteProduct();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const role = session.status === 'authenticated' ? session.user.role : null;
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const close = (): void => setDialog(null);

  const changeStatus = async (product: Product, status: ProductStatus): Promise<void> => {
    try {
      await statusChange.mutateAsync({ id: product.id, changes: { status } });
      toast.success(
        t(
          status === 'ACTIVE' ? 'products.toast.activated' : 'products.toast.deactivated',
        ),
      );
    } catch (error) {
      toast.error(t(productErrorKey(error)));
    }
    // Activation has no dialog, and another may have been opened meanwhile.
    setDialog((current) => (current?.type === 'deactivate' ? null : current));
  };

  const confirmDelete = async (product: Product): Promise<void> => {
    try {
      await removal.mutateAsync(product.id);
      toast.success(t('products.toast.deleted'));
      close();
      onDeleted?.();
    } catch (error) {
      toast.error(t(productErrorKey(error)));
      close();
    }
  };

  // A role can change while a dialog is open.
  const dialogs = canManage ? (
    <>
      {dialog?.type === 'create' && <ProductFormModal onClose={close} />}
      {dialog?.type === 'edit' && (
        <ProductFormModal product={dialog.product} onClose={close} />
      )}
      {dialog?.type === 'deactivate' && (
        <ConfirmDialog
          title={t('products.confirm.deactivateTitle')}
          message={t('products.confirm.deactivateMessage', {
            name: `${localizedName(dialog.product, language)} (${dialog.product.sku})`,
          })}
          confirmLabel={t('products.actions.deactivate')}
          pending={statusChange.isPending}
          onConfirm={() => void changeStatus(dialog.product, 'INACTIVE')}
          onCancel={close}
        />
      )}
      {dialog?.type === 'delete' && (
        <ConfirmDialog
          title={t('products.confirm.deleteTitle')}
          message={t('products.confirm.deleteMessage', {
            name: `${localizedName(dialog.product, language)} (${dialog.product.sku})`,
          })}
          confirmLabel={t('products.actions.delete')}
          destructive
          pending={removal.isPending}
          onConfirm={() => void confirmDelete(dialog.product)}
          onCancel={close}
        />
      )}
    </>
  ) : null;

  return {
    canManage,
    pendingId: statusChange.isPending ? statusChange.variables.id : undefined,
    create: () => setDialog({ type: 'create' }),
    edit: (product) => setDialog({ type: 'edit', product }),
    toggleStatus: (product) => {
      if (statusChange.isPending) {
        return;
      }
      // Deactivating stops stock operations, so it is confirmed first.
      if (product.status === 'ACTIVE') {
        setDialog({ type: 'deactivate', product });
      } else {
        void changeStatus(product, 'ACTIVE');
      }
    },
    remove: (product) => setDialog({ type: 'delete', product }),
    dialogs,
  };
}
