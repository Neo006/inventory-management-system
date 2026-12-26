import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { AppProviders } from '../app/providers/AppProviders';
import { routes } from '../app/router/routes';
import { createSessionLock } from '../features/auth/session/sessionLock';
import { createSessionManager } from '../features/auth/session/sessionManager';
import { createI18n } from '../lib/i18n';
import { createFakeWebLocks } from './fakeTabs';

/** Renders the whole application at a path. The caller stubs `fetch`. */
export function renderAt(
  path: string,
  webLocks: LockManager | null = createFakeWebLocks(),
) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const session = createSessionManager({
    lock: createSessionLock({ webLocks, indexedDb: null }),
    createChannel: () => null,
  });

  const view = render(
    <AppProviders i18n={createI18n()} session={session}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...view, router, session };
}
