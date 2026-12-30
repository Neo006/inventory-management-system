import { useSearchParams } from 'react-router-dom';

import { useStatusListParams } from '../../../hooks/useStatusListParams';
import { ROLES } from '../userSchema';
import type { UserListParams } from '../types';

/** The shared list parameters of the URL, and the role filter. */
export function useUserListParams() {
  const { params, setSearch, setStatus, setPage } = useStatusListParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const value = searchParams.get('role');
  const role = ROLES.find((known) => known === value);

  const setRole = (next: string): void => {
    setSearchParams((current) => {
      const changed = new URLSearchParams(current);
      if (next) {
        changed.set('role', next);
      } else {
        changed.delete('role');
      }
      changed.delete('page');
      return changed;
    });
  };

  const listParams: UserListParams = { ...params, role };
  return { params: listParams, setSearch, setStatus, setRole, setPage };
}
