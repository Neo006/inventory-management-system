import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { localizedName, useLanguage } from '../../../lib/localized';
import { RecentMovements } from '../../stock-history/components/RecentMovements';
import { useRecentMovements } from '../../stock-history/hooks/useRecentMovements';
import type { StockInValues } from '../stockInSchema';

interface StockInUnknownOutcomeProps {
  attempt: StockInValues;
  onNotRecorded: () => void;
  onRecorded: () => void;
}

/**
 * For a receipt whose answer never arrived. The user looks at the product's movements and
 * says what happened; until then the form cannot be sent again.
 */
export function StockInUnknownOutcome({
  attempt,
  onNotRecorded,
  onRecorded,
}: StockInUnknownOutcomeProps): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const queryClient = useQueryClient();
  const movements = useRecentMovements(attempt.product.id);
  const panel = useRef<HTMLDivElement>(null);
  // Only movements that were just read can settle the question.
  const checked = movements.isSuccess && !movements.isFetching;

  useEffect(() => panel.current?.focus(), []);

  return (
    <div ref={panel} tabIndex={-1} className="notice notice--warning">
      <div role="alert">
        <p>
          <strong>{t('stock.in.unknown.title')}</strong>
        </p>
        <p>
          {t('stock.in.unknown.message', {
            name: localizedName(attempt.product, language),
            sku: attempt.product.sku,
            quantity: attempt.quantity,
          })}
        </p>
      </div>
      <Button
        loading={movements.isFetching}
        onClick={() =>
          void queryClient.invalidateQueries({
            queryKey: ['stockHistory', 'recent', attempt.product.id],
          })
        }
      >
        {t('stock.in.unknown.check')}
      </Button>
      <RecentMovements productId={attempt.product.id} />
      <div className="row-actions">
        <Button disabled={!checked} onClick={onRecorded}>
          {t('stock.in.unknown.recorded')}
        </Button>
        <Button disabled={!checked} onClick={onNotRecorded}>
          {t('stock.in.unknown.notRecorded')}
        </Button>
      </div>
    </div>
  );
}
