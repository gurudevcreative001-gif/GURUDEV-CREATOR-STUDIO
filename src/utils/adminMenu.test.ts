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

test('ADMIN_MENU_ITEMS exposes all navigation sections including Analytics, Reports, SERVICE LOGO MANAGER, MENU MANAGEMENT, OFFER MANAGEMENT, HOME BANNER IMAGE MANAGER and Notifications without Manage Gallery', () => {
  const ids = ADMIN_MENU_ITEMS.map((item) => item.id as string);
  assert.equal(ids.includes('gallery'), false);
  assert.equal(ids.includes('analytics'), true);
  assert.equal(ids.includes('reports'), true);
  assert.equal(ids.includes('notifications'), true);
  assert.equal(ids.includes('logo-editor'), true);
  assert.equal(ids.includes('service-logo-manager'), true);
  assert.equal(ids.includes('menu-management'), true);
  assert.equal(ids.includes('offer-management'), true);
  assert.equal(ids.includes('home-banner'), true);
  assert.equal(ids.includes('splash-screen'), true);
  assert.equal(ids.includes('icon-background'), true);
  assert.equal(ids.includes('discount-management'), true);
  assert.equal(ids.includes('ai-design-generator'), true);
  assert.equal(ids.includes('font-management'), true);
  assert.equal(ids.includes('design-gallery'), false);

  assert.deepEqual(
    ADMIN_MENU_ITEMS.map((item) => item.label),
    [
      'Dashboard',
      'Analytics',
      'Orders Management',
      'Services Management',
      'Service Details Manager',
      'SERVICE LOGO MANAGER',
      'MENU MANAGEMENT',
      'OFFER MANAGEMENT',
      'HOME BANNER IMAGE MANAGER',
      'SPLASH SCREEN SETTINGS',
      'Icon & Background',
      'AI Design Generator',
      'Font Management',
      'Website Photos',
      'Categories Management',
      'Manage Prices',
      'Discounts & Offers',
      'DISCOUNT MANAGEMENT',
      'Logo & Image Editor',
      'Customers',
      'Bookings',
      'Payments',
      'Reports',
      'Notifications',
      'Settings',
    ]
  );

  assert.equal(ADMIN_MENU_ITEMS.length, 25);
});

