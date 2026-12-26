import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createI18n, LANGUAGE_STORAGE_KEY, resources } from './i18n';

describe('language', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
    document.title = '';
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('defaults to English without writing to storage', () => {
    const i18n = createI18n();

    expect(i18n.resolvedLanguage).toBe('en');
    expect(i18n.t('pages.dashboard')).toBe('Dashboard');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it('sets the document language and title on start', () => {
    createI18n();

    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Inventory Management System');
  });

  it('reads the stored language', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('en');

    expect(createI18n().language).toBe('en');
    expect(getItem).toHaveBeenCalledWith('ims.language');
  });

  it.each(['fr', '', 'toString'])('falls back to English for "%s"', (stored) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, stored);

    expect(createI18n().language).toBe('en');
  });

  it('falls back to English when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(createI18n().language).toBe('en');
  });

  it.each([
    ['hy', 'Ապրանքներ'],
    ['ru', 'Товары'],
  ])('restores a stored "%s" choice', (language, products) => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

    const i18n = createI18n();

    expect(i18n.t('pages.products')).toBe(products);
    expect(document.documentElement.lang).toBe(language);
  });

  it('stores a chosen language and updates the document', async () => {
    const i18n = createI18n();
    document.documentElement.lang = '';

    await i18n.changeLanguage('en');

    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('stores the supported fallback when an unsupported language is chosen', async () => {
    const i18n = createI18n();

    await i18n.changeLanguage('fr');

    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('still changes language when storage cannot be written', async () => {
    const i18n = createI18n();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    await expect(i18n.changeLanguage('en')).resolves.toBeDefined();
    expect(setItem).toHaveBeenCalled();
  });
});

type Messages = { [key: string]: string | Messages };

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function flatten(messages: Messages, prefix = ''): [string, string][] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${prefix}${key}`, value]]
      : flatten(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string): string[] => (text.match(/{{\w+}}/g) ?? []).sort();

describe.each(['hy', 'ru'] as const)('the %s translation', (language) => {
  const english = new Map(flatten(resources.en.translation));
  const translated = new Map(flatten(resources[language].translation));
  const baseKeys = (keys: Iterable<string>): string[] =>
    [...new Set([...keys].map((key) => key.replace(PLURAL_SUFFIX, '')))].sort();

  it('has the same messages as English', () => {
    expect(baseKeys(translated.keys())).toEqual(baseKeys(english.keys()));
  });

  it('has every plural form of the language', () => {
    const plurals = [...english.keys()].filter((key) => key.endsWith('_other'));
    const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;

    for (const key of plurals) {
      for (const category of categories) {
        expect(translated.has(key.replace(/other$/, category))).toBe(true);
      }
    }
  });

  it('is filled in and keeps the placeholders', () => {
    for (const [key, text] of translated) {
      const source =
        english.get(key) ?? english.get(key.replace(PLURAL_SUFFIX, '_other'));
      expect(text.trim(), key).not.toBe('');
      expect(placeholders(text), key).toEqual(placeholders(source!));
    }
  });
});
