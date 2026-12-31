import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import { MAX_SEARCH_LENGTH, useSearchDraft } from '../../../hooks/useSearchDraft';
import type { FilterName } from '../pages/useStockHistoryParams';
import { reasonsFor } from '../reasons';
import type { StockHistoryParams } from '../types';
import { DateFilter } from './DateFilter';
import { UserFilter } from './UserFilter';

interface StockHistoryFiltersProps {
  params: StockHistoryParams;
  /** Keep it stable, or the typing pause starts again. */
  onSearchChange: (search: string) => void;
  onFilterChange: (name: FilterName, value: string) => void;
  showUser: boolean;
  /** Whether the first day is after the last one. */
  invalidRange: boolean;
}

export function StockHistoryFilters({
  params,
  onSearchChange,
  onFilterChange,
  showUser,
  invalidRange,
}: StockHistoryFiltersProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useSearchDraft(params.search, onSearchChange);

  return (
    <div className="toolbar">
      <Field label={t('stockHistory.filters.search')}>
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
      <Field label={t('stockHistory.filters.type')}>
        {(ids) => (
          <Select
            {...ids}
            value={params.type ?? ''}
            onChange={(event) => onFilterChange('type', event.target.value)}
          >
            <option value="">{t('stockHistory.filters.allTypes')}</option>
            <option value="IN">{t('movements.type.IN')}</option>
            <option value="OUT">{t('movements.type.OUT')}</option>
          </Select>
        )}
      </Field>
      <Field label={t('stockHistory.filters.reason')}>
        {(ids) => (
          <Select
            {...ids}
            value={params.reason ?? ''}
            onChange={(event) => onFilterChange('reason', event.target.value)}
          >
            <option value="">{t('stockHistory.filters.allReasons')}</option>
            {reasonsFor(params.type).map((reason) => (
              <option key={reason} value={reason}>
                {t(`movements.reason.${reason}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <DateFilter
        label={t('stockHistory.filters.from')}
        value={params.from ?? ''}
        onChange={(value) => onFilterChange('from', value)}
      />
      <DateFilter
        label={t('stockHistory.filters.to')}
        value={params.to ?? ''}
        onChange={(value) => onFilterChange('to', value)}
        error={invalidRange ? t('stockHistory.filters.invalidRange') : undefined}
      />
      {showUser && (
        <UserFilter id={params.userId} onChange={(id) => onFilterChange('userId', id)} />
      )}
    </div>
  );
}
