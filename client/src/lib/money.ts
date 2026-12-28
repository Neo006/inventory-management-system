import type { Language } from './i18n';

const AMOUNT = /^(\d+)(?:\.(\d+))?$/;

/**
 * An amount in AMD from the API's decimal string (architecture.md 5.6). It is never read
 * as a floating-point number, so no digit can change. Anything else is shown as it is.
 */
export function formatMoney(amount: string, language: Language): string {
  const match = AMOUNT.exec(amount);
  if (!match) {
    return amount;
  }
  const [, integer = '', fraction = ''] = match;
  const format = new Intl.NumberFormat(language);
  const separator =
    new Intl.NumberFormat(language, { minimumFractionDigits: 1 })
      .formatToParts(0)
      .find((part) => part.type === 'decimal')?.value ?? '.';
  return `${format.format(BigInt(integer))}${separator}${fraction.padEnd(2, '0')} AMD`;
}
