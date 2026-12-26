import { Fragment, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { ToastProvider } from '../../components/shared/toast/ToastProvider';
import { SessionBar } from '../../features/auth/components/SessionBar';
import { safeReturnPath } from '../../features/auth/session/returnPath';
import {
  useSession,
  useSessionManager,
} from '../../features/auth/session/sessionContext';
import type { Role } from '../../features/auth/types';

/** Shown while it is not known whether the user is signed in. */
function SessionPending({ failed }: { failed: boolean }): ReactElement {
  const { t } = useTranslation();
  const session = useSessionManager();

  return (
    <main>
      {failed ? (
        <>
          <p role="alert">{t('session.restoreFailed')}</p>
          <button type="button" onClick={() => void session.restore()}>
            {t('session.retry')}
          </button>
        </>
      ) : (
        <p role="status">{t('session.restoring')}</p>
      )}
    </main>
  );
}

export function RequireAuth(): ReactElement {
  const session = useSession();
  const location = useLocation();

  if (session.status === 'restoring' || session.status === 'restoreFailed') {
    return <SessionPending failed={session.status === 'restoreFailed'} />;
  }

  if (session.status === 'anonymous') {
    // After a logout, the next user starts at the dashboard.
    const state =
      session.reason === 'logout' || session.reason === 'notRevoked'
        ? null
        : { from: `${location.pathname}${location.search}${location.hash}` };
    return <Navigate to="/login" replace state={state} />;
  }

  // The key discards the page state and notifications of a previous user.
  return (
    <Fragment key={session.user.id}>
      <ToastProvider>
        <SessionBar />
        <Outlet />
      </ToastProvider>
    </Fragment>
  );
}

export function RequireAnonymous(): ReactElement {
  const session = useSession();
  const location = useLocation();

  if (session.status === 'restoring' || session.status === 'restoreFailed') {
    return <SessionPending failed={session.status === 'restoreFailed'} />;
  }

  if (session.status === 'authenticated') {
    return <Navigate to={safeReturnPath(location.state)} replace />;
  }

  return <Outlet />;
}

/** Only for use below `RequireAuth`. The server enforces the same rule. */
export function RequireRole({ roles }: { roles: readonly Role[] }): ReactElement | null {
  const session = useSession();

  if (session.status !== 'authenticated') {
    return null;
  }

  return roles.includes(session.user.role) ? (
    <Outlet />
  ) : (
    <Navigate to="/forbidden" replace />
  );
}
