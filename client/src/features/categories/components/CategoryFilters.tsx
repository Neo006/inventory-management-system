import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import type { CategoryStatus } from '../types';

export const SEARCH_DEBOUNCE_MS = 300;
export const MAX_SEARCH_LENGTH = 255;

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
  const [draft, setDraft] = useState(search);
  const [seen, setSeen] = useState(search);

  // The search can change from outside, for example with the Back button.
  if (search !== seen) {
    setSeen(search);
    if (search !== draft.trim()) {
      setDraft(search);
    }
  }

  useEffect(() => {
    if (draft.trim() === search) {
      return;
    }
    const timer = setTimeout(() => onSearchChange(draft.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, search, onSearchChange]);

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
