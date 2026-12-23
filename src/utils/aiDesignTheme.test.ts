import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiThemeCssVariables,
  DEFAULT_DESIGN_THEME,
  normalizeAiDesignTheme,
  normalizeHexColor,
  parseAiThemeJsonResponse,
  parseReferenceImageDataUrl,
  pickAccessibleTextColor,
} from './aiDesignTheme.ts';

test('normalizeHexColor handles 3-digit, 6-digit, and rejects CSS injection', () => {
  assert.equal(normalizeHexColor('#abc', '#000000'), '#AABBCC');
  assert.equal(normalizeHexColor(' #4c63ff ', '#000000'), '#4C63FF');
  assert.equal(normalizeHexColor('red; background:url(javascript:alert(1))', '#121B30'), '#121B30');
  assert.equal(normalizeHexColor('expression(alert(1))', '#121B30'), '#121B30');
  assert.equal(normalizeHexColor(null, '#4975B9'), '#4975B9');
});

test('normalizeAiDesignTheme clamps numeric ranges, sanitizes strings, and enforces enums', () => {
  const dirty = {
    enabled: true,
    styleName: 'My <script>alert(1)</script> Theme\nExtra',
    moodSummary: 'X'.repeat(400),
    headerBgStart: 'invalid',
    headerBgEnd: '#123',
    cardRadiusPx: 999,
    cardPaddingPx: 2,
    cardGapPx: -10,
    cardShadow: 'mega-glow',
    buttonStyle: 'pill',
    buttonRadiusPx: 10,
    displayFont: 'evil-font-url',
    bodyFont: 'poppins',
    headingSizePx: 100,
    cardTitleSizePx: 5,
    priceSizePx: 99,
    layoutMode: 'masonry',
    ghostKey: 'should-be-dropped',
  };

  const theme = normalizeAiDesignTheme(dirty);
  assert.equal(theme.enabled, true);
  assert.equal(theme.styleName.includes('<'), false);
  assert.equal(theme.styleName.includes('>'), false);
  assert.equal(theme.moodSummary.length, 240);
  assert.equal(theme.headerBgStart, DEFAULT_DESIGN_THEME.headerBgStart);
  assert.equal(theme.headerBgEnd, '#112233');
  assert.equal(theme.cardRadiusPx, 40);
  assert.equal(theme.cardPaddingPx, 8);
  assert.equal(theme.cardGapPx, 4);
  assert.equal(theme.cardShadow, DEFAULT_DESIGN_THEME.cardShadow);
  assert.equal(theme.buttonStyle, 'pill');
  assert.equal(theme.buttonRadiusPx, 999);
  assert.equal(theme.displayFont, 'system-sans');
  assert.equal(theme.bodyFont, 'poppins');
  assert.equal(theme.headingSizePx, 40);
  assert.equal(theme.cardTitleSizePx, 12);
  assert.equal(theme.priceSizePx, 28);
  assert.equal(theme.layoutMode, 'list');
  assert.equal('ghostKey' in theme, false);
});

test('parseAiThemeJsonResponse parses fenced JSON, forces enabled=false, and preserves default heading text', () => {
  const raw = '```json\n' + JSON.stringify({
    enabled: true,
    styleName: 'Sunset Minimal',
    moodSummary: 'Warm coral and cream cards with soft rounded buttons.',
    headerBgStart: '#1F1635',
    headerBgEnd: '#3B2860',
    headerTextColor: '#FFFFFF',
    canvasBgStart: '#FFF5F0',
    canvasBgMid: '#FFE4D6',
    canvasBgEnd: '#FFC9B5',
    cardBgColor: '#FFFFFF',
    cardBorderColor: '#FF7B54',
    cardShadow: 'medium',
    cardRadiusPx: 20,
    cardPaddingPx: 18,
    cardGapPx: 14,
    headingColor: '#1F1635',
    bodyTextColor: '#2D243B',
    priceColor: '#D946EF',
    badgeBgColor: '#EF4444',
    badgeTextColor: '#FFFFFF',
    buttonBgColor: '#7C3AED',
    buttonTextColor: '#FFFFFF',
    buttonStyle: 'pill',
    buttonRadiusPx: 999,
    displayFont: 'plus-jakarta',
    bodyFont: 'inter',
    headingSizePx: 28,
    cardTitleSizePx: 16,
    priceSizePx: 18,
    layoutMode: 'grid',
    quantityHeadingText: 'Competitor Brand Name',
  }) + '\n```';

  const draft = parseAiThemeJsonResponse(raw, 'sample.jpg');
  assert.equal(draft.enabled, false, 'AI draft must NEVER auto-publish without Admin approval');
  assert.equal(draft.styleName, 'Sunset Minimal');
  assert.equal(draft.sourceImageLabel, 'sample.jpg');
  assert.equal(draft.quantityHeadingText, DEFAULT_DESIGN_THEME.quantityHeadingText);
  assert.equal(draft.layoutMode, 'grid');
  assert.equal(draft.cardRadiusPx, 20);
});

test('parseAiThemeJsonResponse rejects invalid or empty payloads loudly', () => {
  assert.throws(() => parseAiThemeJsonResponse(''), /empty/i);
  assert.throws(() => parseAiThemeJsonResponse('not json'), /parsed/i);
  assert.throws(() => parseAiThemeJsonResponse('[1,2,3]'), /theme object/i);
});

test('buildAiThemeCssVariables returns empty object when disabled and full vars when enabled', () => {
  assert.deepEqual(buildAiThemeCssVariables(null), {});
  assert.deepEqual(buildAiThemeCssVariables(DEFAULT_DESIGN_THEME), {});

  const vars = buildAiThemeCssVariables({
    ...DEFAULT_DESIGN_THEME,
    enabled: true,
    priceColor: '#7C3AED',
    cardRadiusPx: 24,
  });
  assert.equal(vars['--ai-price-color'], '#7C3AED');
  assert.equal(vars['--ai-card-radius'], '24px');
  assert.equal(vars['--ai-header-start'], '#0D1526');
});

test('parseReferenceImageDataUrl validates allowed MIME types and rejects svg/scripts', () => {
  const validPng = `data:image/png;base64,${'A'.repeat(64)}`;
  const parsed = parseReferenceImageDataUrl(validPng);
  assert.ok(parsed);
  assert.equal(parsed?.mimeType, 'image/png');
  assert.equal(parsed?.base64Data.length, 64);

  assert.equal(parseReferenceImageDataUrl(`data:image/svg+xml;base64,${'A'.repeat(64)}`), null);
  assert.equal(parseReferenceImageDataUrl('javascript:alert(1)'), null);
  assert.equal(parseReferenceImageDataUrl('data:image/png;base64,short'), null);
});

test('pickAccessibleTextColor picks dark ink on light backgrounds and white ink on dark ones', () => {
  assert.equal(pickAccessibleTextColor('#FFFFFF'), '#0F172A');
  assert.equal(pickAccessibleTextColor('#0D1526'), '#FFFFFF');
});
