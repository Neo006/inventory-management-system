import { useTranslation } from 'react-i18next';

import { DEFAULT_LANGUAGE, type Language } from './i18n';

// Catalog data comes from the API in every language (architecture.md 5.6). These pick the
// value to show, so that changing the language needs no new request.

/** The names of a category or product. `name` is the English one. */
export interface TranslatedNames {
  name: string;
  nameHy: string | null;
  nameRu: string | null;
}

/** The same names as inventory balances carry them. */
export interface TranslatedProductNames {
  productName: string;
  productNameHy: string | null;
  productNameRu: string | null;
}

export interface TranslatedDescriptions {
  description: string | null;
  descriptionHy: string | null;
  descriptionRu: string | null;
}

const isFilled = (value: string | null): value is string =>
  value !== null && value.trim() !== '';

/** The translation for the language, or the English value when it is missing or blank. */
function pick<English extends string | null>(
  language: Language,
  values: { en: English; hy: string | null; ru: string | null },
): string | English {
  const value = values[language];
  return isFilled(value) ? value : values.en;
}

export function localizedName(
  record: TranslatedNames | TranslatedProductNames,
  language: Language,
): string {
  return 'productName' in record
    ? pick(language, {
        en: record.productName,
        hy: record.productNameHy,
        ru: record.productNameRu,
      })
    : pick(language, { en: record.name, hy: record.nameHy, ru: record.nameRu });
}

/** Null when there is no description to show. It falls back independently of the name. */
export function localizedDescription(
  record: TranslatedDescriptions,
  language: Language,
): string | null {
  const value = pick(language, {
    en: record.description,
    hy: record.descriptionHy,
    ru: record.descriptionRu,
  });
  return isFilled(value) ? value : null;
}

/** The selected language. A component using it renders again when the language changes. */
export function useLanguage(): Language {
  const { resolvedLanguage } = useTranslation().i18n;
  return resolvedLanguage === 'hy' || resolvedLanguage === 'ru'
    ? resolvedLanguage
    : DEFAULT_LANGUAGE;
}
