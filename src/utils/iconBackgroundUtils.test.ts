import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areIconBackgroundSettingsEqual,
  buildIconOverrideKey,
  clampBackgroundBlurPx,
  clampBackgroundBrightnessPercent,
  clampBackgroundOverlayOpacityPercent,
  clampIconSizePercent,
  cloneIconBackgroundSettings,
  computeBackgroundLayerStyles,
  computeScaledIconPx,
  createDefaultIconBackgroundSettings,
  hasActiveBackgroundCustomization,
  normalizeIconBackgroundSettings,
  removeIconOverrideEntry,
  resolveIconOverrideForCategory,
  resolveIconOverrideForHome,
  resolveIconOverrideForService,
  sanitizeHexColor,
  setIconOverrideEntry,
} from './iconBackgroundUtils.ts';

test('buildIconOverrideKey builds scoped keys safely', () => {
  assert.equal(buildIconOverrideKey('service', 'reels_edit'), 'svc:reels_edit');
  assert.equal(buildIconOverrideKey('category', 'cat-instagram'), 'cat:cat-instagram');
  assert.equal(buildIconOverrideKey('subcategory', 'reels'), 'subcat:reels');
  assert.equal(buildIconOverrideKey('home', 'home-nav-home'), 'home:home-nav-home');
  assert.equal(buildIconOverrideKey('service', '  '), '');
});

test('clamping enforces strict bounds for size, blur, brightness, overlay opacity, and hex color', () => {
  assert.equal(clampIconSizePercent(10), 50);
  assert.equal(clampIconSizePercent(145.4), 145);
  assert.equal(clampIconSizePercent(999), 200);
  assert.equal(clampIconSizePercent('bad'), 100);

  assert.equal(clampBackgroundBlurPx(-5), 0);
  assert.equal(clampBackgroundBlurPx(12.34), 12.3);
  assert.equal(clampBackgroundBlurPx(45), 20);

  assert.equal(clampBackgroundBrightnessPercent(0), 25);
  assert.equal(clampBackgroundBrightnessPercent(115), 115);
  assert.equal(clampBackgroundBrightnessPercent(400), 175);

  assert.equal(clampBackgroundOverlayOpacityPercent(-10), 0);
  assert.equal(clampBackgroundOverlayOpacityPercent(55), 55);
  assert.equal(clampBackgroundOverlayOpacityPercent(100), 90);

  assert.equal(sanitizeHexColor('#abc'), '#AABBCC');
  assert.equal(sanitizeHexColor('#2563eb'), '#2563EB');
  assert.equal(sanitizeHexColor('javascript:alert(1)', '#FFFFFF'), '#FFFFFF');
});

test('normalizeIconBackgroundSettings strips dangerous URLs and drops no-op icon entries', () => {
  const normalized = normalizeIconBackgroundSettings({
    icons: {
      'svc:reels-1': {
        sourceType: 'custom',
        customUrl: 'https://cdn.example.com/icon.svg',
        sizePercent: 125,
        color: '#2563eb',
      },
      'svc:noop': {
        sourceType: 'default',
        customUrl: '',
        sizePercent: 100,
        color: '',
      },
      'svc:xss': {
        sourceType: 'custom',
        customUrl: 'javascript:alert(1)',
        sizePercent: 100,
        color: '',
      },
    },
    background: {
      mode: 'image',
      imageUrl: '/media/website-bg/hero.webp',
      color: '#121b30',
      blurPx: 25,
      brightnessPercent: 200,
      overlayColor: '#000',
      overlayOpacityPercent: 95,
    },
  });

  assert.equal(Object.keys(normalized.icons).length, 1);
  assert.equal(normalized.icons['svc:reels-1'].customUrl, 'https://cdn.example.com/icon.svg');
  assert.equal(normalized.icons['svc:reels-1'].color, '#2563EB');
  assert.equal(normalized.background.mode, 'image');
  assert.equal(normalized.background.blurPx, 20);
  assert.equal(normalized.background.brightnessPercent, 175);
  assert.equal(normalized.background.overlayColor, '#000000');
  assert.equal(normalized.background.overlayOpacityPercent, 90);
});

test('image mode without valid imageUrl gracefully resets mode to default', () => {
  const normalized = normalizeIconBackgroundSettings({
    icons: {},
    background: {
      mode: 'image',
      imageUrl: 'javascript:bad()',
      color: '#FFFFFF',
      blurPx: 0,
      brightnessPercent: 100,
      overlayColor: '#0F172A',
      overlayOpacityPercent: 0,
    },
  });
  assert.equal(normalized.background.mode, 'default');
  assert.equal(hasActiveBackgroundCustomization(normalized.background), false);
});

test('resolveIconOverrideForService prioritizes service override over subcategory override', () => {
  let settings = createDefaultIconBackgroundSettings();
  settings = setIconOverrideEntry(settings, 'subcat:reels', {
    sourceType: 'custom',
    customUrl: '/media/menu-icons/reels-sub.svg',
    sizePercent: 110,
    color: '#EF4444',
  });
  settings = setIconOverrideEntry(settings, 'svc:ig-reels-pro', {
    sourceType: 'custom',
    customUrl: '/media/menu-icons/reels-pro.png',
    sizePercent: 130,
    color: '#2563EB',
  });

  const specific = resolveIconOverrideForService(settings, 'ig-reels-pro', 'reels');
  assert.equal(specific?.customUrl, '/media/menu-icons/reels-pro.png');
  assert.equal(specific?.sizePercent, 130);

  const inherited = resolveIconOverrideForService(settings, 'ig-reels-basic', 'reels');
  assert.equal(inherited?.customUrl, '/media/menu-icons/reels-sub.svg');

  settings = removeIconOverrideEntry(settings, 'svc:ig-reels-pro');
  const reverted = resolveIconOverrideForService(settings, 'ig-reels-pro', 'reels');
  assert.equal(reverted?.customUrl, '/media/menu-icons/reels-sub.svg');
});

test('resolveIconOverrideForCategory and Home return exact targets', () => {
  let settings = createDefaultIconBackgroundSettings();
  settings = setIconOverrideEntry(settings, 'cat:cat-video-editing', {
    sourceType: 'custom',
    customUrl: '',
    sizePercent: 120,
    color: '#0EA5E9',
  });
  settings = setIconOverrideEntry(settings, 'home:home-nav-orders', {
    sourceType: 'custom',
    customUrl: '/media/menu-icons/orders.svg',
    sizePercent: 115,
    color: '#41D181',
  });

  assert.equal(resolveIconOverrideForCategory(settings, 'cat-video-editing')?.sizePercent, 120);
  assert.equal(resolveIconOverrideForCategory(settings, 'cat-instagram'), null);
  assert.equal(resolveIconOverrideForHome(settings, 'home-nav-orders')?.customUrl, '/media/menu-icons/orders.svg');
});

test('computeBackgroundLayerStyles separates blur & scale strictly for background layer', () => {
  const defaultStyles = computeBackgroundLayerStyles(null);
  assert.equal(defaultStyles.active, false);
  assert.equal(defaultStyles.imageFilter, 'none');
  assert.equal(defaultStyles.overlayOpacity, 0);

  const customStyles = computeBackgroundLayerStyles({
    mode: 'image',
    imageUrl: 'https://cdn.example.com/bg.webp',
    color: '#121B30',
    blurPx: 14,
    brightnessPercent: 80,
    overlayColor: '#0F172A',
    overlayOpacityPercent: 45,
  });
  assert.equal(customStyles.active, true);
  assert.equal(customStyles.hasImage, true);
  assert.equal(customStyles.imageFilter, 'blur(14px) brightness(80%)');
  assert.equal(customStyles.imageTransform, 'scale(1.08)');
  assert.equal(customStyles.overlayColor, '#0F172A');
  assert.equal(customStyles.overlayOpacity, 0.45);
});

test('draft clone & equality helper tracks unsaved changes accurately', () => {
  const saved = createDefaultIconBackgroundSettings();
  const draft = cloneIconBackgroundSettings(saved);
  assert.equal(areIconBackgroundSettingsEqual(saved, draft), true);

  const modified = setIconOverrideEntry(draft, 'home:home-nav-menu', {
    sourceType: 'custom',
    customUrl: '',
    sizePercent: 120,
    color: '#FFFFFF',
  });
  assert.equal(areIconBackgroundSettingsEqual(saved, modified), false);
  assert.equal(computeScaledIconPx(20, 150), 30);
});
