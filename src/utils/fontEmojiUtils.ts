import type {
  CustomEmojiAsset,
  CustomFontAsset,
  FontEmojiSettings,
  FontFileFormat,
  FontScriptType,
} from '../types/design.ts';

export const MAX_FONT_BYTES = 12 * 1024 * 1024;
export const MAX_EMOJI_BYTES = 5 * 1024 * 1024;
export const MAX_FONTS_PER_SCRIPT = 40;
export const MAX_CUSTOM_EMOJIS = 200;

export const GUJARATI_UNICODE_RANGE = 'U+0A80-0AFF, U+200C-200D, U+25CC';
export const DEFAULT_GUJARATI_FONT_FAMILY = 'GD-Custom-Gujarati';
export const DEFAULT_ENGLISH_FONT_FAMILY = 'GD-Custom-English';

export const DEFAULT_FONT_EMOJI_SETTINGS: FontEmojiSettings = {
  gujaratiFonts: [],
  englishFonts: [],
  defaultGujaratiFontId: null,
  defaultEnglishFontId: null,
  emojis: [],
};

const ALLOWED_FONT_FORMATS = new Set<FontFileFormat>(['ttf', 'otf', 'woff', 'woff2']);
const ALLOWED_EMOJI_EXT_REGEX = /\.(png|jpe?g|webp|svg|gif)$/i;
const ALLOWED_EMOJI_MIMES = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
  'image/svg+xml',
  'image/gif',
]);

export function createEmptyFontEmojiSettings(): FontEmojiSettings {
  return {
    gujaratiFonts: [],
    englishFonts: [],
    defaultGujaratiFontId: null,
    defaultEnglishFontId: null,
    emojis: [],
  };
}

export function sanitizeSafeAssetUrl(raw: unknown, maxLen = 1000): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (trimmed.startsWith('/media/')) {
    return /^\/media\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed) ? trimmed : '';
  }
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(trimmed)) return trimmed;
  return '';
}

export function detectFontFormatFromName(fileName: string): FontFileFormat | null {
  const clean = String(fileName || '').trim().toLowerCase();
  if (clean.endsWith('.woff2')) return 'woff2';
  if (clean.endsWith('.woff')) return 'woff';
  if (clean.endsWith('.otf')) return 'otf';
  if (clean.endsWith('.ttf')) return 'ttf';
  return null;
}

export function getFontCssFormat(format: FontFileFormat): string {
  if (format === 'woff2') return 'woff2';
  if (format === 'woff') return 'woff';
  if (format === 'otf') return 'opentype';
  return 'truetype';
}

export function getFontMimeType(format: FontFileFormat): string {
  if (format === 'woff2') return 'font/woff2';
  if (format === 'woff') return 'font/woff';
  if (format === 'otf') return 'font/otf';
  return 'font/ttf';
}

export function sanitizeFontFileFormat(raw: unknown, fallbackFileName = ''): FontFileFormat | null {
  const normalized = String(raw || '').trim().toLowerCase() as FontFileFormat;
  if (ALLOWED_FONT_FORMATS.has(normalized)) return normalized;
  return detectFontFormatFromName(fallbackFileName);
}

export function validateFontFile(file: { name: string; size: number; type?: string }): string | null {
  if (!file) return 'Please select a font file.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'Selected font file is empty.';
  if (file.size > MAX_FONT_BYTES) {
    return 'Font file is larger than 12 MB. Please upload a smaller TTF, OTF, WOFF, or WOFF2 file.';
  }
  const format = detectFontFormatFromName(file.name);
  if (!format) {
    return 'Only TTF, OTF, WOFF, and WOFF2 font files are supported.';
  }
  return null;
}

export function validateEmojiFile(file: { name: string; size: number; type?: string }): string | null {
  if (!file) return 'Please select an emoji image file.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'Selected emoji file is empty.';
  if (file.size > MAX_EMOJI_BYTES) {
    return 'Emoji file is larger than 5 MB. Please upload a smaller image file.';
  }
  const mime = String(file.type || '').trim().toLowerCase();
  const extOk = ALLOWED_EMOJI_EXT_REGEX.test(String(file.name || '').trim());
  if (!extOk && (!mime || !ALLOWED_EMOJI_MIMES.has(mime))) {
    return 'Only PNG, JPG, WEBP, SVG, and GIF emoji files are supported.';
  }
  if (mime && !ALLOWED_EMOJI_MIMES.has(mime) && !extOk) {
    return 'Only PNG, JPG, WEBP, SVG, and GIF emoji files are supported.';
  }
  return null;
}

/**
 * Guards against XSS payloads in uploaded SVG emoji files.
 * Rejects script tags, foreignObject, inline event handlers, and javascript:/data:text/html URIs.
 */
export function isSafeSvgContent(svgText: string): boolean {
  const raw = String(svgText || '').trim();
  if (!raw || raw.length > MAX_EMOJI_BYTES) return false;
  if (!/<svg[\s>]/i.test(raw) || !/<\/svg>/i.test(raw)) return false;
  if (/<\s*script\b/i.test(raw)) return false;
  if (/<\s*foreignObject\b/i.test(raw)) return false;
  if (/<\s*iframe\b/i.test(raw)) return false;
  if (/<\s*object\b/i.test(raw)) return false;
  if (/<\s*embed\b/i.test(raw)) return false;
  if (/\bon[a-z]+\s*=/i.test(raw)) return false;
  if (/javascript\s*:/i.test(raw)) return false;
  if (/vbscript\s*:/i.test(raw)) return false;
  if (/data\s*:\s*text\/html/i.test(raw)) return false;
  return true;
}

export function deriveDisplayNameFromFileName(fileName: string, fallback = 'Untitled'): string {
  const base = String(fileName || '')
    .trim()
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return fallback;
  return base.slice(0, 60);
}

export function normalizeEmojiShortcode(rawName: string, fallback = 'emoji'): string {
  const slug = String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/^:+|:+$/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return slug || fallback;
}

export function formatShortcodeToken(shortcode: string): string {
  return `:${normalizeEmojiShortcode(shortcode)}:`;
}

export function sanitizeFontAsset(
  raw: unknown,
  script: FontScriptType,
  fallbackIndex = 0
): CustomFontAsset | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<CustomFontAsset>;
  const fileUrl = sanitizeSafeAssetUrl(item.fileUrl);
  if (!fileUrl) return null;
  const fileName = String(item.fileName || '').trim().slice(0, 140) || `font_${fallbackIndex + 1}.ttf`;
  const format = sanitizeFontFileFormat(item.format, fileName) || sanitizeFontFileFormat(null, fileUrl);
  if (!format) return null;

  const id =
    String(item.id || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64) || `${script}_font_${fallbackIndex + 1}`;
  const name =
    String(item.name || '').trim().slice(0, 80) || deriveDisplayNameFromFileName(fileName, `Font ${fallbackIndex + 1}`);
  const fileSize = Number.isFinite(Number(item.fileSize))
    ? Math.max(0, Math.round(Number(item.fileSize)))
    : 0;
  const nowIso = new Date().toISOString();

  return {
    id,
    name,
    script,
    format,
    fileUrl,
    fileName,
    fileSize,
    enabled: item.enabled !== false,
    isDefault: Boolean(item.isDefault),
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt.slice(0, 40) : nowIso,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt.slice(0, 40) : nowIso,
  };
}

export function sanitizeEmojiAsset(
  raw: unknown,
  fallbackIndex = 0
): CustomEmojiAsset | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<CustomEmojiAsset>;
  const imageUrl = sanitizeSafeAssetUrl(item.imageUrl);
  if (!imageUrl) return null;

  const id =
    String(item.id || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64) || `emoji_${fallbackIndex + 1}`;
  const fileName = String(item.fileName || '').trim().slice(0, 140) || `emoji_${fallbackIndex + 1}.png`;
  const name =
    String(item.name || '').trim().slice(0, 60) || deriveDisplayNameFromFileName(fileName, `Emoji ${fallbackIndex + 1}`);
  const shortcode = normalizeEmojiShortcode(item.shortcode || name, `emoji_${fallbackIndex + 1}`);
  const mimeType = String(item.mimeType || '').trim().slice(0, 60) || 'image/png';
  const fileSize = Number.isFinite(Number(item.fileSize))
    ? Math.max(0, Math.round(Number(item.fileSize)))
    : 0;
  const rawOrder = Number(item.displayOrder);
  const displayOrder = Number.isFinite(rawOrder)
    ? Math.max(0, Math.min(10000, Math.round(rawOrder)))
    : fallbackIndex + 1;
  const nowIso = new Date().toISOString();

  return {
    id,
    name,
    shortcode,
    imageUrl,
    fileName,
    mimeType,
    fileSize,
    enabled: item.enabled !== false,
    displayOrder,
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt.slice(0, 40) : nowIso,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt.slice(0, 40) : nowIso,
  };
}

function reconcileScriptDefaults(
  fonts: CustomFontAsset[],
  preferredDefaultId: string | null | undefined
): { fonts: CustomFontAsset[]; defaultId: string | null } {
  const cleanPreferred = typeof preferredDefaultId === 'string' ? preferredDefaultId.trim() : '';
  let resolvedId: string | null = null;

  if (cleanPreferred && fonts.some((f) => f.id === cleanPreferred && f.enabled)) {
    resolvedId = cleanPreferred;
  } else {
    const flagged = fonts.find((f) => f.isDefault && f.enabled);
    resolvedId = flagged ? flagged.id : null;
  }

  return {
    defaultId: resolvedId,
    fonts: fonts.map((f) => ({
      ...f,
      isDefault: resolvedId !== null && f.id === resolvedId,
    })),
  };
}

export function normalizeFontEmojiSettings(raw: unknown): FontEmojiSettings {
  if (!raw || typeof raw !== 'object') {
    return createEmptyFontEmojiSettings();
  }
  const obj = raw as Partial<FontEmojiSettings>;

  const rawGujarati = Array.isArray(obj.gujaratiFonts)
    ? obj.gujaratiFonts
        .slice(0, MAX_FONTS_PER_SCRIPT)
        .map((entry, idx) => sanitizeFontAsset(entry, 'gujarati', idx))
        .filter((item): item is CustomFontAsset => item !== null)
    : [];

  const rawEnglish = Array.isArray(obj.englishFonts)
    ? obj.englishFonts
        .slice(0, MAX_FONTS_PER_SCRIPT)
        .map((entry, idx) => sanitizeFontAsset(entry, 'english', idx))
        .filter((item): item is CustomFontAsset => item !== null)
    : [];

  const guj = reconcileScriptDefaults(rawGujarati, obj.defaultGujaratiFontId);
  const eng = reconcileScriptDefaults(rawEnglish, obj.defaultEnglishFontId);

  const usedShortcodes = new Set<string>();
  const emojis = Array.isArray(obj.emojis)
    ? obj.emojis
        .slice(0, MAX_CUSTOM_EMOJIS)
        .map((entry, idx) => sanitizeEmojiAsset(entry, idx))
        .filter((item): item is CustomEmojiAsset => item !== null)
        .map((emoji) => {
          let code = emoji.shortcode;
          let suffix = 2;
          while (usedShortcodes.has(code)) {
            code = `${emoji.shortcode.slice(0, 26)}_${suffix++}`;
          }
          usedShortcodes.add(code);
          return code === emoji.shortcode ? emoji : { ...emoji, shortcode: code };
        })
        .sort((a, b) => a.displayOrder - b.displayOrder)
    : [];

  return {
    gujaratiFonts: guj.fonts,
    englishFonts: eng.fonts,
    defaultGujaratiFontId: guj.defaultId,
    defaultEnglishFontId: eng.defaultId,
    emojis,
  };
}

export function getPreviewFontFamilyName(font: Pick<CustomFontAsset, 'id' | 'script'>): string {
  const safeId = font.id.replace(/[^a-zA-Z0-9_-]/g, '');
  return `GD-Preview-${font.script}-${safeId}`;
}

function escapeCssUrl(url: string): string {
  return url.replace(/['"\\()]/g, '\\$&');
}

export function getActiveDefaultFont(
  settings: FontEmojiSettings | undefined | null,
  script: FontScriptType
): CustomFontAsset | null {
  if (!settings) return null;
  const list = script === 'gujarati' ? settings.gujaratiFonts : settings.englishFonts;
  const defaultId =
    script === 'gujarati' ? settings.defaultGujaratiFontId : settings.defaultEnglishFontId;
  if (!defaultId) return null;
  return list.find((f) => f.id === defaultId && f.enabled) || null;
}

/**
 * Generates dynamic @font-face rules for active default Gujarati & English fonts
 * (plus optional preview faces for Admin Panel previews).
 * Uses Gujarati unicode-range so both scripts render seamlessly side-by-side.
 */
export function buildDynamicFontCss(
  rawSettings: FontEmojiSettings | undefined | null,
  options: { includePreviewFaces?: boolean } = {}
): string {
  const settings = normalizeFontEmojiSettings(rawSettings);
  const rules: string[] = [];

  const activeGujarati = getActiveDefaultFont(settings, 'gujarati');
  const activeEnglish = getActiveDefaultFont(settings, 'english');

  if (activeGujarati) {
    rules.push(
      `@font-face {\n` +
        `  font-family: '${DEFAULT_GUJARATI_FONT_FAMILY}';\n` +
        `  src: url('${escapeCssUrl(activeGujarati.fileUrl)}') format('${getFontCssFormat(activeGujarati.format)}');\n` +
        `  font-weight: 100 900;\n` +
        `  font-style: normal;\n` +
        `  font-display: swap;\n` +
        `  unicode-range: ${GUJARATI_UNICODE_RANGE};\n` +
        `}`
    );
  }

  if (activeEnglish) {
    rules.push(
      `@font-face {\n` +
        `  font-family: '${DEFAULT_ENGLISH_FONT_FAMILY}';\n` +
        `  src: url('${escapeCssUrl(activeEnglish.fileUrl)}') format('${getFontCssFormat(activeEnglish.format)}');\n` +
        `  font-weight: 100 900;\n` +
        `  font-style: normal;\n` +
        `  font-display: swap;\n` +
        `}`
    );
  }

  if (options.includePreviewFaces) {
    for (const font of [...settings.gujaratiFonts, ...settings.englishFonts]) {
      const rangeLine =
        font.script === 'gujarati' ? `  unicode-range: ${GUJARATI_UNICODE_RANGE};\n` : '';
      rules.push(
        `@font-face {\n` +
          `  font-family: '${getPreviewFontFamilyName(font)}';\n` +
          `  src: url('${escapeCssUrl(font.fileUrl)}') format('${getFontCssFormat(font.format)}');\n` +
          `  font-weight: 100 900;\n` +
          `  font-style: normal;\n` +
          `  font-display: swap;\n` +
          rangeLine +
          `}`
      );
    }
  }

  if (activeGujarati || activeEnglish) {
    const bodyStackParts: string[] = [];
    const displayStackParts: string[] = [];
    if (activeGujarati) {
      bodyStackParts.push(`'${DEFAULT_GUJARATI_FONT_FAMILY}'`);
      displayStackParts.push(`'${DEFAULT_GUJARATI_FONT_FAMILY}'`);
    }
    if (activeEnglish) {
      bodyStackParts.push(`'${DEFAULT_ENGLISH_FONT_FAMILY}'`);
      displayStackParts.push(`'${DEFAULT_ENGLISH_FONT_FAMILY}'`);
    }

    const bodyFallback =
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif";
    const displayFallback =
      "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Plus Jakarta Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif";

    const bodyFamily = `${bodyStackParts.join(', ')}, ${bodyFallback}`;
    const displayFamily = `${displayStackParts.join(', ')}, ${displayFallback}`;

    rules.push(
      `:root {\n` +
        `  --gd-font-body: ${bodyFamily};\n` +
        `  --gd-font-display: ${displayFamily};\n` +
        `}\n` +
        `html, body, input, textarea, select, button {\n` +
        `  font-family: ${bodyFamily};\n` +
        `}\n` +
        `h1, h2, h3, h4, .font-display {\n` +
        `  font-family: ${displayFamily};\n` +
        `}`
    );
  }

  return rules.join('\n\n');
}

export function getEnabledEmojis(rawSettings: FontEmojiSettings | undefined | null): CustomEmojiAsset[] {
  if (!rawSettings || !Array.isArray(rawSettings.emojis)) return [];
  return rawSettings.emojis
    .filter((e) => e && e.enabled !== false && Boolean(sanitizeSafeAssetUrl(e.imageUrl)))
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function insertEmojiTokenAtCursor(
  currentText: string,
  shortcode: string,
  selectionStart?: number | null,
  selectionEnd?: number | null
): { nextText: string; nextCursor: number } {
  const token = formatShortcodeToken(shortcode);
  const text = String(currentText || '');
  const start =
    typeof selectionStart === 'number' && selectionStart >= 0 && selectionStart <= text.length
      ? selectionStart
      : text.length;
  const end =
    typeof selectionEnd === 'number' && selectionEnd >= start && selectionEnd <= text.length
      ? selectionEnd
      : start;

  const before = text.slice(0, start);
  const after = text.slice(end);
  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
  const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
  const inserted = `${needsLeadingSpace ? ' ' : ''}${token}${needsTrailingSpace ? ' ' : ''}`;
  return {
    nextText: `${before}${inserted}${after}`,
    nextCursor: start + inserted.length,
  };
}

export type RichEmojiToken =
  | { type: 'text'; value: string }
  | { type: 'emoji'; emoji: CustomEmojiAsset };

/**
 * Splits plain text into safe text & custom emoji image segments without dangerouslySetInnerHTML.
 */
export function parseTextWithCustomEmojis(
  text: string,
  emojis: CustomEmojiAsset[]
): RichEmojiToken[] {
  const input = String(text || '');
  if (!input) return [];
  const enabledMap = new Map<string, CustomEmojiAsset>();
  for (const emoji of emojis) {
    if (emoji && emoji.enabled !== false && emoji.shortcode && sanitizeSafeAssetUrl(emoji.imageUrl)) {
      enabledMap.set(emoji.shortcode.toLowerCase(), emoji);
    }
  }
  if (enabledMap.size === 0) {
    return [{ type: 'text', value: input }];
  }

  const tokens: RichEmojiToken[] = [];
  const regex = /:([a-z0-9_]{1,32}):/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(input)) !== null) {
    const matchedCode = match[1].toLowerCase();
    const emoji = enabledMap.get(matchedCode);
    if (!emoji) continue;
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    tokens.push({ type: 'emoji', emoji });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}

export function formatFileSizeLabel(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}
