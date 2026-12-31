import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '../../../components/shared/states';
import { Button } from '../../../components/ui/Button';
import { ApiError } from '../../../lib/api/apiError';
import { useProduct } from '../../products/hooks/useProducts';
import { stockErrorKey } from '../../stock/stockErrors';

interface CorrectionActionProps {
  productId: string;
  /** While the movement is being read again. */
  busy: boolean;
  onStart: () => void;
}

/** The way to the correction form, if the product still allows one. */
export function CorrectionAction({
  productId,
  busy,
  onStart,
}: CorrectionActionProps): ReactElement {
  const { t } = useTranslation();
  const hintId = useId();
  // Movement details do not say what state the product is in.
  const product = useProduct(productId);

  if (product.error instanceof ApiError && product.error.status === 404) {
    return <p className="field__hint">{t('stockHistory.correction.deletedProduct')}</p>;
  }
  if (product.isError) {
    return (
      <ErrorState
        message={t(stockErrorKey(product.error))}
        onRetry={() => void product.refetch()}
      />
    );
  }
  const inactive = product.data?.status === 'INACTIVE';

  return (
    <>
      {/* Stays focusable while waiting, for the focus to return to. */}
      <Button
        loading={busy || !product.data}
        disabled={inactive}
        aria-describedby={inactive ? hintId : undefined}
        onClick={onStart}
      >
        {t('stockHistory.correction.open')}
      </Button>
      {inactive && (
        <p id={hintId} className="field__hint">
          {t('stockHistory.correction.inactiveProduct')}
        </p>
      )}
    </>
  );
}
