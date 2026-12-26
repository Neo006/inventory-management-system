import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { TextAreaField, TextField } from '../../../components/shared/formFields';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api/apiError';
import { categoryErrorKey, type CategoryErrorKey } from '../categoryErrors';
import { categorySchema, type CategoryValues } from '../categorySchema';
import { useCreateCategory, useUpdateCategory } from '../hooks/useCategories';
import type { Category, CategoryChanges } from '../types';

interface CategoryFormModalProps {
  /** Omitted to create a category. */
  category?: Category | undefined;
  onClose: () => void;
}

/** Only the fields that differ, so that others' changes to the rest are kept. */
function changedFields(category: Category, values: CategoryValues): CategoryChanges {
  return {
    ...(values.name !== category.name && { name: values.name }),
    ...(values.description !== (category.description ?? '') && {
      description: values.description,
    }),
  };
}

export function CategoryFormModal({
  category,
  onClose,
}: CategoryFormModalProps): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const formId = useId();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const [submitError, setSubmitError] = useState<CategoryErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: category?.name ?? '',
      description: category?.description ?? '',
    },
  });

  /** Puts the error at its field if it has one, and otherwise above the form. */
  const showError = (error: unknown): void => {
    if (error instanceof ApiError) {
      // Nothing left to edit, or no longer allowed to.
      if (error.code === 'RESOURCE_NOT_FOUND' || error.code === 'FORBIDDEN') {
        toast.error(t(categoryErrorKey(error)));
        onClose();
        return;
      }
      if (error.code === 'DUPLICATE_RESOURCE') {
        setError(
          'name',
          { message: 'categories.errors.duplicate' },
          { shouldFocus: true },
        );
        return;
      }
      // The description has no length limit other than that of the request.
      if (error.status === 413) {
        setError(
          'description',
          { message: 'categories.errors.descriptionTooLong' },
          { shouldFocus: true },
        );
        return;
      }
      const fields = (['name', 'description'] as const).filter((field) =>
        error.details.some((detail) => detail.field === field),
      );
      if (fields.length > 0) {
        fields.forEach((field) => setError(field, { message: 'errors.invalidValue' }));
        return;
      }
    }
    setSubmitError(categoryErrorKey(error));
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      if (category) {
        const changes = changedFields(category, values);
        // The server rejects an update without any field.
        if (Object.keys(changes).length > 0) {
          await update.mutateAsync({ id: category.id, changes });
          toast.success(t('categories.toast.updated'));
        }
      } else {
        const { name, description } = values;
        await create.mutateAsync({ name, ...(description && { description }) });
        toast.success(t('categories.toast.created'));
      }
      onClose();
    } catch (error) {
      showError(error);
    }
  });

  return (
    <Modal
      title={t(category ? 'categories.form.editTitle' : 'categories.form.createTitle')}
      dismissible={!isSubmitting}
      onClose={onClose}
      footer={
        <>
          <Button disabled={isSubmitting} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={isSubmitting}>
            {t(category ? 'categories.form.save' : 'categories.form.create')}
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
          label={t('categories.form.name')}
          autoComplete="off"
          data-autofocus
        />
        <TextAreaField
          control={control}
          name="description"
          label={t('categories.form.description')}
        />
      </form>
    </Modal>
  );
}
