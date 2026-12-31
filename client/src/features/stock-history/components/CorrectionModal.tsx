import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState, type MutableRefObject, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { FormDialog } from '../../../components/shared/FormDialog';
import { SelectField, TextAreaField } from '../../../components/shared/formFields';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { ApiError } from '../../../lib/api/apiError';
import { formatDateTime } from '../../../lib/dates';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useSessionManager } from '../../auth/session/sessionContext';
import { getProduct } from '../../products/api/productsApi';
import { useProduct } from '../../products/hooks/useProducts';
import {
  isOutcomeUnknown,
  stockErrorKey,
  type StockErrorKey,
} from '../../stock/stockErrors';
import { MAX_QUANTITY } from '../../stock/stockFields';
import {
  correctionReasons,
  correctionSchema,
  type CorrectionInput,
  type CorrectionValues,
} from '../correctionSchema';
import { useCreateCorrection } from '../hooks/useCreateCorrection';
import { useStockMovement } from '../hooks/useStockHistory';
import { useMovementLabel } from '../movementLabel';
import type { MovementType, StockMovementDetails } from '../types';

type FormError =
  | StockErrorKey
  | `stockHistory.correction.errors.${
      | 'insufficientStock'
      | 'tooLarge'
      | 'productInactive'
      | 'productGone'
      | 'checkFields'
      | 'refused'}`;

/** The answer to "was it recorded?" after a request whose outcome never arrived. */
type Unknown = 'absent' | 'unchecked';

interface CorrectionModalProps {
  /** The movement to correct. */
  movement: StockMovementDetails;
  /** The movements whose correction request got no answer, kept while details are open. */
  unanswered: MutableRefObject<Set<string>>;
  /** The movement now has a correction, whoever made it. */
  onCorrected: (correctionId: string) => void;
  onClose: () => void;
}

/** Reverses a movement in full, for an Admin. */
export function CorrectionModal({
  movement,
  unanswered,
  onCorrected,
  onClose,
}: CorrectionModalProps): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const toast = useToast();
  const movementLabel = useMovementLabel();
  const { api } = useSessionManager();
  const correction = useCreateCorrection(movement.id);
  const details = useStockMovement(movement.id);
  const product = useProduct(movement.product.id);
  const type: MovementType = movement.type === 'IN' ? 'OUT' : 'IN';
  const [formError, setFormError] = useState<FormError | null>(null);
  const [unknown, setUnknown] = useState<Unknown | null>(null);
  const sending = useRef(false);
  // Not the form's `isSubmitting`, which an ignored second submission would clear.
  const [pending, setPending] = useState(false);
  const { control, handleSubmit, setError } = useForm<
    CorrectionInput,
    unknown,
    CorrectionValues
  >({
    resolver: zodResolver(correctionSchema(type)),
    defaultValues: { reason: '', notes: '' },
  });

  const gone = product.error instanceof ApiError && product.error.status === 404;
  const inactive = product.data?.status === 'INACTIVE';
  const current = gone ? undefined : product.data?.quantity;
  const next =
    current === undefined
      ? undefined
      : current + (type === 'IN' ? movement.quantity : -movement.quantity);
  const fits = next !== undefined && next >= 0 && next <= MAX_QUANTITY;
  // A refusal for the state of the product already says what the warning would.
  const refusedForProduct =
    formError === 'stockHistory.correction.errors.productGone' ||
    formError === 'stockHistory.correction.errors.productInactive';

  const recorded = (correctionId: string): void => {
    // After a request without an answer, the correction may well be the user's own.
    if (unanswered.current.has(movement.id)) {
      toast.success(t('stockHistory.correction.recorded'));
    } else {
      toast.error(t('stockHistory.correction.alreadyCorrected'));
    }
    onCorrected(correctionId);
  };

  /**
   * Reads the movement again, and leaves the form if that settles the matter. Returns
   * whether it did, or null if the movement could not be read.
   */
  const settle = async (): Promise<boolean | null> => {
    const { data, error } = await details.refetch();
    if (error instanceof ApiError && error.status === 404) {
      toast.error(t('stockHistory.details.notFound'));
      onClose();
      return true;
    }
    if (error || !data) return null;
    if (data.correctedByMovementId) {
      recorded(data.correctedByMovementId);
      return true;
    }
    return false;
  };

  const checkOutcome = async (): Promise<void> => {
    const settled = await settle();
    if (settled !== true) setUnknown(settled === false ? 'absent' : 'unchecked');
  };

  /** One code covers several refusals, so what they depend on is read again. */
  const explainRefusal = async (): Promise<void> => {
    if (await settle()) return;
    try {
      const signal = new AbortController().signal;
      const latest = await getProduct(api, movement.product.id, signal);
      if (latest.status === 'INACTIVE') {
        setFormError('stockHistory.correction.errors.productInactive');
        return;
      }
      if (type === 'IN' && latest.quantity > MAX_QUANTITY - movement.quantity) {
        setFormError('stockHistory.correction.errors.tooLarge');
        return;
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setFormError('stockHistory.correction.errors.productGone');
        return;
      }
    }
    setFormError('stockHistory.correction.errors.refused');
  };

  const showError = async (error: unknown): Promise<void> => {
    if (isOutcomeUnknown(error)) {
      unanswered.current.add(movement.id);
      await checkOutcome();
      return;
    }
    const { code, status, details: fields } = error as ApiError;
    if (status === 403) {
      toast.error(t(stockErrorKey(error)));
      onClose();
    } else if (code === 'INSUFFICIENT_STOCK') {
      setFormError('stockHistory.correction.errors.insufficientStock');
    } else if (code === 'INVALID_OPERATION' || code === 'RESOURCE_NOT_FOUND') {
      await explainRefusal();
    } else {
      const named = (['reason', 'notes'] as const).filter((name) =>
        fields.some((detail) => detail.field === name),
      );
      named.forEach((name) => setError(name, { message: 'errors.invalidValue' }));
      setFormError(
        named.length > 0
          ? 'stockHistory.correction.errors.checkFields'
          : stockErrorKey(error),
      );
    }
  };

  const send = async ({ reason, notes }: CorrectionValues): Promise<void> => {
    // A second submission can start before the form shows that one is under way.
    // Nor before an unanswered request has been looked into.
    if (sending.current || unknown === 'unchecked') return;
    sending.current = true;
    setPending(true);
    setFormError(null);
    setUnknown(null);
    try {
      const result = await correction.mutateAsync({ reason, ...(notes && { notes }) });
      if (!result) {
        onClose();
        return;
      }
      const { id, previousStock, newStock } = result.movement;
      toast.success(
        t('stockHistory.correction.done', { previous: previousStock, next: newStock }),
      );
      onCorrected(id);
    } catch (error) {
      await showError(error);
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  const facts: [string, string][] = [
    [
      t('stockHistory.columns.product'),
      `${localizedName(movement.product, language)} (${movement.product.sku})`,
    ],
    [t('stockHistory.correction.original'), movementLabel(movement)],
    [t('movements.columns.date'), formatDateTime(movement.createdAt, language)],
    [
      t('stockHistory.correction.reversal'),
      movementLabel({
        type,
        quantity: movement.quantity,
        correctsMovementId: movement.id,
      }),
    ],
  ];
  if (current !== undefined) {
    facts.push([t('stockHistory.correction.currentStock'), String(current)]);
  }
  if (fits) {
    facts.push([t('stockHistory.correction.resultingStock'), String(next)]);
  }

  return (
    <FormDialog
      title={t('stockHistory.correction.title')}
      submitLabel={t('stockHistory.correction.submit')}
      pending={pending}
      submitDisabled={unknown === 'unchecked' || gone || inactive}
      error={formError && t(formError)}
      onSubmit={(event) => void handleSubmit(send)(event)}
      onClose={onClose}
    >
      <p>{t('stockHistory.correction.explanation')}</p>
      <dl className="facts">
        {facts.map(([term, value]) => (
          <div key={term} className="facts__item">
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {(gone || inactive) && !refusedForProduct && (
        <p className="notice notice--warning">
          {t(
            gone
              ? 'stockHistory.correction.deletedProduct'
              : 'stockHistory.correction.inactiveProduct',
          )}
        </p>
      )}
      {/* A warning only: what is on screen may be out of date, and the server decides. */}
      {next !== undefined && !fits && (
        <p className="notice notice--warning">
          {t(
            next < 0
              ? 'stockHistory.correction.warnings.insufficientStock'
              : 'stockHistory.correction.warnings.tooLarge',
          )}
        </p>
      )}
      {unknown && (
        <div className="notice notice--warning" role="alert">
          <p>{t(`stockHistory.correction.unknown.${unknown}`)}</p>
          {unknown === 'unchecked' && (
            <Button loading={details.isFetching} onClick={() => void checkOutcome()}>
              {t('stock.unknown.check')}
            </Button>
          )}
        </div>
      )}
      <fieldset
        className="stock-form__fields"
        disabled={pending || unknown === 'unchecked'}
      >
        <SelectField
          control={control}
          name="reason"
          label={t('stockHistory.correction.reason')}
          required
        >
          <option value="">{t('stockHistory.correction.chooseReason')}</option>
          {correctionReasons(type).map((item) => (
            <option key={item} value={item}>
              {t(`movements.reason.${item}`)}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          control={control}
          name="notes"
          label={t('stockHistory.correction.notes')}
        />
      </fieldset>
    </FormDialog>
  );
}
