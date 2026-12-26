import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import type en from '../../locales/en/translation.json';

interface PlaceholderPageProps {
  page: keyof typeof en.pages;
}

export function PlaceholderPage({ page }: PlaceholderPageProps): ReactElement {
  const { t } = useTranslation();

  return (
    <main>
      <h1>{t(`pages.${page}`)}</h1>
      <p>{t('placeholder.description')}</p>
    </main>
  );
}
