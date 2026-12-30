import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import { MAX_SEARCH_LENGTH, useSearchDraft } from '../../../hooks/useSearchDraft';
import type { SupplierStatus } from '../types';

interface SupplierFiltersProps {
  search: string;
  status: SupplierStatus | undefined;
  /** Called once typing pauses. Keep it stable, or the pause starts again. */
  onSearchChange: (search: string) => void;
  onStatusChange: (status: string) => void;
}

export function SupplierFilters({
  search,
  status,
  onSearchChange,
  onStatusChange,
}: SupplierFiltersProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useSearchDraft(search, onSearchChange);

  return (
    <div className="toolbar">
      <Field label={t('suppliers.search')}>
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
      <Field label={t('suppliers.statusFilter')}>
        {(ids) => (
          <Select
            {...ids}
            value={status ?? ''}
            onChange={(event) => onStatusChange(event.target.value)}
          >
            <option value="">{t('suppliers.allStatuses')}</option>
            <option value="ACTIVE">{t('suppliers.status.ACTIVE')}</option>
            <option value="INACTIVE">{t('suppliers.status.INACTIVE')}</option>
          </Select>
        )}
      </Field>
    </div>
  );
}
