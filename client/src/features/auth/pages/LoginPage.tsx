import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { LoginForm } from '../components/LoginForm';
import { useSession } from '../session/sessionContext';

const REASONS = {
  expired: 'session.expired',
  accountInactive: 'session.accountInactive',
  notRevoked: 'session.notRevoked',
  passwordChanged: 'session.passwordChanged',
} as const;

export function LoginPage(): ReactElement {
  const { t } = useTranslation();
  const session = useSession();

  const reason = session.status === 'anonymous' ? session.reason : 'none';
  const message = reason === 'none' || reason === 'logout' ? null : REASONS[reason];

  return (
    <>
      <h1>{t('pages.login')}</h1>
      {message && <p role="status">{t(message)}</p>}
      {!session.canRefresh && <p role="status">{t('session.cannotRefresh')}</p>}
      <LoginForm />
    </>
  );
}
