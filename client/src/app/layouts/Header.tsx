import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { LanguageSwitcher } from '../../components/shared/LanguageSwitcher';
import { Button } from '../../components/ui/Button';
import { UserMenu } from '../../features/auth/components/UserMenu';

interface HeaderProps {
  /** Whether the sidebar or the drawer is shown. */
  navigationOpen: boolean;
  /** ID of the sidebar. Omitted when the navigation is a drawer. */
  sidebarId?: string | undefined;
  onToggleNavigation: () => void;
}

export function Header({
  navigationOpen,
  sidebarId,
  onToggleNavigation,
}: HeaderProps): ReactElement {
  const { t } = useTranslation();

  return (
    <header className="header">
      <Button
        aria-label={t('navigation.toggle')}
        aria-expanded={navigationOpen}
        aria-controls={sidebarId}
        aria-haspopup={sidebarId ? undefined : 'dialog'}
        onClick={(event) => {
          // Not every browser focuses a clicked button; the drawer returns the focus here.
          event.currentTarget.focus();
          onToggleNavigation();
        }}
      >
        <span aria-hidden="true">☰</span>
      </Button>
      <Link className="header__title" to="/">
        {t('app.title')}
      </Link>
      <div className="header__actions">
        <LanguageSwitcher />
        <UserMenu />
      </div>
    </header>
  );
}
