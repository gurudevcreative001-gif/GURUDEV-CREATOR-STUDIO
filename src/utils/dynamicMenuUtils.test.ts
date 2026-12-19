import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStarterMenuPresets,
  getCustomerVisibleDynamicMenuItems,
  normalizeDynamicMenuItem,
  reorderDynamicMenuItemsList,
  sanitizeDynamicMenuUrl,
  validateDynamicMenuDraft,
} from './dynamicMenuUtils.ts';
import type { DynamicMenuItem } from '../types/design.ts';

test('sanitizeDynamicMenuUrl blocks XSS protocols and normalizes valid links', () => {
  assert.equal(sanitizeDynamicMenuUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeDynamicMenuUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeDynamicMenuUrl('vbscript:msgbox(1)'), '');

  assert.equal(
    sanitizeDynamicMenuUrl('instagram.com/gurudevstudio.official', 'instagram'),
    'https://instagram.com/gurudevstudio.official'
  );
  assert.equal(
    sanitizeDynamicMenuUrl('@gurudevstudio.official', 'instagram'),
    'https://www.instagram.com/gurudevstudio.official'
  );
  assert.equal(
    sanitizeDynamicMenuUrl('6353894486', 'whatsapp'),
    'https://wa.me/916353894486'
  );
  assert.equal(
    sanitizeDynamicMenuUrl('https://t.me/gurudevstudio', 'telegram'),
    'https://t.me/gurudevstudio'
  );
  assert.equal(sanitizeDynamicMenuUrl('/#services', 'custom'), '/#services');
});

test('normalizeDynamicMenuItem enforces safe defaults and Gujarati/custom titles', () => {
  const item = normalizeDynamicMenuItem({
    id: 'my item 1',
    title: 'અમારી YouTube ચેનલ',
    subtitle: 'Open YouTube Channel',
    linkType: 'youtube',
    url: 'https://www.youtube.com/@gurudev',
    iconType: 'preset',
    iconKey: 'youtube',
    enabled: true,
    displayOrder: 2,
  });

  assert.ok(item);
  assert.equal(item.id, 'my_item_1');
  assert.equal(item.title, 'અમારી YouTube ચેનલ');
  assert.equal(item.iconType, 'preset');
  assert.equal(item.iconKey, 'youtube');
  assert.equal(item.displayOrder, 2);
});

test('getCustomerVisibleDynamicMenuItems hides disabled items and sorts by displayOrder', () => {
  const raw: DynamicMenuItem[] = [
    {
      id: 'b',
      title: 'YouTube',
      linkType: 'youtube',
      url: 'https://youtube.com/@test',
      iconType: 'preset',
      iconKey: 'youtube',
      customIconUrl: '',
      enabled: true,
      displayOrder: 3,
      openInNewTab: true,
    },
    {
      id: 'hidden',
      title: 'Facebook Hidden',
      linkType: 'facebook',
      url: 'https://facebook.com/test',
      iconType: 'preset',
      iconKey: 'facebook',
      customIconUrl: '',
      enabled: false,
      displayOrder: 1,
      openInNewTab: true,
    },
    {
      id: 'a',
      title: 'Instagram',
      linkType: 'instagram',
      url: 'https://instagram.com/test',
      iconType: 'preset',
      iconKey: 'instagram',
      customIconUrl: '',
      enabled: true,
      displayOrder: 2,
      openInNewTab: true,
    },
  ];

  const visible = getCustomerVisibleDynamicMenuItems(raw);
  assert.deepEqual(
    visible.map((i) => i.id),
    ['a', 'b']
  );
});

test('reorderDynamicMenuItemsList moves item cleanly and reassigns sequential displayOrder', () => {
  const starters = createStarterMenuPresets(1);
  const moved = reorderDynamicMenuItemsList(starters, 3, 0);
  assert.deepEqual(
    moved.map((i) => i.id),
    ['preset_whatsapp', 'preset_instagram', 'preset_youtube', 'preset_facebook']
  );
  assert.deepEqual(
    moved.map((i) => i.displayOrder),
    [1, 2, 3, 4]
  );
});

test('validateDynamicMenuDraft validates required title, URL, and custom icon URL', () => {
  assert.ok(
    validateDynamicMenuDraft({
      title: '',
      url: 'https://instagram.com/test',
      linkType: 'instagram',
      iconType: 'preset',
      customIconUrl: '',
    })
  );
  assert.ok(
    validateDynamicMenuDraft({
      title: 'Instagram',
      url: 'javascript:alert(1)',
      linkType: 'instagram',
      iconType: 'preset',
      customIconUrl: '',
    })
  );
  assert.ok(
    validateDynamicMenuDraft({
      title: 'My Site',
      url: 'https://example.com',
      linkType: 'custom',
      iconType: 'custom',
      customIconUrl: '',
    })
  );
  assert.equal(
    validateDynamicMenuDraft({
      title: 'Instagram',
      url: 'https://www.instagram.com/gurudevstudio.official',
      linkType: 'instagram',
      iconType: 'preset',
      customIconUrl: '',
    }),
    null
  );
});
