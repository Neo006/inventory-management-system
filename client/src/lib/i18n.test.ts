import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createI18n, LANGUAGE_STORAGE_KEY } from './i18n';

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
