import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import { MAX_SEARCH_LENGTH, useSearchDraft } from '../../../hooks/useSearchDraft';
import { PRODUCT_SORT_FIELDS, type ProductListParams } from '../types';
import { ReferenceFilter } from './ReferenceFilter';

interface ProductFiltersProps {
  params: ProductListParams;
  /** Keep it stable, or the typing pause starts again. */
  onSearchChange: (search: string) => void;
  onChange: (changes: Record<string, string>) => void;
}

export function ProductFilters({
  params,
  onSearchChange,
  onChange,
}: ProductFiltersProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useSearchDraft(params.search, onSearchChange);

  return (
    <div className="toolbar">
      <Field label={t('products.filters.search')}>
        {(ids) => (
          <Input
            {...ids}
            type="search"
            maxLength={MAX_SEARCH_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}
      </Field>
      <ReferenceFilter
        kind="categories"
        label={t('products.filters.category')}
        id={params.categoryId}
        onChange={(categoryId) => onChange({ categoryId })}
      />
      <ReferenceFilter
        kind="suppliers"
        label={t('products.filters.supplier')}
        id={params.supplierId}
        onChange={(supplierId) => onChange({ supplierId })}
      />
      <Field label={t('products.filters.status')}>
        {(ids) => (
          <Select
            {...ids}
            value={params.status ?? ''}
            onChange={(event) => onChange({ status: event.target.value })}
          >
            <option value="">{t('products.filters.allStatuses')}</option>
            <option value="ACTIVE">{t('products.status.ACTIVE')}</option>
            <option value="INACTIVE">{t('products.status.INACTIVE')}</option>
          </Select>
        )}
      </Field>
      <Field label={t('products.filters.sortBy')}>
        {(ids) => (
          <Select
            {...ids}
            value={params.sortBy}
            onChange={(event) => onChange({ sortBy: event.target.value })}
          >
            {PRODUCT_SORT_FIELDS.map((field) => (
              <option key={field} value={field}>
                {t(`products.sort.${field}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('products.filters.sortOrder')}>
        {(ids) => (
          <Select
            {...ids}
            value={params.sortOrder}
            onChange={(event) => onChange({ sortOrder: event.target.value })}
          >
            <option value="asc">{t('products.sort.asc')}</option>
            <option value="desc">{t('products.sort.desc')}</option>
          </Select>
        )}
      </Field>
    </div>
  );
}
