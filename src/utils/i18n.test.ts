import test from 'node:test';
import assert from 'node:assert/strict';
import { getUiTranslations, normalizeUiLanguage } from './i18n.ts';
import { BOTTOM_NAV_ITEMS, DRAWER_MENU_ITEMS } from './menuConfig.ts';

test('i18n provides complete Gujarati, Hindi, and English labels', () => {
  assert.equal(normalizeUiLanguage('Gujarati'), 'Gujarati');
  assert.equal(normalizeUiLanguage('Hindi'), 'Hindi');
  assert.equal(normalizeUiLanguage('invalid'), 'English');

  const en = getUiTranslations('English');
  const gu = getUiTranslations('Gujarati');
  const hi = getUiTranslations('Hindi');

  assert.equal(en.navDemoGallery, 'Demo Gallery');
  assert.equal(en.categoriesHeading, 'Select Your Services');
  assert.equal(en.navCreateOrder, 'Create Order');
  assert.equal(en.navMenu, 'Menu');
  assert.equal(gu.navDemoGallery, 'ડેમો ગેલેરી');
  assert.equal(hi.navDemoGallery, 'डेमो गैलरी');
  assert.ok(gu.drawerLogOut.length > 0 && hi.drawerLogOut.length > 0);
});

test('BOTTOM_NAV_ITEMS and DRAWER_MENU_ITEMS match exact navigation specs', () => {
  assert.deepEqual(
    BOTTOM_NAV_ITEMS.map((item) => item.view),
    ['home', 'my-orders', 'profile']
  );
  assert.deepEqual(
    DRAWER_MENU_ITEMS.map((item) => item.id),
    ['home', 'admin', 'language', 'support', 'terms', 'logout']
  );
  assert.equal(DRAWER_MENU_ITEMS[5].danger, true);
});

