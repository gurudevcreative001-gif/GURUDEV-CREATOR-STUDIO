import test from 'node:test';
import assert from 'node:assert/strict';
import type { CustomFontAsset, CustomFontSettings } from '../types/design.ts';
import {
  buildCustomFontCssVariables,
  buildCustomFontFaceCss,
  clearFontAssignments,
  deleteCustomFont,
  getSafeFontFamilyId,
  hasActiveCustomFontOverrides,
  mapAppViewToFontPageKey,
  MAX_CUSTOM_FONT_BYTES,
  normalizeCustomFontSettings,
  resolveCustomFontStackForTarget,
  toggleCustomFontEnabled,
  upsertCustomFont,
  validateCustomFontFile,
} from './customFontUtils.ts';
import {
  detectFontFormatFromName,
  getFontCssFormat,
  getFontMimeType,
  GUJARATI_UNICODE_RANGE,
} from './fontEmojiUtils.ts';

function makeFont(overrides: Partial<CustomFontAsset> = {}): CustomFontAsset {
  return {
    id: 'font_gu_1',
    name: 'Shruti Custom',
    script: 'gujarati',
    format: 'woff2',
    fileUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/public-assets%2Ffonts%2Fshruti.woff2?alt=media',
    fileName: 'shruti.woff2',
    fileSize: 42000,
    enabled: true,
    isDefault: false,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

test('font format detection, MIME types, and CSS format strings support ttf, otf, woff, woff2', () => {
  assert.equal(detectFontFormatFromName('NotoSans.ttf'), 'ttf');
  assert.equal(detectFontFormatFromName('Brand.OTF'), 'otf');
  assert.equal(detectFontFormatFromName('Heading.woff'), 'woff');
  assert.equal(detectFontFormatFromName('Modern.woff2'), 'woff2');
  assert.equal(detectFontFormatFromName('evil.exe'), null);
  assert.equal(detectFontFormatFromName('script.svg'), null);

  assert.equal(getFontCssFormat('ttf'), 'truetype');
  assert.equal(getFontCssFormat('otf'), 'opentype');
  assert.equal(getFontCssFormat('woff'), 'woff');
  assert.equal(getFontCssFormat('woff2'), 'woff2');

  assert.equal(getFontMimeType('ttf'), 'font/ttf');
  assert.equal(getFontMimeType('otf'), 'font/otf');
  assert.equal(getFontMimeType('woff'), 'font/woff');
  assert.equal(getFontMimeType('woff2'), 'font/woff2');
});

test('validateCustomFontFile enforces allowed extensions, non-empty size, and 10 MB limit', () => {
  assert.equal(validateCustomFontFile({ name: 'a.ttf', size: 1024 }), null);
  assert.equal(validateCustomFontFile({ name: 'a.otf', size: 1024 }), null);
  assert.equal(validateCustomFontFile({ name: 'a.woff', size: 1024 }), null);
  assert.equal(validateCustomFontFile({ name: 'a.woff2', size: 1024 }), null);
  assert.match(validateCustomFontFile({ name: 'a.woff2', size: 0 }) || '', /empty/i);
  assert.match(
    validateCustomFontFile({ name: 'a.ttf', size: MAX_CUSTOM_FONT_BYTES + 1 }) || '',
    /10 MB/i
  );
  assert.match(validateCustomFontFile({ name: 'photo.png', size: 2048 }) || '', /Unsupported/i);
});

test('normalizeCustomFontSettings rejects unsafe URLs and strips dangling/disabled references', () => {
  const gu = makeFont({ id: 'gu1', script: 'gujarati', enabled: true });
  const en = makeFont({
    id: 'en1',
    name: 'English Font',
    script: 'english',
    format: 'ttf',
    fileUrl: '/media/fonts/123-abc.ttf',
    enabled: false,
  });
  const badUrl = makeFont({
    id: 'bad1',
    fileUrl: 'javascript:alert(1)',
  });
  const dataUrl = makeFont({
    id: 'bad2',
    fileUrl: 'data:font/woff2;base64,AAAA',
  });

  const normalized = normalizeCustomFontSettings({
    fonts: [gu, en, badUrl, dataUrl],
    defaultFontId: 'en1',
    defaultGujaratiFontId: 'gu1',
    defaultEnglishFontId: 'missing_id',
    roleFonts: {
      heading: 'gu1',
      button: 'en1',
      unknownRole: 'gu1',
    },
    pageFonts: {
      home: 'gu1',
      services: 'en1',
    },
  });

  assert.equal(normalized.fonts.length, 2);
  assert.equal(normalized.defaultFontId, null);
  assert.equal(normalized.defaultGujaratiFontId, 'gu1');
  assert.equal(normalized.defaultEnglishFontId, null);
  assert.deepEqual(normalized.roleFonts, { heading: 'gu1' });
  assert.deepEqual(normalized.pageFonts, { home: 'gu1' });
});

test('buildCustomFontFaceCss never injects raw user font names and applies unicode-range cleanly', () => {
  const evilName = "X'; } body { display:none; } /*";
  const gu = makeFont({
    id: 'gu_safe',
    name: evilName,
    script: 'gujarati',
    format: 'woff2',
    fileUrl: 'https://cdn.example.com/gu.woff2',
  });
  const en = makeFont({
    id: 'en_safe',
    name: 'Clean English',
    script: 'english',
    format: 'otf',
    fileUrl: 'https://cdn.example.com/en.otf',
  });
  const settings: CustomFontSettings = {
    fonts: [gu, en],
    defaultFontId: null,
    defaultGujaratiFontId: 'gu_safe',
    defaultEnglishFontId: 'en_safe',
    roleFonts: {},
    pageFonts: {},
  };

  const css = buildCustomFontFaceCss(settings);
  assert.ok(!css.includes('display:none'), 'CSS injection must be impossible');
  assert.ok(css.includes(getSafeFontFamilyId(gu, 'gujarati')));
  assert.ok(css.includes(getSafeFontFamilyId(en, 'english')));
  assert.ok(css.includes(GUJARATI_UNICODE_RANGE));
  assert.ok(css.includes("format('woff2')"));
  assert.ok(css.includes("format('opentype')"));
  assert.ok(css.includes('font-display: swap;'));
});

test('role, page, script defaults, and website default resolve in proper priority order', () => {
  const globalFont = makeFont({ id: 'global', script: 'both', format: 'woff' });
  const guFont = makeFont({ id: 'gu', script: 'gujarati', format: 'ttf' });
  const enFont = makeFont({ id: 'en', script: 'english', format: 'otf' });
  const pageFont = makeFont({ id: 'pg', script: 'both', format: 'woff2' });
  const roleFont = makeFont({ id: 'rl', script: 'both', format: 'woff2' });

  const settings: CustomFontSettings = {
    fonts: [globalFont, guFont, enFont, pageFont, roleFont],
    defaultFontId: 'global',
    defaultGujaratiFontId: 'gu',
    defaultEnglishFontId: 'en',
    pageFonts: { services: 'pg' },
    roleFonts: { price: 'rl' },
  };

  const priceStack = resolveCustomFontStackForTarget(settings, {
    pageKey: 'services',
    role: 'price',
  });
  assert.ok(priceStack);
  const idxRole = priceStack.indexOf(getSafeFontFamilyId(roleFont, 'full'));
  const idxPage = priceStack.indexOf(getSafeFontFamilyId(pageFont, 'full'));
  const idxGu = priceStack.indexOf(getSafeFontFamilyId(guFont, 'gujarati'));
  const idxEn = priceStack.indexOf(getSafeFontFamilyId(enFont, 'english'));
  const idxGlobal = priceStack.indexOf(getSafeFontFamilyId(globalFont, 'full'));
  assert.ok(idxRole < idxPage && idxPage < idxGu && idxGu < idxEn && idxEn < idxGlobal);

  const vars = buildCustomFontCssVariables(settings, 'services');
  assert.ok(vars['--gd-cf-body']);
  assert.ok(vars['--gd-cf-price']);
  assert.deepEqual(buildCustomFontCssVariables(settings, 'admin'), {});
  assert.equal(hasActiveCustomFontOverrides(settings, 'admin'), false);
  assert.equal(hasActiveCustomFontOverrides(settings, 'home'), true);
});

test('upsert, toggle enabled, delete, and clear assignments keep state consistent', () => {
  const f1 = makeFont({ id: 'f1', script: 'both' });
  let state = upsertCustomFont(undefined, f1);
  state = { ...state, defaultFontId: 'f1', roleFonts: { heading: 'f1' }, pageFonts: { home: 'f1' } };

  state = toggleCustomFontEnabled(state, 'f1', false);
  assert.equal(state.defaultFontId, null);
  assert.deepEqual(state.roleFonts, {});
  assert.deepEqual(state.pageFonts, {});
  assert.equal(hasActiveCustomFontOverrides(state, 'home'), false);

  state = toggleCustomFontEnabled(state, 'f1', true);
  state = { ...state, defaultFontId: 'f1', roleFonts: { button: 'f1' } };
  state = clearFontAssignments(state);
  assert.equal(state.fonts.length, 1);
  assert.equal(state.defaultFontId, null);
  assert.deepEqual(state.roleFonts, {});

  state = { ...state, defaultFontId: 'f1' };
  state = deleteCustomFont(state, 'f1');
  assert.equal(state.fonts.length, 0);
  assert.equal(state.defaultFontId, null);
  assert.equal(mapAppViewToFontPageKey('admin'), null);
  assert.equal(mapAppViewToFontPageKey('service-detail'), 'service-detail');
  assert.equal(mapAppViewToFontPageKey('order-form'), 'order-form');
  assert.equal(mapAppViewToFontPageKey('payment'), 'payment');
});
