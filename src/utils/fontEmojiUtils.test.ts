import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ENGLISH_FONT_FAMILY,
  DEFAULT_GUJARATI_FONT_FAMILY,
  GUJARATI_UNICODE_RANGE,
  buildDynamicFontCss,
  createEmptyFontEmojiSettings,
  detectFontFormatFromName,
  insertEmojiTokenAtCursor,
  isSafeSvgContent,
  normalizeEmojiShortcode,
  normalizeFontEmojiSettings,
  parseTextWithCustomEmojis,
  validateEmojiFile,
  validateFontFile,
} from './fontEmojiUtils.ts';

test('detectFontFormatFromName and validateFontFile accept TTF, OTF, WOFF, and WOFF2 only', () => {
  assert.equal(detectFontFormatFromName('NotoGujarati.TTF'), 'ttf');
  assert.equal(detectFontFormatFromName('Display.otf'), 'otf');
  assert.equal(detectFontFormatFromName('Body.woff'), 'woff');
  assert.equal(detectFontFormatFromName('Modern.woff2'), 'woff2');
  assert.equal(detectFontFormatFromName('script.js'), null);

  assert.equal(validateFontFile({ name: 'Shruti.ttf', size: 120_000 }), null);
  assert.equal(validateFontFile({ name: 'Brand.otf', size: 80_000 }), null);
  assert.equal(validateFontFile({ name: 'Clean.woff', size: 50_000 }), null);
  assert.equal(validateFontFile({ name: 'Fast.woff2', size: 40_000 }), null);
  assert.ok(validateFontFile({ name: 'Empty.ttf', size: 0 }));
  assert.ok(validateFontFile({ name: 'Huge.ttf', size: 15 * 1024 * 1024 }));
  assert.ok(validateFontFile({ name: 'Virus.exe', size: 1024 }));
});

test('validateEmojiFile accepts PNG, JPG, WEBP, SVG, GIF and rejects invalid files', () => {
  assert.equal(validateEmojiFile({ name: 'smile.png', size: 10_000, type: 'image/png' }), null);
  assert.equal(validateEmojiFile({ name: 'party.jpg', size: 10_000, type: 'image/jpeg' }), null);
  assert.equal(validateEmojiFile({ name: 'spark.webp', size: 10_000, type: 'image/webp' }), null);
  assert.equal(validateEmojiFile({ name: 'badge.svg', size: 4_000, type: 'image/svg+xml' }), null);
  assert.equal(validateEmojiFile({ name: 'wave.gif', size: 20_000, type: 'image/gif' }), null);
  assert.ok(validateEmojiFile({ name: 'doc.pdf', size: 5_000, type: 'application/pdf' }));
  assert.ok(validateEmojiFile({ name: 'huge.png', size: 8 * 1024 * 1024, type: 'image/png' }));
});

test('isSafeSvgContent allows clean vector SVGs and blocks XSS vectors', () => {
  const cleanSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#5B4CE6"/></svg>';
  assert.equal(isSafeSvgContent(cleanSvg), true);

  assert.equal(isSafeSvgContent('<svg><script>alert(1)</script></svg>'), false);
  assert.equal(isSafeSvgContent('<svg onload="alert(1)"></svg>'), false);
  assert.equal(isSafeSvgContent('<svg><a href="javascript:alert(1)">x</a></svg>'), false);
  assert.equal(isSafeSvgContent('<svg><foreignObject><div>x</div></foreignObject></svg>'), false);
  assert.equal(isSafeSvgContent('not svg at all'), false);
});

test('normalizeFontEmojiSettings starts empty and enforces single active default per script', () => {
  const empty = normalizeFontEmojiSettings(undefined);
  assert.deepEqual(empty, createEmptyFontEmojiSettings());

  const normalized = normalizeFontEmojiSettings({
    gujaratiFonts: [
      {
        id: 'g1',
        name: 'Guj One',
        script: 'gujarati',
        format: 'ttf',
        fileUrl: '/media/fonts/123-abc.ttf',
        fileName: 'g1.ttf',
        fileSize: 50000,
        enabled: true,
        isDefault: true,
      },
      {
        id: 'g2',
        name: 'Guj Two',
        script: 'gujarati',
        format: 'otf',
        fileUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/g2.otf',
        fileName: 'g2.otf',
        fileSize: 60000,
        enabled: true,
        isDefault: true,
      },
      {
        id: 'bad',
        name: 'Unsafe',
        script: 'gujarati',
        format: 'ttf',
        fileUrl: 'javascript:alert(1)',
        fileName: 'bad.ttf',
        fileSize: 100,
        enabled: true,
        isDefault: true,
      },
    ],
    defaultGujaratiFontId: 'g2',
    englishFonts: [
      {
        id: 'e1',
        name: 'Disabled Default',
        script: 'english',
        format: 'woff',
        fileUrl: '/media/fonts/123-eng.woff',
        fileName: 'e1.woff',
        fileSize: 30000,
        enabled: false,
        isDefault: true,
      },
    ],
    defaultEnglishFontId: 'e1',
    emojis: [
      { id: 'em1', name: 'Heart', shortcode: 'Heart!', imageUrl: '/media/emojis/1-heart.png', enabled: true, displayOrder: 2 },
      { id: 'em2', name: 'Heart Copy', shortcode: 'heart', imageUrl: '/media/emojis/2-heart.svg', enabled: true, displayOrder: 1 },
    ],
  });

  assert.equal(normalized.gujaratiFonts.length, 2);
  assert.equal(normalized.defaultGujaratiFontId, 'g2');
  assert.equal(normalized.gujaratiFonts.filter((f) => f.isDefault).length, 1);
  assert.equal(normalized.defaultEnglishFontId, null);
  assert.equal(normalized.emojis[0].id, 'em2');
  assert.notEqual(normalized.emojis[0].shortcode, normalized.emojis[1].shortcode);
});

test('buildDynamicFontCss applies Gujarati unicode-range and English font together', () => {
  const css = buildDynamicFontCss({
    gujaratiFonts: [
      {
        id: 'g1',
        name: 'Guj Font',
        script: 'gujarati',
        format: 'ttf',
        fileUrl: '/media/fonts/guj.ttf',
        fileName: 'guj.ttf',
        fileSize: 40000,
        enabled: true,
        isDefault: true,
        createdAt: '',
        updatedAt: '',
      },
    ],
    englishFonts: [
      {
        id: 'e1',
        name: 'Eng Font',
        script: 'english',
        format: 'woff',
        fileUrl: '/media/fonts/eng.woff',
        fileName: 'eng.woff',
        fileSize: 30000,
        enabled: true,
        isDefault: true,
        createdAt: '',
        updatedAt: '',
      },
    ],
    defaultGujaratiFontId: 'g1',
    defaultEnglishFontId: 'e1',
    emojis: [],
  });

  assert.ok(css.includes(DEFAULT_GUJARATI_FONT_FAMILY));
  assert.ok(css.includes(DEFAULT_ENGLISH_FONT_FAMILY));
  assert.ok(css.includes(GUJARATI_UNICODE_RANGE));
  assert.ok(css.includes("format('truetype')"));
  assert.ok(css.includes("format('woff')"));
  assert.ok(css.includes('font-display: swap;'));
});

test('insertEmojiTokenAtCursor and parseTextWithCustomEmojis handle shortcodes safely', () => {
  assert.equal(normalizeEmojiShortcode('Happy Star!!'), 'happy_star');

  const inserted = insertEmojiTokenAtCursor('Hello World', 'happy_star', 5, 5);
  assert.equal(inserted.nextText, 'Hello :happy_star: World');

  const emojis = [
    {
      id: 'em1',
      name: 'Happy Star',
      shortcode: 'happy_star',
      imageUrl: '/media/emojis/star.png',
      fileName: 'star.png',
      mimeType: 'image/png',
      fileSize: 1000,
      enabled: true,
      displayOrder: 1,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const tokens = parseTextWithCustomEmojis('Hi :happy_star: :unknown: ok', emojis);
  assert.equal(tokens.length, 3);
  assert.deepEqual(tokens[0], { type: 'text', value: 'Hi ' });
  assert.equal(tokens[1].type, 'emoji');
  assert.deepEqual(tokens[2], { type: 'text', value: ' :unknown: ok' });
});
