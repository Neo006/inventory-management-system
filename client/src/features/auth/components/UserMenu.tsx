import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { useToast } from '../../../components/shared/toast/toastContext';
import { Button } from '../../../components/ui/Button';
import { useSession, useSessionManager } from '../session/sessionContext';

/** The signed-in user and the logout, behind a disclosure button. */
export function UserMenu(): ReactElement | null {
  const { t } = useTranslation();
  const manager = useSessionManager();
  const session = useSession();
  const location = useLocation();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // The page on which the menu was opened, so that navigating closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const toast = useToast();

  // Forgotten, so that going back in the history does not open the menu again.
  if (openedOn !== null && openedOn !== location.key) {
    setOpenedOn(null);
  }
  const open = openedOn === location.key;

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenedOn(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        setOpenedOn(null);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (session.status !== 'authenticated') {
    return null;
  }

  const { user } = session;
  const name = `${user.firstName} ${user.lastName}`;

  const logout = async (): Promise<void> => {
    setPending(true);
    try {
      await manager.logout();
    } catch {
      // A toast, because the menu may be closed by now.
      toast.error(t('session.logoutFailed'));
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className="user-menu"
      onBlur={(event) => {
        // No target means a click, which the pointer handler above judges.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) {
          setOpenedOn(null);
        }
      }}
    >
      <Button
        ref={triggerRef}
        className="user-menu__trigger"
        aria-label={t('userMenu.label', { name })}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpenedOn(open ? null : location.key)}
      >
        <span className="user-menu__name">{name}</span>
        <span aria-hidden="true">▾</span>
      </Button>
      <div id={panelId} className="user-menu__panel" hidden={!open}>
        <p className="user-menu__identity">
          <strong>{name}</strong>
          <span>{user.email}</span>
          <span>{t(`roles.${user.role}`)}</span>
        </p>
        <Button loading={pending} onClick={() => void logout()}>
          {t('session.logout')}
        </Button>
      </div>
    </div>
  );
}
