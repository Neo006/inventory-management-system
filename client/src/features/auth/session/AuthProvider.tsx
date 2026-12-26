import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactElement, type ReactNode } from 'react';

import { SessionContext } from './sessionContext';
import type { SessionManager } from './sessionManager';

interface AuthProviderProps {
  session: SessionManager;
  children: ReactNode;
}

export function AuthProvider({ session, children }: AuthProviderProps): ReactElement {
  const queryClient = useQueryClient();

  useEffect(() => {
    const offUser = session.onUserChange(() => queryClient.clear());
    const offRole = session.onRoleChange(() => void queryClient.invalidateQueries());
    const stop = session.start();
    return () => {
      stop();
      offUser();
      offRole();
    };
  }, [session, queryClient]);

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
