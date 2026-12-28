import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';

import { useSession } from '../../features/auth/session/sessionContext';
import { NAVIGATION } from './navigation';

/** The main navigation, shown beside the page or inside the drawer. */
export function Sidebar(): ReactElement | null {
  const { t } = useTranslation();
  const session = useSession();

  if (session.status !== 'authenticated') {
    return null;
  }

  const items = NAVIGATION.filter(
    (item) => !item.roles || item.roles.includes(session.user.role),
  );

  return (
    <nav className="sidebar" aria-label={t('navigation.label')}>
      <ul className="sidebar__list">
        {items.map((item) => (
          <li key={item.to}>
            {/* `end`: "/stock" is not the current page on "/stock/history", while
                "/products" stays current on a product's page. */}
            <NavLink className="sidebar__link" to={item.to} end={item.to === '/stock'}>
              {t(`pages.${item.page}`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
