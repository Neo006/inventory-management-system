import { createContext, useContext, useSyncExternalStore } from 'react';

import type { SessionManager, SessionSnapshot } from './sessionManager';

export const SessionContext = createContext<SessionManager | null>(null);

export function useSessionManager(): SessionManager {
  const manager = useContext(SessionContext);
  if (!manager) {
    throw new Error('AuthProvider is missing');
  }
  return manager;
}

export function useSession(): SessionSnapshot {
  const manager = useSessionManager();
  return useSyncExternalStore(manager.subscribe, manager.getSnapshot);
}
