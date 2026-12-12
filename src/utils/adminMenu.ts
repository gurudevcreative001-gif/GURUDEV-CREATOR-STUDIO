export type AdminSectionId =
  | 'overview'
  | 'orders'
  | 'services'
  | 'service-details'
  | 'website-photos'
  | 'categories'
  | 'prices'
  | 'deals'
  | 'customers'
  | 'bookings'
  | 'payments'
  | 'notifications'
  | 'website-settings';

export interface AdminMenuItemConfig {
  id: AdminSectionId;
  label: string;
}

export const ADMIN_MENU_ITEMS: ReadonlyArray<AdminMenuItemConfig> = [
  { id: 'overview', label: 'Dashboard' },
  { id: 'orders', label: 'Orders' },
  { id: 'services', label: 'Products / Services' },
  { id: 'service-details', label: 'SERVICE DETAILS MANAGER' },
  { id: 'website-photos', label: 'Manage Website Photos' },
  { id: 'categories', label: 'Manage Categories' },
  { id: 'prices', label: 'Manage Prices' },
  { id: 'deals', label: 'Manage Deals / Offers' },
  { id: 'customers', label: 'Customers' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'payments', label: 'Payment Status' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'website-settings', label: 'Website Settings' },
];
