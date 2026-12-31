import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { SearchableSelect } from '../../../components/shared/SearchableSelect';
import { useSessionManager } from '../../auth/session/sessionContext';
import { getUser, getUsers } from '../../users/api/usersApi';
import type { User } from '../../users/types';
import { fullName } from '../../users/userName';

const userKey = (id: string | undefined) => ['users', 'detail', id] as const;

/** Names may repeat, so the email tells the users apart. */
const option = (user: User) => ({
  value: user.id,
  label: `${fullName(user)} (${user.email})`,
});

/** For an Admin only, who alone can list users. The URL holds the id. */
export function UserFilter({
  id,
  onChange,
}: {
  id: string | undefined;
  onChange: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { api } = useSessionManager();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState<string | null>(null);

  const selected = useQuery({
    queryKey: userKey(id),
    queryFn: ({ signal }) => getUser(api, id!, signal),
    enabled: id !== undefined,
    networkMode: 'always',
  });
  // Inactive users too: their movements remain.
  const list = useQuery({
    queryKey: ['users', 'options', search],
    queryFn: ({ signal }) =>
      getUsers(
        api,
        { page: 1, search: search ?? '', status: undefined, role: undefined },
        signal,
      ),
    enabled: search !== null,
    networkMode: 'always',
  });
  const found = list.data?.items ?? [];

  let value = null;
  if (id !== undefined) {
    // Shown even without a name, so that the filter can be seen and cleared.
    value = selected.data
      ? option(selected.data)
      : {
          value: id,
          label: t(
            selected.isError ? 'stockHistory.filters.unknownUser' : 'common.loading',
          ),
        };
  }

  return (
    <SearchableSelect
      label={t('stockHistory.filters.user')}
      value={value}
      options={found.map(option)}
      onSearch={(term) => {
        // The same term again after a failure would otherwise not be asked again.
        if (term === search && list.isError) {
          void list.refetch();
        }
        setSearch(term);
      }}
      onChange={(chosen) => {
        const user = found.find((item) => item.id === chosen?.value);
        // Already known, so it need not be looked up again.
        if (user) {
          queryClient.setQueryData(userKey(user.id), user);
        }
        onChange(user?.id ?? '');
      }}
      loading={list.isFetching}
      failed={list.isError}
      hasMore={(list.data?.pagination.totalItems ?? 0) > found.length}
    />
  );
}
