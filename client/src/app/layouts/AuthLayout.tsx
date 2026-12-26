import type { ReactElement } from 'react';
import { Outlet } from 'react-router-dom';

import { LanguageSwitcher } from '../../components/shared/LanguageSwitcher';

/** The frame of the signed-out pages. */
export function AuthLayout(): ReactElement {
  return (
    <>
      <header className="auth-header">
        <LanguageSwitcher />
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
