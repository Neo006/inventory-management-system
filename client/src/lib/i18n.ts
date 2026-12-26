import { createInstance, type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from '../locales/en/translation.json';
import hy from '../locales/hy/translation.json';
import ru from '../locales/ru/translation.json';

export const LANGUAGE_STORAGE_KEY = 'ims.language';
export const DEFAULT_LANGUAGE = 'en';

// Adding a language means adding its translation file here.
export const resources = {
  en: { translation: en },
  hy: { translation: hy },
  ru: { translation: ru },
} as const;

export type Language = keyof typeof resources;

function isSupportedLanguage(value: string | null): value is Language {
  return value !== null && Object.prototype.hasOwnProperty.call(resources, value);
}

// Storage can throw, for example when the browser blocks site data.
function readStoredLanguage(): Language {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(stored) ? stored : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

function storeLanguage(language: string): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The choice then lasts only until the page is reloaded.
  }
}

export function createI18n(): i18n {
  const instance = createInstance();

  const syncDocument = (): void => {
    document.documentElement.lang = instance.resolvedLanguage ?? DEFAULT_LANGUAGE;
    document.title = instance.t('app.title');
  };

  // Resources are bundled, so initialization is synchronous.
  void instance.use(initReactI18next).init({
    resources,
    lng: readStoredLanguage(),
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: Object.keys(resources),
    initAsync: false,
    interpolation: { escapeValue: false },
  });

  syncDocument();

  // Attached after init, so that only a later choice is written to storage.
  instance.on('languageChanged', () => {
    syncDocument();
    storeLanguage(instance.resolvedLanguage ?? DEFAULT_LANGUAGE);
  });

  return instance;
}
