import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { RecentMovements } from '../../stock-history/components/RecentMovements';
import { useRecentMovements } from '../../stock-history/hooks/useRecentMovements';

interface StockUnknownOutcomeProps {
  productId: string;
  /** Translated, and specific to the operation. */
  title: string;
  message: string;
  onNotRecorded: () => void;
  onRecorded: () => void;
}

/**
 * For a stock operation whose answer never arrived. The user looks at the product's
 * movements and says what happened; until then the form cannot be sent again.
 */
export function StockUnknownOutcome({
  productId,
  title,
  message,
  onNotRecorded,
  onRecorded,
}: StockUnknownOutcomeProps): ReactElement {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const movements = useRecentMovements(productId);
  const panel = useRef<HTMLDivElement>(null);
  // Only movements that were just read can settle the question.
  const checked = movements.isSuccess && !movements.isFetching;

  useEffect(() => panel.current?.focus(), []);

  return (
    <div ref={panel} tabIndex={-1} className="notice notice--warning">
      <div role="alert">
        <p>
          <strong>{title}</strong>
        </p>
        <p>{message}</p>
      </div>
      <Button
        loading={movements.isFetching}
        onClick={() =>
          void queryClient.invalidateQueries({
            queryKey: ['stockHistory', 'recent', productId],
          })
        }
      >
        {t('stock.unknown.check')}
      </Button>
      <RecentMovements productId={productId} />
      <div className="row-actions">
        <Button disabled={!checked} onClick={onRecorded}>
          {t('stock.unknown.recorded')}
        </Button>
        <Button disabled={!checked} onClick={onNotRecorded}>
          {t('stock.unknown.notRecorded')}
        </Button>
      </div>
    </div>
  );
}
