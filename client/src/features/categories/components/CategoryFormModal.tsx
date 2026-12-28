import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { TextAreaField, TextField } from '../../../components/shared/formFields';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../lib/api/apiError';
import { resources } from '../../../lib/i18n';
import { categoryErrorKey, type CategoryErrorKey } from '../categoryErrors';
import { categorySchema, type CategoryValues } from '../categorySchema';
import { useCreateCategory, useUpdateCategory } from '../hooks/useCategories';
import type { Category, CategoryChanges, CategoryCreate } from '../types';

interface CategoryFormModalProps {
  /** Omitted to create a category. */
  category?: Category | undefined;
  onClose: () => void;
}

/** The inputs of each language. Only the English name is required. */
const LANGUAGE_FIELDS = [
  {
    language: 'en',
    name: 'name',
    nameLabel: 'categories.form.nameEn',
    description: 'description',
    descriptionLabel: 'categories.form.descriptionEn',
  },
  {
    language: 'hy',
    name: 'nameHy',
    nameLabel: 'categories.form.nameHy',
    description: 'descriptionHy',
    descriptionLabel: 'categories.form.descriptionHy',
  },
  {
    language: 'ru',
    name: 'nameRu',
    nameLabel: 'categories.form.nameRu',
    description: 'descriptionRu',
    descriptionLabel: 'categories.form.descriptionRu',
  },
] as const;

const NAME_FIELDS = LANGUAGE_FIELDS.map((group) => group.name);
const FIELDS = [...NAME_FIELDS, ...LANGUAGE_FIELDS.map((group) => group.description)];

type FormErrorKey = CategoryErrorKey | 'categories.errors.descriptionTooLong';

/** What the inputs hold for a category, or for a new one. */
function formValues(category: Category | undefined): CategoryValues {
  return {
    name: category?.name ?? '',
    nameHy: category?.nameHy ?? '',
    nameRu: category?.nameRu ?? '',
    description: category?.description ?? '',
    descriptionHy: category?.descriptionHy ?? '',
    descriptionRu: category?.descriptionRu ?? '',
  };
}

/** Only the fields that differ, so that others' changes to the rest are kept. */
function changedFields(category: Category, values: CategoryValues): CategoryChanges {
  const before = formValues(category);
  return Object.fromEntries(
    FIELDS.filter((field) => values[field] !== before[field]).map((field) => [
      field,
      values[field],
    ]),
  );
}

/** A new category leaves out what was not filled in. */
function newCategory(values: CategoryValues): CategoryCreate {
  const filled = FIELDS.filter((field) => values[field] !== '');
  return {
    ...Object.fromEntries(filled.map((field) => [field, values[field]])),
    name: values.name,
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
  const [submitError, setSubmitError] = useState<FormErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(categorySchema),
    defaultValues: formValues(category),
  });

  /** Puts the error at its field if it has one, and otherwise above the form. */
  const showError = (error: unknown, values: CategoryValues): void => {
    if (error instanceof ApiError) {
      // Nothing left to edit, or no longer allowed to.
      if (error.code === 'RESOURCE_NOT_FOUND' || error.code === 'FORBIDDEN') {
        toast.error(t(categoryErrorKey(error)));
        onClose();
        return;
      }
      if (error.code === 'DUPLICATE_RESOURCE') {
        const field =
          NAME_FIELDS.find((name) =>
            error.details.some((detail) => detail.field === name),
          ) ?? 'name';
        // An empty translation is taken through the English name shown in its place.
        const message =
          values[field] === ''
            ? 'categories.errors.duplicateFallback'
            : 'categories.errors.duplicate';
        setError(field, { message }, { shouldFocus: true });
        return;
      }
      // Descriptions have no length limit other than that of the whole request.
      if (error.status === 413) {
        setSubmitError('categories.errors.descriptionTooLong');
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
        await create.mutateAsync(newCategory(values));
        toast.success(t('categories.toast.created'));
      }
      onClose();
    } catch (error) {
      showError(error, values);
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
        <p className="field__hint">{t('categories.form.translationHint')}</p>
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
              data-autofocus={group.language === 'en' || undefined}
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
