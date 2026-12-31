import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState, type ReactElement } from 'react';
import { useController, useForm, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import {
  SelectField,
  TextAreaField,
  TextField,
} from '../../../components/shared/formFields';
import { useToast } from '../../../components/shared/toast/toastContext';
import { useFieldError } from '../../../components/shared/useFieldError';
import { Button } from '../../../components/ui/Button';
import { ApiError } from '../../../lib/api/apiError';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useSessionManager } from '../../auth/session/sessionContext';
import { getProduct } from '../../products/api/productsApi';
import type { Product } from '../../products/types';
import { useStockOut } from '../hooks/useStockOut';
import { isOutcomeUnknown, stockErrorKey, type StockErrorKey } from '../stockErrors';
import {
  stockOutSchema,
  type StockOutInput,
  type StockOutValues,
} from '../stockOutSchema';
import { STOCK_OUT_REASONS, type StockOutCreate } from '../types';
import { CurrentStock } from './CurrentStock';
import { ProductSelect } from './ProductSelect';
import { StockUnknownOutcome } from './StockUnknownOutcome';

const EMPTY: StockOutInput = {
  product: null,
  quantity: '',
  reason: '',
  reference: '',
  notes: '',
};

type FieldName = keyof StockOutInput;

/** The form field of each field that the server can name. */
const SERVER_FIELDS: ReadonlyMap<string, FieldName> = new Map<string, FieldName>([
  ['productId', 'product'],
  ['quantity', 'quantity'],
  ['reason', 'reason'],
  ['reference', 'reference'],
  ['notes', 'notes'],
]);

type FormError =
  | StockErrorKey
  | 'errors.invalidValue'
  | 'stock.out.errors.checkFields'
  | 'stock.out.errors.refused';

interface Issued {
  product: Product;
  previousStock: number;
  newStock: number;
}

function toCreate(values: StockOutValues): StockOutCreate {
  return {
    productId: values.product.id,
    quantity: values.quantity,
    reason: values.reason,
    ...(values.reference && { reference: values.reference }),
    ...(values.notes && { notes: values.notes }),
  };
}

type FormControl = Control<StockOutInput, unknown, StockOutValues>;

function ProductField({
  control,
  label,
}: {
  control: FormControl;
  label: string;
}): ReactElement {
  const {
    field: { ref, value, onChange, onBlur },
    fieldState,
  } = useController({ control, name: 'product' });
  const error = useFieldError(fieldState.error?.message);

  return (
    <ProductSelect
      ref={ref}
      label={label}
      required
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      error={error}
    />
  );
}

export function StockOutForm(): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const toast = useToast();
  const { api } = useSessionManager();
  const stockOut = useStockOut();
  const [formError, setFormError] = useState<FormError | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  /** The issue that may or may not have been recorded. */
  const [unknown, setUnknown] = useState<StockOutValues | null>(null);
  const sending = useRef(false);
  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting },
  } = useForm<StockOutInput, unknown, StockOutValues>({
    resolver: zodResolver(stockOutSchema),
    defaultValues: EMPTY,
  });
  const product = useWatch({ control, name: 'product' });

  const markFields = (fields: FieldName[], message: string): void => {
    fields.forEach((field) => setError(field, { message }));
    setFormError('stock.out.errors.checkFields');
  };

  /**
   * One error code covers several refusals, so the product is read again to see whether
   * it is at fault. The server's message is not interpreted.
   */
  const explainRefusal = async (values: StockOutValues): Promise<void> => {
    try {
      const signal = new AbortController().signal;
      const current = await getProduct(api, values.product.id, signal);
      if (current.status === 'INACTIVE') {
        markFields(['product'], 'stock.out.errors.productInactive');
        return;
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        markFields(['product'], 'stock.out.errors.productGone');
        return;
      }
    }
    setFormError('stock.out.errors.refused');
  };

  const showError = async (error: unknown, values: StockOutValues): Promise<void> => {
    if (isOutcomeUnknown(error)) {
      setUnknown(values);
      return;
    }
    const { code, status, details } = error as ApiError;
    if (code === 'INSUFFICIENT_STOCK') {
      markFields(['quantity'], 'stock.out.errors.insufficientStock');
      return;
    }
    if (code === 'INVALID_OPERATION' || code === 'RESOURCE_NOT_FOUND') {
      await explainRefusal(values);
      return;
    }
    if (status === 401) {
      setFormError('errors.generic');
      return;
    }
    const fields = details
      .map((detail) => SERVER_FIELDS.get(detail.field))
      .filter((field) => field !== undefined);
    if (fields.length > 0) {
      markFields(fields, 'errors.invalidValue');
      return;
    }
    setFormError(stockErrorKey(error));
  };

  const send = async (values: StockOutValues): Promise<void> => {
    // A second submission can start before the form shows that one is under way.
    if (sending.current) {
      return;
    }
    sending.current = true;
    setFormError(null);
    setIssued(null);
    try {
      const result = await stockOut.mutateAsync(toCreate(values));
      if (result) {
        const { previousStock, newStock } = result.movement;
        setIssued({ product: values.product, previousStock, newStock });
        toast.success(t('stock.out.toast.issued'));
        reset(EMPTY);
      }
    } catch (error) {
      await showError(error, values);
    } finally {
      sending.current = false;
    }
  };

  return (
    <div className="stock-form">
      {issued && (
        <div className="notice notice--success" role="status">
          <p>
            {t('stock.out.issued', {
              name: localizedName(issued.product, language),
              sku: issued.product.sku,
              previous: issued.previousStock,
              next: issued.newStock,
            })}
          </p>
          <Link to={`/products/${issued.product.id}`}>{t('stock.out.viewProduct')}</Link>
        </div>
      )}
      <form
        aria-label={t('pages.stockOut')}
        onSubmit={(event) => void handleSubmit(send)(event)}
        noValidate
      >
        {formError && (
          <p role="alert" className="form-error">
            {t(formError)}
          </p>
        )}
        {/* Kept as entered, but not editable, until the outcome is settled. */}
        <fieldset className="stock-form__fields" disabled={isSubmitting || !!unknown}>
          <ProductField control={control} label={t('stock.out.form.product')} />
          {product && <CurrentStock id={product.id} />}
          <TextField
            control={control}
            name="quantity"
            label={t('stock.out.form.quantity')}
            required
            inputMode="numeric"
            autoComplete="off"
          />
          <SelectField
            control={control}
            name="reason"
            label={t('stock.out.form.reason')}
            required
          >
            <option value="">{t('stock.out.form.chooseReason')}</option>
            {STOCK_OUT_REASONS.map((item) => (
              <option key={item} value={item}>
                {t(`movements.reason.${item}`)}
              </option>
            ))}
          </SelectField>
          <TextField
            control={control}
            name="reference"
            label={t('stock.out.form.reference')}
            autoComplete="off"
          />
          <TextAreaField
            control={control}
            name="notes"
            label={t('stock.out.form.notes')}
          />
        </fieldset>
        <Button
          type="submit"
          variant="primary"
          loading={isSubmitting}
          disabled={!!unknown}
        >
          {t('stock.out.form.submit')}
        </Button>
      </form>
      {unknown && (
        <StockUnknownOutcome
          productId={unknown.product.id}
          title={t('stock.out.unknown.title')}
          message={t('stock.out.unknown.message', {
            name: localizedName(unknown.product, language),
            sku: unknown.product.sku,
            quantity: unknown.quantity,
          })}
          onNotRecorded={() => setUnknown(null)}
          onRecorded={() => {
            setUnknown(null);
            reset(EMPTY);
          }}
        />
      )}
    </div>
  );
}
