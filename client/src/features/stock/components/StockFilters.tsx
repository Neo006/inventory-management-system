import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import { MAX_SEARCH_LENGTH, useSearchDraft } from '../../../hooks/useSearchDraft';
import { ReferenceFilter } from '../../products/components/ReferenceFilter';
import type { StockListParams } from '../types';

interface StockFiltersProps {
  params: StockListParams;
  /** Keep it stable, or the typing pause starts again. */
  onSearchChange: (search: string) => void;
  onCategoryChange: (categoryId: string) => void;
}

export function StockFilters({
  params,
  onSearchChange,
  onCategoryChange,
}: StockFiltersProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useSearchDraft(params.search, onSearchChange);

  return (
    <div className="toolbar">
      <Field label={t('stock.balances.search')}>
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
        onChange={onCategoryChange}
      />
    </div>
  );
}
