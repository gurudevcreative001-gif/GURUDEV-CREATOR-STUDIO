export type AdminSectionId =
  | 'overview'
  | 'analytics'
  | 'orders'
  | 'services'
  | 'service-details'
  | 'service-logo-manager'
  | 'website-photos'
  | 'categories'
  | 'prices'
  | 'deals'
  | 'discount-management'
  | 'logo-editor'
  | 'customers'
  | 'bookings'
  | 'payments'
  | 'reports'
  | 'notifications'
  | 'menu-management'
  | 'home-banner'
  | 'splash-screen'
  | 'icon-background'
  | 'offer-management'
  | 'ai-design-generator'
  | 'font-management'
  | 'website-settings';

export interface AdminMenuItemConfig {
  id: AdminSectionId;
  label: string;
}

export const ADMIN_MENU_ITEMS: ReadonlyArray<AdminMenuItemConfig> = [
  { id: 'overview', label: 'Dashboard' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'orders', label: 'Orders Management' },
  { id: 'services', label: 'Services Management' },
  { id: 'service-details', label: 'Service Details Manager' },
  { id: 'service-logo-manager', label: 'SERVICE LOGO MANAGER' },
  { id: 'menu-management', label: 'MENU MANAGEMENT' },
  { id: 'offer-management', label: 'OFFER MANAGEMENT' },
  { id: 'home-banner', label: 'HOME BANNER IMAGE MANAGER' },
  { id: 'splash-screen', label: 'SPLASH SCREEN SETTINGS' },
  { id: 'icon-background', label: 'Icon & Background' },
  { id: 'ai-design-generator', label: 'AI Design Generator' },
  { id: 'font-management', label: 'Font Management' },
  { id: 'website-photos', label: 'Website Photos' },
  { id: 'categories', label: 'Categories Management' },
  { id: 'prices', label: 'Manage Prices' },
  { id: 'deals', label: 'Discounts & Offers' },
  { id: 'discount-management', label: 'DISCOUNT MANAGEMENT' },
  { id: 'logo-editor', label: 'Logo & Image Editor' },
  { id: 'customers', label: 'Customers' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'payments', label: 'Payments' },
  { id: 'reports', label: 'Reports' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'website-settings', label: 'Settings' },
];

