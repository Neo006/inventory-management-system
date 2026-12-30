import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { TextAreaField, TextField } from '../../../components/shared/formFields';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api/apiError';
import { useCreateSupplier, useUpdateSupplier } from '../hooks/useSuppliers';
import { supplierErrorKey, type SupplierErrorKey } from '../supplierErrors';
import { supplierSchema, type SupplierValues } from '../supplierSchema';
import type { Supplier, SupplierChanges, SupplierCreate } from '../types';

interface SupplierFormModalProps {
  /** Omitted to create a supplier. */
  supplier?: Supplier | undefined;
  onClose: () => void;
}

const FIELDS = [
  'name',
  'contactPerson',
  'email',
  'phone',
  'address',
  'description',
] as const;

type FormErrorKey = SupplierErrorKey | 'suppliers.errors.tooLarge';

/** What the inputs hold for a supplier, or for a new one. */
function formValues(supplier: Supplier | undefined): SupplierValues {
  return {
    name: supplier?.name ?? '',
    contactPerson: supplier?.contactPerson ?? '',
    email: supplier?.email ?? '',
    phone: supplier?.phone ?? '',
    address: supplier?.address ?? '',
    description: supplier?.description ?? '',
  };
}

/** Only the fields that differ, so that others' changes to the rest are kept. */
function changedFields(supplier: Supplier, values: SupplierValues): SupplierChanges {
  const before = formValues(supplier);
  return Object.fromEntries(
    FIELDS.filter((field) => values[field] !== before[field]).map((field) => [
      field,
      values[field],
    ]),
  );
}

/** A new supplier leaves out what was not filled in. */
function newSupplier(values: SupplierValues): SupplierCreate {
  const filled = FIELDS.filter((field) => values[field] !== '');
  return {
    ...Object.fromEntries(filled.map((field) => [field, values[field]])),
    name: values.name,
  };
}

export function SupplierFormModal({
  supplier,
  onClose,
}: SupplierFormModalProps): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const formId = useId();
  const create = useCreateSupplier();
  const update = useUpdateSupplier();
  const [submitError, setSubmitError] = useState<FormErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(supplierSchema),
    defaultValues: formValues(supplier),
  });

  /** Puts the error at its field if it has one, and otherwise above the form. */
  const showError = (error: unknown): void => {
    if (error instanceof ApiError) {
      // Nothing left to edit, or no longer allowed to.
      if (error.code === 'RESOURCE_NOT_FOUND' || error.code === 'FORBIDDEN') {
        toast.error(t(supplierErrorKey(error)));
        onClose();
        return;
      }
      // Address and description have no limit other than that of the whole request.
      if (error.status === 413) {
        setSubmitError('suppliers.errors.tooLarge');
        return;
      }
      const fields = FIELDS.filter((field) =>
        error.details.some((detail) => detail.field === field),
      );
      if (fields.length > 0) {
        fields.forEach((field) => setError(field, { message: 'errors.invalidValue' }));
        return;
      }
    }
    setSubmitError(supplierErrorKey(error));
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      if (supplier) {
        const changes = changedFields(supplier, values);
        // The server rejects an update without any field.
        if (Object.keys(changes).length > 0) {
          await update.mutateAsync({ id: supplier.id, changes });
          toast.success(t('suppliers.toast.updated'));
        }
      } else {
        await create.mutateAsync(newSupplier(values));
        toast.success(t('suppliers.toast.created'));
      }
      onClose();
    } catch (error) {
      showError(error);
    }
  });

  return (
    <Modal
      title={t(supplier ? 'suppliers.form.editTitle' : 'suppliers.form.createTitle')}
      dismissible={!isSubmitting}
      onClose={onClose}
      footer={
        <>
          <Button disabled={isSubmitting} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={isSubmitting}>
            {t(supplier ? 'suppliers.form.save' : 'suppliers.form.create')}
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
          name="name"
          label={t('suppliers.form.name')}
          required
          autoComplete="off"
          data-autofocus
        />
        <TextField
          control={control}
          name="contactPerson"
          label={t('suppliers.form.contactPerson')}
          autoComplete="off"
        />
        <TextField
          control={control}
          name="email"
          label={t('suppliers.form.email')}
          type="email"
          autoComplete="off"
        />
        <TextField
          control={control}
          name="phone"
          label={t('suppliers.form.phone')}
          type="tel"
          autoComplete="off"
        />
        <TextAreaField
          control={control}
          name="address"
          label={t('suppliers.form.address')}
        />
        <TextAreaField
          control={control}
          name="description"
          label={t('suppliers.form.description')}
        />
      </form>
    </Modal>
  );
}
