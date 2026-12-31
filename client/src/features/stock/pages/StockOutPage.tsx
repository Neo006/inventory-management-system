import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { StockOutForm } from '../components/StockOutForm';

/** Records a stock issue. The same for every role. */
export function StockOutPage(): ReactElement {
  const { t } = useTranslation();

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.stockOut')}</h1>
      </div>
      <StockOutForm />
    </>
  );
}
