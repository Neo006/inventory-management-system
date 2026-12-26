import type { Role } from '../../features/auth/types';
import type en from '../../locales/en/translation.json';

export interface NavigationItem {
  to: string;
  page: keyof typeof en.pages;
  /** Omitted for all roles. The routes and the server enforce access. */
  roles?: readonly Role[];
}

export const NAVIGATION: readonly NavigationItem[] = [
  { to: '/', page: 'dashboard' },
  { to: '/products', page: 'products' },
  { to: '/categories', page: 'categories' },
  { to: '/suppliers', page: 'suppliers' },
  { to: '/stock', page: 'stock' },
  { to: '/stock/in', page: 'stockIn' },
  { to: '/stock/out', page: 'stockOut' },
  { to: '/stock/history', page: 'stockHistory' },
  { to: '/users', page: 'users', roles: ['ADMIN'] },
];
