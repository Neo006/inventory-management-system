import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import type en from '../../locales/en/translation.json';

interface StatusPageProps {
  page: keyof typeof en.status;
}

/** Explains why the requested page is not shown. */
export function StatusPage({ page }: StatusPageProps): ReactElement {
  const { t } = useTranslation();

  return (
    <>
      <h1>{t(`pages.${page}`)}</h1>
      <p>{t(`status.${page}`)}</p>
    </>
  );
}
