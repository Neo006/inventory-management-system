import { useTranslation } from 'react-i18next';

import type { StockMovement } from './types';

const SIGN: Record<StockMovement['type'], string> = { IN: '+', OUT: '−' };

type Movement = Pick<StockMovement, 'type' | 'quantity' | 'correctsMovementId'>;

/** The type of a movement and its signed change, such as "Stock out −2". */
export function useMovementLabel(): (movement: Movement) => string {
  const { t } = useTranslation();

  // One key for each type, as translated fragments are not joined (architecture.md 5.6).
  // The signed change that follows is a number, not a fragment.
  return ({ type, quantity, correctsMovementId }) => {
    const name = t(
      correctsMovementId === null
        ? `movements.type.${type}`
        : `movements.correctionType.${type}`,
    );
    return `${name} ${SIGN[type]}${quantity}`;
  };
}
