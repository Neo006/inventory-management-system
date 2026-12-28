import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import { MAX_SEARCH_LENGTH, useSearchDraft } from '../../../hooks/useSearchDraft';
import type { CategoryStatus } from '../types';

interface CategoryFiltersProps {
  search: string;
  status: CategoryStatus | undefined;
  /** Called once typing pauses. Keep it stable, or the pause starts again. */
  onSearchChange: (search: string) => void;
  onStatusChange: (status: string) => void;
}

export function CategoryFilters({
  search,
  status,
  onSearchChange,
  onStatusChange,
}: CategoryFiltersProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useSearchDraft(search, onSearchChange);

  return (
    <div className="toolbar">
      <Field label={t('categories.search')}>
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
      <Field label={t('categories.statusFilter')}>
        {(ids) => (
          <Select
            {...ids}
            value={status ?? ''}
            onChange={(event) => onStatusChange(event.target.value)}
          >
            <option value="">{t('categories.allStatuses')}</option>
            <option value="ACTIVE">{t('categories.status.ACTIVE')}</option>
            <option value="INACTIVE">{t('categories.status.INACTIVE')}</option>
          </Select>
        )}
      </Field>
    </div>
  );
}
