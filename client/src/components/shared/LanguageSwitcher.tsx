import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { resources } from '../../lib/i18n';
import { Select } from '../ui/controls';

export function LanguageSwitcher(): ReactElement {
  const { t, i18n } = useTranslation();

  return (
    <Select
      className="language-switcher"
      aria-label={t('language.label')}
      value={i18n.resolvedLanguage}
      onChange={(event) => void i18n.changeLanguage(event.target.value)}
    >
      {Object.entries(resources).map(([code, { translation }]) => (
        // Each language is named in itself, so that its speakers can find it.
        <option key={code} value={code} lang={code}>
          {translation.language.name}
        </option>
      ))}
    </Select>
  );
}
