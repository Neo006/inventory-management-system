import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Input, Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import { MAX_SEARCH_LENGTH, useSearchDraft } from '../../../hooks/useSearchDraft';
import type { Role } from '../../auth/types';
import { ROLES } from '../userSchema';
import type { UserStatus } from '../types';

interface UserFiltersProps {
  search: string;
  role: Role | undefined;
  status: UserStatus | undefined;
  /** Called once typing pauses. Keep it stable, or the pause starts again. */
  onSearchChange: (search: string) => void;
  onRoleChange: (role: string) => void;
  onStatusChange: (status: string) => void;
}

export function UserFilters({
  search,
  role,
  status,
  onSearchChange,
  onRoleChange,
  onStatusChange,
}: UserFiltersProps): ReactElement {
  const { t } = useTranslation();
  const [draft, setDraft] = useSearchDraft(search, onSearchChange);

  return (
    <div className="toolbar">
      <Field label={t('users.search')}>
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
      <Field label={t('users.roleFilter')}>
        {(ids) => (
          <Select
            {...ids}
            value={role ?? ''}
            onChange={(event) => onRoleChange(event.target.value)}
          >
            <option value="">{t('users.allRoles')}</option>
            {ROLES.map((value) => (
              <option key={value} value={value}>
                {t(`roles.${value}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('users.statusFilter')}>
        {(ids) => (
          <Select
            {...ids}
            value={status ?? ''}
            onChange={(event) => onStatusChange(event.target.value)}
          >
            <option value="">{t('users.allStatuses')}</option>
            <option value="ACTIVE">{t('users.status.ACTIVE')}</option>
            <option value="INACTIVE">{t('users.status.INACTIVE')}</option>
          </Select>
        )}
      </Field>
    </div>
  );
}
