import type { AppView, MenuItemKey, MenuVisibility, ServiceCategory } from '../types/design';
import { isValidAdminUid } from './adminAuth';
import { isOfficialOwnerEmail } from './profileUtils';

export interface MenuDefinition {
  key: MenuItemKey;
  label: string;
  view?: AppView;
  category?: ServiceCategory | 'ALL';
  externalWhatsApp?: boolean;
  group: 'main' | 'support' | 'legal' | 'system';
}

/**
 * Customer Menu System matching the Three-Button Bottom Navigation specification.
 */
export const MENU_ITEMS: MenuDefinition[] = [
  { key: 'home', label: 'Home', view: 'home', group: 'main' },
  {
    key: 'allServices',
    label: 'Service Categories',
    view: 'home',
    group: 'main',
  },
  { key: 'orders', label: 'My Orders', view: 'my-orders', group: 'main' },
  { key: 'about', label: 'About Us', view: 'about', group: 'support' },
  { key: 'contact', label: 'Contact Us', view: 'contact', group: 'support' },
  {
    key: 'whatsapp',
    label: 'WhatsApp Support',
    externalWhatsApp: true,
    group: 'support',
  },
  {
    key: 'paymentInfo',
    label: 'Payment Information',
    view: 'payment-info',
    group: 'legal',
  },
  {
    key: 'terms',
    label: 'Terms & Conditions',
    view: 'terms',
    group: 'legal',
  },
  {
    key: 'privacy',
    label: 'Privacy Policy',
    view: 'privacy',
    group: 'legal',
  },
  {
    key: 'refund',
    label: 'Refund Policy',
    view: 'refund',
    group: 'legal',
  },
  { key: 'admin', label: 'Admin Login', view: 'admin', group: 'system' },
];

export interface BottomNavItem {
  id: 'home' | 'my-orders' | 'profile';
  labelKey: 'navHome' | 'navHistory' | 'navProfile';
  view: AppView;
}

export const BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  { id: 'home', labelKey: 'navHome', view: 'home' },
  { id: 'my-orders', labelKey: 'navHistory', view: 'my-orders' },
  { id: 'profile', labelKey: 'navProfile', view: 'profile' },
];

export type DrawerMenuItemId =
  | 'home'
  | 'admin'
  | 'language'
  | 'support'
  | 'terms'
  | 'logout';

export interface DrawerMenuItem {
  id: DrawerMenuItemId;
  labelKey:
    | 'drawerHome'
    | 'drawerAdminPanel'
    | 'drawerChangeLanguage'
    | 'drawerHelpSupport'
    | 'drawerTerms'
    | 'drawerLogOut';
  view?: AppView;
  action?: 'toggle-language' | 'logout';
  danger?: boolean;
}

export const DRAWER_MENU_ITEMS: DrawerMenuItem[] = [
  { id: 'home', labelKey: 'drawerHome', view: 'home' },
  { id: 'admin', labelKey: 'drawerAdminPanel', view: 'admin' },
  { id: 'language', labelKey: 'drawerChangeLanguage', action: 'toggle-language' },
  { id: 'support', labelKey: 'drawerHelpSupport', view: 'contact' },
  { id: 'terms', labelKey: 'drawerTerms', view: 'terms' },
  { id: 'logout', labelKey: 'drawerLogOut', action: 'logout', danger: true },
];

export function shouldShowAdminDrawerItem(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  uid?: string | null
): boolean {
  if (uid !== undefined && !isValidAdminUid(uid)) {
    return false;
  }
  return Boolean(emailVerified) && isOfficialOwnerEmail(email);
}

export function getVisibleDrawerMenuItems(isVerifiedOwner: boolean): DrawerMenuItem[] {
  if (isVerifiedOwner) return DRAWER_MENU_ITEMS;
  return DRAWER_MENU_ITEMS.filter((item) => item.id !== 'admin');
}

export function normalizeMenuVisibility(
  partial: Partial<MenuVisibility> | undefined,
  defaults: MenuVisibility
): MenuVisibility {
  const merged: MenuVisibility = { ...defaults };
  if (!partial) return merged;
  (Object.keys(defaults) as MenuItemKey[]).forEach((key) => {
    if (typeof partial[key] === 'boolean') {
      merged[key] = partial[key] as boolean;
    }
  });
  return merged;
}

export function getVisibleMenuItems(visibility: Partial<MenuVisibility> | undefined): MenuDefinition[] {
  if (!visibility) return MENU_ITEMS;
  return MENU_ITEMS.filter((item) => visibility[item.key] !== false);
}

export function getActiveMenuKey(activeView: AppView): MenuItemKey {
  switch (activeView) {
    case 'home':
    case 'profile':
      return 'home';
    case 'services':
    case 'service-detail':
    case 'order-form':
    case 'payment':
      return 'allServices';
    case 'my-orders':
    case 'confirm':
      return 'orders';

    case 'about':
      return 'about';
    case 'contact':
      return 'contact';
    case 'payment-info':
      return 'paymentInfo';
    case 'terms':
      return 'terms';
    case 'privacy':
      return 'privacy';
    case 'refund':
      return 'refund';
    case 'shipping':
      return 'terms';
    case 'gmail':
      return 'contact';
    case 'admin':
      return 'admin';
    default:
      return 'home';
  }
}
