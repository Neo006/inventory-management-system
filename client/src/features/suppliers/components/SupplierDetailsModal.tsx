import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorState, LoadingState } from '../../../components/shared/states';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api/apiError';
import { useSupplier } from '../hooks/useSuppliers';
import { supplierErrorKey } from '../supplierErrors';
import type { Supplier } from '../types';
import { SupplierStatusBadge } from './SupplierStatusBadge';

function SupplierFacts({ supplier }: { supplier: Supplier }): ReactElement {
  const { t } = useTranslation();
  const none = t('suppliers.details.notProvided');

  const facts: [string, ReactNode][] = [
    [t('suppliers.columns.name'), supplier.name],
    [t('suppliers.columns.status'), <SupplierStatusBadge status={supplier.status} />],
    [t('suppliers.columns.contactPerson'), supplier.contactPerson ?? none],
    [t('suppliers.columns.phone'), supplier.phone ?? none],
    [t('suppliers.columns.email'), supplier.email ?? none],
    [t('suppliers.columns.products'), supplier.productCount],
    [t('suppliers.details.address'), supplier.address ?? none],
    [t('suppliers.details.description'), supplier.description ?? none],
  ];

  return (
    <dl className="facts">
      {facts.map(([term, value]) => (
        <div key={term} className="facts__item">
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface SupplierDetailsModalProps {
  id: string;
  onClose: () => void;
}

/** Read-only, for every role. The supplier is asked for again each time. */
export function SupplierDetailsModal({
  id,
  onClose,
}: SupplierDetailsModalProps): ReactElement {
  const { t } = useTranslation();
  const query = useSupplier(id);

  const content = (): ReactElement => {
    // A supplier deleted elsewhere is no longer shown, even if it was loaded before.
    if (query.error instanceof ApiError && query.error.code === 'RESOURCE_NOT_FOUND') {
      return <p role="alert">{t('suppliers.errors.notFound')}</p>;
    }
    return (
      <>
        {query.isError && (
          <ErrorState
            message={t(supplierErrorKey(query.error))}
            onRetry={() => void query.refetch()}
          />
        )}
        {!query.data && !query.isError && <LoadingState />}
        {query.data && <SupplierFacts supplier={query.data} />}
      </>
    );
  };

  return (
    <Modal title={t('suppliers.details.title')} onClose={onClose}>
      {content()}
    </Modal>
  );
}
