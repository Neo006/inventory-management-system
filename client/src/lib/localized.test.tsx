import { act, renderHook } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createI18n } from './i18n';
import { localizedDescription, localizedName, useLanguage } from './localized';

const category = {
  name: 'Tools',
  nameHy: 'Գործիքներ',
  nameRu: 'Инструменты',
  description: 'Hand tools',
  descriptionHy: 'Ձեռքի գործիքներ',
  descriptionRu: 'Ручные инструменты',
};

const balance = {
  productName: 'Hammer',
  productNameHy: 'Մուրճ',
  productNameRu: 'Молоток',
};

describe('localizedName', () => {
  it.each([
    ['en', 'Tools', 'Hammer'],
    ['hy', 'Գործիքներ', 'Մուրճ'],
    ['ru', 'Инструменты', 'Молоток'],
  ] as const)('shows the %s name in both field shapes', (language, name, productName) => {
    expect(localizedName(category, language)).toBe(name);
    expect(localizedName(balance, language)).toBe(productName);
  });

  it.each([null, '', '   '])(
    'falls back to English for a translation of %j',
    (missing) => {
      const names = { name: 'Tools', nameHy: missing, nameRu: missing };
      const productNames = {
        productName: 'Hammer',
        productNameHy: missing,
        productNameRu: missing,
      };

      for (const language of ['hy', 'ru'] as const) {
        expect(localizedName(names, language)).toBe('Tools');
        expect(localizedName(productNames, language)).toBe('Hammer');
      }
    },
  );

  it('falls back to English rather than to another translation', () => {
    expect(localizedName({ ...category, nameRu: null }, 'ru')).toBe('Tools');
  });
});

describe('localizedDescription', () => {
  it.each([
    ['en', 'Hand tools'],
    ['hy', 'Ձեռքի գործիքներ'],
    ['ru', 'Ручные инструменты'],
  ] as const)('shows the %s description', (language, description) => {
    expect(localizedDescription(category, language)).toBe(description);
  });

  it.each([null, '', ' \n '])(
    'falls back to English for a translation of %j',
    (missing) => {
      expect(localizedDescription({ ...category, descriptionHy: missing }, 'hy')).toBe(
        'Hand tools',
      );
    },
  );

  it.each([null, '', '  '])(
    'is null when the English one is %j and none replaces it',
    (none) => {
      const record = {
        description: none,
        descriptionHy: null,
        descriptionRu: 'Описание',
      };

      expect(localizedDescription(record, 'en')).toBeNull();
      expect(localizedDescription(record, 'hy')).toBeNull();
      expect(localizedDescription(record, 'ru')).toBe('Описание');
    },
  );

  it('falls back independently of the name', () => {
    const record = { ...category, nameHy: null, descriptionRu: null };

    expect(localizedName(record, 'hy')).toBe('Tools');
    expect(localizedDescription(record, 'hy')).toBe('Ձեռքի գործիքներ');
    expect(localizedName(record, 'ru')).toBe('Инструменты');
    expect(localizedDescription(record, 'ru')).toBe('Hand tools');
  });
});

describe('useLanguage', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it('follows the selected language', async () => {
    const i18n = createI18n();
    const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    );
    const { result } = renderHook(() => useLanguage(), { wrapper });

    expect(result.current).toBe('en');
    for (const [chosen, expected] of [
      ['hy', 'hy'],
      ['ru', 'ru'],
      ['fr', 'en'],
    ] as const) {
      await act(() => i18n.changeLanguage(chosen));
      expect(result.current).toBe(expected);
    }
  });
});
