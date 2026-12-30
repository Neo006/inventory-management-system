import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { StockInForm } from '../components/StockInForm';

/** Records a stock receipt. The same for every role. */
export function StockInPage(): ReactElement {
  const { t } = useTranslation();

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.stockIn')}</h1>
      </div>
      <StockInForm />
    </>
  );
}
