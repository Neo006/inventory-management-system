import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { useState, type ReactElement, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';

import { AuthProvider } from '../../features/auth/session/AuthProvider';
import type { SessionManager } from '../../features/auth/session/sessionManager';

interface AppProvidersProps {
  i18n: i18n;
  session: SessionManager;
  children: ReactNode;
}

export function AppProviders({
  i18n,
  session,
  children,
}: AppProvidersProps): ReactElement {
  // No automatic retries: a failed refresh must not be repeated behind the user's back.
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );

  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider session={session}>{children}</AuthProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
