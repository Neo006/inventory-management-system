import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { useSession, useSessionManager } from '../session/sessionContext';

/** Stands in for the header until the application layout exists. */
export function SessionBar(): ReactElement | null {
  const { t } = useTranslation();
  const manager = useSessionManager();
  const session = useSession();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  if (session.status !== 'authenticated') {
    return null;
  }

  const logout = async (): Promise<void> => {
    setPending(true);
    setFailed(false);
    try {
      await manager.logout();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <header>
      <span>
        {session.user.firstName} {session.user.lastName}
      </span>
      <button type="button" disabled={pending} onClick={() => void logout()}>
        {t('session.logout')}
      </button>
      {failed && <p role="alert">{t('session.logoutFailed')}</p>}
      {!session.canRefresh && <p role="status">{t('session.cannotRefresh')}</p>}
    </header>
  );
}
