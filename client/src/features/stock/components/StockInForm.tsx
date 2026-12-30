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
import { getProduct, getSupplier } from '../../products/api/productsApi';
import { ReferenceSelect } from '../../products/components/ReferenceSelect';
import { useProduct } from '../../products/hooks/useProducts';
import type { Product } from '../../products/types';
import { useStockIn } from '../hooks/useStockIn';
import { isOutcomeUnknown, stockErrorKey, type StockErrorKey } from '../stockErrors';
import {
  MAX_QUANTITY,
  stockInSchema,
  type StockInInput,
  type StockInValues,
} from '../stockInSchema';
import { STOCK_IN_REASONS, type StockInCreate } from '../types';
import { ProductSelect } from './ProductSelect';
import { StockInUnknownOutcome } from './StockInUnknownOutcome';

const EMPTY: StockInInput = {
  product: null,
  quantity: '',
  reason: '',
  supplier: null,
  reference: '',
  notes: '',
};

type FieldName = keyof StockInInput;

/** The form field of each field that the server can name. */
const SERVER_FIELDS: ReadonlyMap<string, FieldName> = new Map<string, FieldName>([
  ['productId', 'product'],
  ['quantity', 'quantity'],
  ['reason', 'reason'],
  ['supplierId', 'supplier'],
  ['reference', 'reference'],
  ['notes', 'notes'],
]);

type FormError =
  | StockErrorKey
  | 'errors.invalidValue'
  | 'stock.in.errors.checkFields'
  | 'stock.in.errors.refused';

interface Received {
  product: Product;
  previousStock: number;
  newStock: number;
}

function toCreate(values: StockInValues): StockInCreate {
  return {
    productId: values.product.id,
    quantity: values.quantity,
    reason: values.reason,
    ...(values.supplier && { supplierId: values.supplier.id }),
    ...(values.reference && { reference: values.reference }),
    ...(values.notes && { notes: values.notes }),
  };
}

type FormControl = Control<StockInInput, unknown, StockInValues>;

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

function SupplierField({
  control,
  label,
}: {
  control: FormControl;
  label: string;
}): ReactElement {
  const {
    field: { ref, value, onChange, onBlur },
    fieldState,
  } = useController({ control, name: 'supplier' });
  const error = useFieldError(fieldState.error?.message);

  return (
    <ReferenceSelect
      ref={ref}
      kind="suppliers"
      label={label}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      // Only an active one can be received from.
      status="ACTIVE"
      error={error}
    />
  );
}

/** The balance as it is now, not as it was when the product was picked. */
function CurrentStock({ id }: { id: string }): ReactElement | null {
  const { t } = useTranslation();
  const { data, isError } = useProduct(id);

  return data && !isError ? (
    <p className="field__hint">
      {t('stock.in.currentStock', { quantity: data.quantity })}
    </p>
  ) : null;
}

export function StockInForm(): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const toast = useToast();
  const { api } = useSessionManager();
  const stockIn = useStockIn();
  const [formError, setFormError] = useState<FormError | null>(null);
  const [received, setReceived] = useState<Received | null>(null);
  /** The receipt that may or may not have been recorded. */
  const [unknown, setUnknown] = useState<StockInValues | null>(null);
  const sending = useRef(false);
  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting },
  } = useForm<StockInInput, unknown, StockInValues>({
    resolver: zodResolver(stockInSchema),
    defaultValues: EMPTY,
  });
  const product = useWatch({ control, name: 'product' });
  const reason = useWatch({ control, name: 'reason' });

  /**
   * One error code covers several refusals, so the product and the supplier are read
   * again to find the field at fault. The server's message is not interpreted.
   */
  const explainRefusal = async (values: StockInValues): Promise<void> => {
    const signal = new AbortController().signal;
    /** Null if it is gone, undefined if that could not be found out. */
    const read = <T,>(request: Promise<T>): Promise<T | null | undefined> =>
      request.catch((error: unknown) =>
        error instanceof ApiError && error.status === 404 ? null : undefined,
      );
    const [current, supplier] = await Promise.all([
      read(getProduct(api, values.product.id, signal)),
      values.supplier
        ? read(
            getSupplier(api, values.supplier.id, signal) as Promise<{ status?: string }>,
          )
        : undefined,
    ]);

    const problems: [FieldName, string][] = [];
    if (current === null) {
      problems.push(['product', 'stock.in.errors.productGone']);
    } else if (current?.status === 'INACTIVE') {
      problems.push(['product', 'stock.in.errors.productInactive']);
    }
    if (supplier === null) {
      problems.push(['supplier', 'stock.in.errors.supplierGone']);
    } else if (supplier?.status === 'INACTIVE') {
      problems.push(['supplier', 'stock.in.errors.supplierInactive']);
    }
    if (problems.length === 0 && current) {
      if (values.quantity > MAX_QUANTITY - current.quantity) {
        problems.push(['quantity', 'stock.in.errors.quantityTooLarge']);
      } else if (values.reason === 'INITIAL_STOCK') {
        problems.push(['reason', 'stock.in.errors.initialStockUsed']);
      }
    }

    problems.forEach(([field, message]) => setError(field, { message }));
    setFormError(
      problems.length > 0 ? 'stock.in.errors.checkFields' : 'stock.in.errors.refused',
    );
  };

  const showError = async (error: unknown, values: StockInValues): Promise<void> => {
    if (isOutcomeUnknown(error)) {
      setUnknown(values);
      return;
    }
    const { code, status, details } = error as ApiError;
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
      fields.forEach((field) => setError(field, { message: 'errors.invalidValue' }));
      setFormError('stock.in.errors.checkFields');
      return;
    }
    setFormError(stockErrorKey(error));
  };

  const send = async (values: StockInValues): Promise<void> => {
    // A second submission can start before the form shows that one is under way.
    if (sending.current) {
      return;
    }
    sending.current = true;
    setFormError(null);
    setReceived(null);
    try {
      const result = await stockIn.mutateAsync(toCreate(values));
      if (result) {
        const { previousStock, newStock } = result.movement;
        setReceived({ product: values.product, previousStock, newStock });
        toast.success(t('stock.in.toast.received'));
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
      {received && (
        <div className="notice notice--success" role="status">
          <p>
            {t('stock.in.received', {
              name: localizedName(received.product, language),
              sku: received.product.sku,
              previous: received.previousStock,
              next: received.newStock,
            })}
          </p>
          <Link to={`/products/${received.product.id}`}>{t('stock.in.viewProduct')}</Link>
        </div>
      )}
      <form
        aria-label={t('pages.stockIn')}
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
          <ProductField control={control} label={t('stock.in.form.product')} />
          {product && <CurrentStock id={product.id} />}
          <TextField
            control={control}
            name="quantity"
            label={t('stock.in.form.quantity')}
            required
            inputMode="numeric"
            autoComplete="off"
          />
          <SelectField
            control={control}
            name="reason"
            label={t('stock.in.form.reason')}
            required
            {...(reason === 'INITIAL_STOCK' && {
              hint: t('stock.in.form.initialStockHint'),
            })}
          >
            <option value="">{t('stock.in.form.chooseReason')}</option>
            {STOCK_IN_REASONS.map((item) => (
              <option key={item} value={item}>
                {t(`movements.reason.${item}`)}
              </option>
            ))}
          </SelectField>
          <SupplierField control={control} label={t('stock.in.form.supplier')} />
          <TextField
            control={control}
            name="reference"
            label={t('stock.in.form.reference')}
            autoComplete="off"
          />
          <TextAreaField
            control={control}
            name="notes"
            label={t('stock.in.form.notes')}
          />
        </fieldset>
        <Button
          type="submit"
          variant="primary"
          loading={isSubmitting}
          disabled={!!unknown}
        >
          {t('stock.in.form.submit')}
        </Button>
      </form>
      {unknown && (
        <StockInUnknownOutcome
          attempt={unknown}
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
