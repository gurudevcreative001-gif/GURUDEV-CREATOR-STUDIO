import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_MENU_ITEMS } from './adminMenu.ts';

test('ADMIN_MENU_ITEMS has no Admin Channel or Admit Channel option', () => {
  const ids = ADMIN_MENU_ITEMS.map((item) => item.id as string);
  const labels = ADMIN_MENU_ITEMS.map((item) => item.label.toLowerCase());

  assert.equal(ids.includes('admin-channel'), false);
  assert.equal(ids.includes('admit-channel'), false);
  assert.equal(labels.some((label) => label.includes('channel')), false);
});

test('ADMIN_MENU_ITEMS exposes the 14 GURUDEV DESIGNS navigation sections including Logo & Image Editor and Notifications without Manage Gallery', () => {
  const ids = ADMIN_MENU_ITEMS.map((item) => item.id as string);
  assert.equal(ids.includes('gallery'), false);
  assert.equal(ids.includes('notifications'), true);
  assert.equal(ids.includes('logo-editor'), true);

  assert.deepEqual(
    ADMIN_MENU_ITEMS.map((item) => item.label),
    [
      'Dashboard',
      'Orders',
      'Products / Services',
      'SERVICE DETAILS MANAGER',
      'Manage Website Photos',
      'Manage Categories',
      'Manage Prices',
      'Manage Deals / Offers',
      'Logo & Image Editor',
      'Customers',
      'Bookings',
      'Payment Status',
      'Notifications',
      'Website Settings',
    ]
  );

  assert.equal(ADMIN_MENU_ITEMS.length, 14);
});
