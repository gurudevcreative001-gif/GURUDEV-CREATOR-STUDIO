import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MENU_VISIBILITY } from '../data/seedCatalog.ts';
import {
  getActiveMenuKey,
  getVisibleDrawerMenuItems,
  getVisibleMenuItems,
  MENU_ITEMS,
  normalizeMenuVisibility,
  shouldShowAdminDrawerItem,
} from './menuConfig.ts';

test('MENU_ITEMS exposes the exact 11 menu items without Gallery', () => {
  assert.equal(MENU_ITEMS.length, 11);
  assert.deepEqual(
    MENU_ITEMS.map((item) => item.label),
    [
      'Home',
      'Service Categories',
      'My Orders',
      'About Us',
      'Contact Us',
      'WhatsApp Support',
      'Payment Information',
      'Terms & Conditions',
      'Privacy Policy',
      'Refund Policy',
      'Admin Login',
    ]
  );
  assert.equal(
    MENU_ITEMS.some((i) => i.key === ('gallery' as string) || i.label.toLowerCase().includes('gallery')),
    false
  );
  assert.ok(MENU_ITEMS.some((i) => i.key === 'whatsapp' && i.externalWhatsApp));
  assert.ok(MENU_ITEMS.some((i) => i.key === 'admin' && i.view === 'admin'));
});

test('getVisibleMenuItems filters hidden entries and preserves visible ones', () => {
  const filtered = getVisibleMenuItems({
    ...DEFAULT_MENU_VISIBILITY,
    refund: false,
  });
  assert.equal(filtered.length, 10);
  assert.equal(filtered.some((i) => i.key === 'refund'), false);
  assert.equal(filtered.some((i) => i.key === 'orders'), true);
});

test('normalizeMenuVisibility safely falls back to defaults for partial input', () => {
  const normalized = normalizeMenuVisibility({ orders: false }, DEFAULT_MENU_VISIBILITY);
  assert.equal(normalized.orders, false);
  assert.equal(normalized.home, true);
  assert.equal(normalized.paymentInfo, true);
  assert.equal(normalized.admin, true);
});

test('getActiveMenuKey highlights the right item for each view', () => {
  assert.equal(getActiveMenuKey('home'), 'home');
  assert.equal(getActiveMenuKey('services'), 'allServices');
  assert.equal(getActiveMenuKey('order-form'), 'allServices');
  assert.equal(getActiveMenuKey('payment'), 'allServices');
  assert.equal(getActiveMenuKey('my-orders'), 'orders');
  assert.equal(getActiveMenuKey('about'), 'about');
  assert.equal(getActiveMenuKey('contact'), 'contact');
  assert.equal(getActiveMenuKey('payment-info'), 'paymentInfo');
  assert.equal(getActiveMenuKey('terms'), 'terms');
  assert.equal(getActiveMenuKey('privacy'), 'privacy');
  assert.equal(getActiveMenuKey('refund'), 'refund');
  assert.equal(getActiveMenuKey('admin'), 'admin');
});

test('shouldShowAdminDrawerItem and getVisibleDrawerMenuItems restrict Admin Panel to verified owner', () => {
  assert.equal(shouldShowAdminDrawerItem(null, false), false);
  assert.equal(shouldShowAdminDrawerItem('customer@gmail.com', true), false);
  assert.equal(shouldShowAdminDrawerItem('shubhpatel909455@gmail.com', false), false);
  assert.equal(shouldShowAdminDrawerItem('ShubhPatel909455@gmail.com ', true), true);
  assert.equal(shouldShowAdminDrawerItem('shubhpatel909455@gmail.com', true, ''), false);
  assert.equal(
    shouldShowAdminDrawerItem('shubhpatel909455@gmail.com', true, '9TLI6HgGvFXoTp9fh1I9NWpNJYM2'),
    true
  );

  const guestDrawer = getVisibleDrawerMenuItems(false);
  assert.equal(guestDrawer.some((i) => i.id === 'admin'), false);
  assert.deepEqual(
    guestDrawer.map((i) => i.id),
    ['home', 'language', 'support', 'terms', 'logout']
  );

  const ownerDrawer = getVisibleDrawerMenuItems(true);
  assert.equal(ownerDrawer.some((i) => i.id === 'admin' && i.view === 'admin'), true);
});
