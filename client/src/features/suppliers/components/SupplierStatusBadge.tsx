import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import type { SupplierStatus } from '../types';

export function SupplierStatusBadge({
  status,
}: {
  status: SupplierStatus;
}): ReactElement {
  const { t } = useTranslation();

  return (
    <span className={`badge badge--${status.toLowerCase()}`}>
      {t(`suppliers.status.${status}`)}
    </span>
  );
}
