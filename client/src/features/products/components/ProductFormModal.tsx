import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type ReactElement } from 'react';
import { useController, useForm, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { TextAreaField, TextField } from '../../../components/shared/formFields';
import { useToast } from '../../../components/shared/toast/toastContext';
import { useFieldError } from '../../../components/shared/useFieldError';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api/apiError';
import { resources } from '../../../lib/i18n';
import { useCreateProduct, useUpdateProduct } from '../hooks/useProducts';
import { productErrorKey, type ProductErrorKey } from '../productErrors';
import { productSchema, type ProductInput, type ProductValues } from '../productSchema';
import type { Product, ProductChanges, ProductCreate } from '../types';
import { ReferenceSelect } from './ReferenceSelect';

interface ProductFormModalProps {
  /** Omitted to create a product. */
  product?: Product | undefined;
  onClose: () => void;
}

/** The inputs of each language. Only the English name is required. */
const LANGUAGE_FIELDS = [
  {
    language: 'en',
    name: 'name',
    nameLabel: 'products.form.nameEn',
    description: 'description',
    descriptionLabel: 'products.form.descriptionEn',
  },
  {
    language: 'hy',
    name: 'nameHy',
    nameLabel: 'products.form.nameHy',
    description: 'descriptionHy',
    descriptionLabel: 'products.form.descriptionHy',
  },
  {
    language: 'ru',
    name: 'nameRu',
    nameLabel: 'products.form.nameRu',
    description: 'descriptionRu',
    descriptionLabel: 'products.form.descriptionRu',
  },
] as const;

const TEXT_FIELDS = [
  ...LANGUAGE_FIELDS.map((group) => group.name),
  ...LANGUAGE_FIELDS.map((group) => group.description),
];

type FieldName = keyof ProductInput;

/** The form field of each field that the server can name. */
const SERVER_FIELDS: ReadonlyMap<string, FieldName> = new Map<string, FieldName>([
  ...TEXT_FIELDS.map((field) => [field, field] as const),
  ['sku', 'sku'],
  ['categoryId', 'category'],
  ['supplierId', 'supplier'],
  ['costPrice', 'costPrice'],
  ['sellingPrice', 'sellingPrice'],
  ['minimumStock', 'minimumStock'],
]);

/** What the inputs hold for a product, or for a new one. */
function formValues(product: Product | undefined): ProductInput {
  return {
    name: product?.name ?? '',
    nameHy: product?.nameHy ?? '',
    nameRu: product?.nameRu ?? '',
    sku: product?.sku ?? '',
    description: product?.description ?? '',
    descriptionHy: product?.descriptionHy ?? '',
    descriptionRu: product?.descriptionRu ?? '',
    category: product?.category ?? null,
    supplier: product?.supplier ?? null,
    costPrice: product?.costPrice ?? '',
    sellingPrice: product?.sellingPrice ?? '',
    minimumStock: String(product?.minimumStock ?? 0),
  };
}

/**
 * Only the fields that differ, so that others' changes to the rest are kept. An unchanged
 * category or supplier is not sent, so a deactivated one stays assigned.
 */
function changedFields(product: Product, values: ProductValues): ProductChanges {
  const before = formValues(product);
  const changes: ProductChanges = Object.fromEntries(
    ([...TEXT_FIELDS, 'sku', 'costPrice', 'sellingPrice'] as const)
      .filter((field) => values[field] !== before[field])
      .map((field) => [field, values[field]]),
  );
  if (values.category.id !== product.category.id) {
    changes.categoryId = values.category.id;
  }
  if ((values.supplier?.id ?? null) !== (product.supplier?.id ?? null)) {
    changes.supplierId = values.supplier?.id ?? null;
  }
  if (values.minimumStock !== product.minimumStock) {
    changes.minimumStock = values.minimumStock;
  }
  return changes;
}

/** A new product leaves out what was not filled in. */
function newProduct(values: ProductValues): ProductCreate {
  const filled = TEXT_FIELDS.filter((field) => values[field] !== '');
  return {
    ...Object.fromEntries(filled.map((field) => [field, values[field]])),
    name: values.name,
    sku: values.sku,
    categoryId: values.category.id,
    ...(values.supplier && { supplierId: values.supplier.id }),
    costPrice: values.costPrice,
    sellingPrice: values.sellingPrice,
    minimumStock: values.minimumStock,
  };
}

function ReferenceField({
  control,
  name,
  label,
  required,
}: {
  control: Control<ProductInput, unknown, ProductValues>;
  name: 'category' | 'supplier';
  label: string;
  required?: boolean;
}): ReactElement {
  const {
    field: { ref, value, onChange, onBlur },
    fieldState,
  } = useController({ control, name });
  const error = useFieldError(fieldState.error?.message);

  return (
    <ReferenceSelect
      ref={ref}
      kind={name === 'category' ? 'categories' : 'suppliers'}
      label={label}
      {...(required && { required })}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      // Only an active one can be newly assigned.
      status="ACTIVE"
      error={error}
    />
  );
}

export function ProductFormModal({
  product,
  onClose,
}: ProductFormModalProps): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const formId = useId();
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const [submitError, setSubmitError] = useState<ProductErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<ProductInput, unknown, ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: formValues(product),
  });

  /** Puts the error at its field if it has one, and otherwise above the form. */
  const showError = (error: unknown): void => {
    if (error instanceof ApiError) {
      if (error.code === 'FORBIDDEN') {
        toast.error(t(productErrorKey(error)));
        onClose();
        return;
      }
      if (error.code === 'DUPLICATE_RESOURCE') {
        setError(
          'sku',
          { message: 'products.errors.duplicateSku' },
          { shouldFocus: true },
        );
        return;
      }
      // Either the product or what was being assigned to it; the code does not say.
      if (error.code === 'RESOURCE_NOT_FOUND') {
        setSubmitError('products.errors.notFound');
        return;
      }
      const fields = error.details
        .map((detail) => SERVER_FIELDS.get(detail.field))
        .filter((field) => field !== undefined);
      if (fields.length > 0) {
        fields.forEach((field) => setError(field, { message: 'errors.invalidValue' }));
        return;
      }
    }
    setSubmitError(productErrorKey(error));
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      if (product) {
        const changes = changedFields(product, values);
        // The server rejects an update without any field.
        if (Object.keys(changes).length > 0) {
          await update.mutateAsync({ id: product.id, changes });
          toast.success(t('products.toast.updated'));
        }
      } else {
        await create.mutateAsync(newProduct(values));
        toast.success(t('products.toast.created'));
      }
      onClose();
    } catch (error) {
      showError(error);
    }
  });

  return (
    <Modal
      title={t(product ? 'products.form.editTitle' : 'products.form.createTitle')}
      dismissible={!isSubmitting}
      onClose={onClose}
      footer={
        <>
          <Button disabled={isSubmitting} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={isSubmitting}>
            {t(product ? 'products.form.save' : 'products.form.create')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate>
        {submitError && (
          <p role="alert" className="form-error">
            {t(submitError)}
          </p>
        )}
        <TextField
          control={control}
          name="sku"
          label={t('products.form.sku')}
          placeholder={t('products.form.skuPlaceholder')}
          required
          autoComplete="off"
          data-autofocus
        />
        <ReferenceField
          control={control}
          name="category"
          label={t('products.form.category')}
          required
        />
        <ReferenceField
          control={control}
          name="supplier"
          label={t('products.form.supplier')}
        />
        <TextField
          control={control}
          name="costPrice"
          label={t('products.form.costPrice')}
          required
          inputMode="decimal"
          autoComplete="off"
        />
        <TextField
          control={control}
          name="sellingPrice"
          label={t('products.form.sellingPrice')}
          required
          inputMode="decimal"
          autoComplete="off"
        />
        <TextField
          control={control}
          name="minimumStock"
          label={t('products.form.minimumStock')}
          inputMode="numeric"
          autoComplete="off"
        />
        <p className="field__hint">{t('products.form.translationHint')}</p>
        {LANGUAGE_FIELDS.map((group) => (
          <fieldset key={group.language} className="form-group">
            {/* Each language is named in itself, as in the language switcher. */}
            <legend lang={group.language}>
              {resources[group.language].translation.language.name}
            </legend>
            <TextField
              control={control}
              name={group.name}
              label={t(group.nameLabel)}
              required={group.language === 'en'}
              lang={group.language}
              autoComplete="off"
            />
            <TextAreaField
              control={control}
              name={group.description}
              label={t(group.descriptionLabel)}
              lang={group.language}
            />
          </fieldset>
        ))}
      </form>
    </Modal>
  );
}
