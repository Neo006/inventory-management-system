import { useId, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router-dom';

import { Modal } from '../../components/ui/Modal';
import { useSession } from '../../features/auth/session/sessionContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

// The same width as $breakpoint-lg in styles/_tokens.scss.
export const WIDE_SCREEN_QUERY = '(min-width: 64rem)';

/** The frame of every protected page. */
export function MainLayout(): ReactElement {
  const { t } = useTranslation();
  const session = useSession();
  const location = useLocation();
  const wide = useMediaQuery(WIDE_SCREEN_QUERY);
  const sidebarId = useId();
  const mainRef = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  // The page on which the drawer was opened, so that navigating closes it.
  const [drawerOpenedOn, setDrawerOpenedOn] = useState<string | null>(null);

  // Forgotten, not only hidden: it must not come back through the browser's history,
  // or when the screen gets narrow again.
  if (drawerOpenedOn !== null && (wide || drawerOpenedOn !== location.key)) {
    setDrawerOpenedOn(null);
  }
  const drawerOpen = !wide && drawerOpenedOn === location.key;

  const toggleNavigation = (): void => {
    if (wide) {
      setCollapsed((current) => !current);
    } else {
      setDrawerOpenedOn(location.key);
    }
  };

  return (
    <div className="layout">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          // Moves the focus without adding a history entry.
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        {t('navigation.skip')}
      </a>
      <Header
        navigationOpen={wide ? !collapsed : drawerOpen}
        sidebarId={wide ? sidebarId : undefined}
        onToggleNavigation={toggleNavigation}
      />
      {session.status === 'authenticated' && !session.canRefresh && (
        <p className="layout__notice" role="status">
          {t('session.cannotRefresh')}
        </p>
      )}
      <div className="layout__body">
        {wide && (
          <div id={sidebarId} className="layout__sidebar" hidden={collapsed}>
            <Sidebar />
          </div>
        )}
        <main ref={mainRef} id="main-content" className="layout__main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      {drawerOpen && (
        <Modal
          className="modal--drawer"
          title={t('navigation.title')}
          closeOnBackdrop
          onClose={() => setDrawerOpenedOn(null)}
        >
          <Sidebar />
        </Modal>
      )}
    </div>
  );
}
