import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';

import { AppProviders } from './app/providers/AppProviders';
import { routes } from './app/router/routes';
import { createSessionManager } from './features/auth/session/sessionManager';
import { createI18n } from './lib/i18n';
import './styles/main.scss';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found');
}

const i18n = createI18n();
const router = createBrowserRouter(routes);
const session = createSessionManager();

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders i18n={i18n} session={session}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
