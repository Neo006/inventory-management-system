import type { ParseKeys } from 'i18next';
import { useTranslation } from 'react-i18next';

/**
 * Schemas return translation keys. Any other message, such as a Zod default, is replaced
 * by a general text, so that untranslated text is never shown.
 */
export function useFieldError(message: string | undefined): string | undefined {
  const { t, i18n } = useTranslation();

  if (message === undefined) {
    return undefined;
  }
  return i18n.exists(message) ? t(message as ParseKeys) : t('errors.invalidValue');
}
