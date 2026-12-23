import type {
  AppView,
  CustomFontAsset,
  CustomFontSettings,
  FontElementRole,
  FontFileFormat,
  FontPageKey,
  FontScriptType,
} from '../types/design.ts';
import {
  deriveDisplayNameFromFileName,
  detectFontFormatFromName,
  getFontCssFormat,
  getFontMimeType,
  GUJARATI_UNICODE_RANGE,
  sanitizeFontFileFormat,
  sanitizeSafeAssetUrl,
} from './fontEmojiUtils.ts';

export const MAX_CUSTOM_FONTS = 40;
export const MAX_CUSTOM_FONT_BYTES = 10 * 1024 * 1024;
export const ENGLISH_UNICODE_RANGE =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+20B9, U+2122, U+2190-21FF, U+2212, U+2215';

export const SYSTEM_BODY_FONT_FALLBACK =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif";

export const SYSTEM_DISPLAY_FONT_FALLBACK =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Plus Jakarta Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif";

export const FONT_SCRIPT_OPTIONS: ReadonlyArray<{
  value: FontScriptType;
  label: string;
  gujaratiLabel: string;
  description: string;
}> = [
  {
    value: 'both',
    label: 'Both (Gujarati + English)',
    gujaratiLabel: 'બંને (ગુજરાતી + English)',
    description: 'Applies to all characters across the selected target.',
  },
  {
    value: 'gujarati',
    label: 'Gujarati Only',
    gujaratiLabel: 'ફક્ત ગુજરાતી',
    description: 'Applies only to Gujarati Unicode text (U+0A80–0AFF).',
  },
  {
    value: 'english',
    label: 'English Only',
    gujaratiLabel: 'ફક્ત English',
    description: 'Applies only to Latin letters, numbers, and ₹ symbols.',
  },
];

export const FONT_ELEMENT_ROLE_OPTIONS: ReadonlyArray<{
  key: FontElementRole;
  label: string;
  gujaratiLabel: string;
  sampleEn: string;
  sampleGu: string;
}> = [
  {
    key: 'heading',
    label: 'Heading',
    gujaratiLabel: 'હેડિંગ (Heading)',
    sampleEn: 'Premium Creative Services',
    sampleGu: 'પ્રીમિયમ ક્રિએટિવ સર્વિસિસ',
  },
  {
    key: 'serviceName',
    label: 'Service Name',
    gujaratiLabel: 'સર્વિસનું નામ (Service Name)',
    sampleEn: 'Instagram Reel Video Editing',
    sampleGu: 'ઇન્સ્ટાગ્રામ રીલ વિડિઓ એડિટિંગ',
  },
  {
    key: 'description',
    label: 'Description',
    gujaratiLabel: 'વિગત / ડિસ્ક્રિપ્શન (Description)',
    sampleEn: 'High-impact designs delivered fast for your brand and social growth.',
    sampleGu: 'તમારી બ્રાન્ડ અને સોશિયલ ગ્રોથ માટે આકર્ષક અને ઝડપી ડિઝાઇન.',
  },
  {
    key: 'button',
    label: 'Button',
    gujaratiLabel: 'બટન (Button)',
    sampleEn: 'Order Now',
    sampleGu: 'હવે ઓર્ડર કરો',
  },
  {
    key: 'price',
    label: 'Price',
    gujaratiLabel: 'કિંમત (Price)',
    sampleEn: '₹499 / ₹1,299',
    sampleGu: '₹૪૯૯ / ₹૧,૨૯૯',
  },
];

export const FONT_PAGE_OPTIONS: ReadonlyArray<{
  key: FontPageKey;
  label: string;
  gujaratiLabel: string;
}> = [
  { key: 'home', label: 'Home Screen', gujaratiLabel: 'હોમ સ્ક્રીન' },
  { key: 'services', label: 'Services List', gujaratiLabel: 'સર્વિસ લિસ્ટ' },
  { key: 'service-detail', label: 'Service Details', gujaratiLabel: 'સર્વિસ વિગત' },
  { key: 'order-form', label: 'Order Form', gujaratiLabel: 'ઓર્ડર ફોર્મ' },
  { key: 'payment', label: 'Payment Page', gujaratiLabel: 'પેમેન્ટ પેજ' },
  { key: 'my-orders', label: 'My Orders', gujaratiLabel: 'મારા ઓર્ડર્સ' },
  { key: 'profile', label: 'Profile Page', gujaratiLabel: 'પ્રોફાઇલ પેજ' },
  { key: 'info', label: 'Info / Policy Pages', gujaratiLabel: 'માહિતી પેજ' },
];

const VALID_ROLE_KEYS = new Set<FontElementRole>(
  FONT_ELEMENT_ROLE_OPTIONS.map((r) => r.key)
);
const VALID_PAGE_KEYS = new Set<FontPageKey>(
  FONT_PAGE_OPTIONS.map((p) => p.key)
);

export function createEmptyCustomFontSettings(): CustomFontSettings {
  return {
    fonts: [],
    defaultFontId: null,
    defaultGujaratiFontId: null,
    defaultEnglishFontId: null,
    roleFonts: {},
    pageFonts: {},
  };
}

export function mapAppViewToFontPageKey(view: AppView): FontPageKey | null {
  switch (view) {
    case 'home':
      return 'home';
    case 'services':
      return 'services';
    case 'service-detail':
      return 'service-detail';
    case 'order-form':
      return 'order-form';
    case 'payment':
    case 'confirm':
      return 'payment';
    case 'my-orders':
      return 'my-orders';
    case 'profile':
      return 'profile';
    case 'about':
    case 'contact':
    case 'payment-info':
    case 'terms':
    case 'privacy':
    case 'refund':
    case 'shipping':
    case 'gmail':
      return 'info';
    case 'admin':
    default:
      return null;
  }
}

export function validateCustomFontFile(file: {
  name: string;
  size: number;
  type?: string;
}): string | null {
  if (!file) return 'Please select a font file.';
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'Selected font file is empty.';
  }
  if (file.size > MAX_CUSTOM_FONT_BYTES) {
    return 'Font file is larger than 10 MB. Please choose a smaller .ttf, .otf, .woff, or .woff2 file.';
  }
  const format = detectFontFormatFromName(file.name);
  if (!format) {
    return 'Unsupported format. Please select a .ttf, .otf, .woff, or .woff2 font file.';
  }
  return null;
}

export function sanitizeFontScriptType(raw: unknown): FontScriptType {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'gujarati' || value === 'english' || value === 'both') {
    return value;
  }
  return 'both';
}

export function getCustomFontMimeType(format: FontFileFormat): string {
  return getFontMimeType(format);
}

export function sanitizeCustomFontId(raw: unknown, fallback: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return clean || fallback;
}

export function sanitizeCustomFontAsset(
  raw: unknown,
  fallbackIndex = 0
): CustomFontAsset | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<CustomFontAsset>;
  const fileUrl = sanitizeSafeAssetUrl(item.fileUrl, 1000);
  if (!fileUrl) return null;

  const fileName =
    String(item.fileName || '')
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, 140) || `font_${fallbackIndex + 1}.ttf`;

  const format =
    sanitizeFontFileFormat(item.format, fileName) ||
    sanitizeFontFileFormat(null, fileUrl);
  if (!format) return null;

  const id = sanitizeCustomFontId(item.id, `cf_${fallbackIndex + 1}`);
  const name =
    String(item.name || '')
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, 80) || deriveDisplayNameFromFileName(fileName, `Font ${fallbackIndex + 1}`);

  const fileSize = Number.isFinite(Number(item.fileSize))
    ? Math.max(0, Math.round(Number(item.fileSize)))
    : 0;

  const nowIso = new Date().toISOString();
  return {
    id,
    name,
    script: sanitizeFontScriptType(item.script),
    format,
    fileUrl,
    fileName,
    fileSize,
    enabled: item.enabled !== false,
    isDefault: Boolean(item.isDefault),
    createdAt:
      typeof item.createdAt === 'string' && item.createdAt.trim()
        ? item.createdAt.trim().slice(0, 40)
        : nowIso,
    updatedAt:
      typeof item.updatedAt === 'string' && item.updatedAt.trim()
        ? item.updatedAt.trim().slice(0, 40)
        : nowIso,
  };
}

export function normalizeCustomFontSettings(raw: unknown): CustomFontSettings {
  if (!raw || typeof raw !== 'object') {
    return createEmptyCustomFontSettings();
  }
  const obj = raw as Partial<CustomFontSettings>;
  const seenIds = new Set<string>();
  const fonts: CustomFontAsset[] = [];

  if (Array.isArray(obj.fonts)) {
    for (let i = 0; i < obj.fonts.length && fonts.length < MAX_CUSTOM_FONTS; i++) {
      const sanitized = sanitizeCustomFontAsset(obj.fonts[i], i);
      if (!sanitized) continue;
      if (seenIds.has(sanitized.id)) continue;
      seenIds.add(sanitized.id);
      fonts.push(sanitized);
    }
  }

  const enabledIds = new Set(fonts.filter((f) => f.enabled).map((f) => f.id));
  const pickEnabledId = (rawId: unknown): string | null => {
    const clean = typeof rawId === 'string' ? rawId.trim() : '';
    return clean && enabledIds.has(clean) ? clean : null;
  };

  let defaultFontId = pickEnabledId(obj.defaultFontId);
  if (!defaultFontId) {
    const flagged = fonts.find((f) => f.isDefault && f.enabled);
    if (flagged) defaultFontId = flagged.id;
  }
  const defaultGujaratiFontId = pickEnabledId(obj.defaultGujaratiFontId);
  const defaultEnglishFontId = pickEnabledId(obj.defaultEnglishFontId);

  const roleFonts: Partial<Record<FontElementRole, string>> = {};
  if (obj.roleFonts && typeof obj.roleFonts === 'object') {
    for (const [k, v] of Object.entries(obj.roleFonts)) {
      if (!VALID_ROLE_KEYS.has(k as FontElementRole)) continue;
      const validId = pickEnabledId(v);
      if (validId) roleFonts[k as FontElementRole] = validId;
    }
  }

  const pageFonts: Partial<Record<FontPageKey, string>> = {};
  if (obj.pageFonts && typeof obj.pageFonts === 'object') {
    for (const [k, v] of Object.entries(obj.pageFonts)) {
      if (!VALID_PAGE_KEYS.has(k as FontPageKey)) continue;
      const validId = pickEnabledId(v);
      if (validId) pageFonts[k as FontPageKey] = validId;
    }
  }

  const normalizedFonts = fonts.map((f) => ({
    ...f,
    isDefault: defaultFontId !== null && f.id === defaultFontId,
  }));

  return {
    fonts: normalizedFonts,
    defaultFontId,
    defaultGujaratiFontId,
    defaultEnglishFontId,
    roleFonts,
    pageFonts,
    ...(typeof obj.updatedAtIso === 'string' && obj.updatedAtIso.trim()
      ? { updatedAtIso: obj.updatedAtIso.trim().slice(0, 40) }
      : {}),
  };
}

export function normalizeOptionalCustomFontSettings(
  raw: unknown
): CustomFontSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const normalized = normalizeCustomFontSettings(raw);
  if (
    normalized.fonts.length === 0 &&
    !normalized.defaultFontId &&
    !normalized.defaultGujaratiFontId &&
    !normalized.defaultEnglishFontId &&
    Object.keys(normalized.roleFonts).length === 0 &&
    Object.keys(normalized.pageFonts).length === 0
  ) {
    return undefined;
  }
  return normalized;
}

export function findEnabledFontById(
  settings: CustomFontSettings,
  fontId: string | null | undefined
): CustomFontAsset | null {
  if (!fontId) return null;
  return settings.fonts.find((f) => f.id === fontId && f.enabled) || null;
}

/**
 * Generates a strict CSS font-family token containing ONLY [a-zA-Z0-9_-].
 * Never interpolates user-supplied font names into CSS rules.
 */
export function getSafeFontFamilyId(
  font: Pick<CustomFontAsset, 'id'>,
  variant: 'full' | 'gujarati' | 'english' = 'full'
): string {
  const safeId = sanitizeCustomFontId(font.id, 'font');
  if (variant === 'gujarati') return `GD_CF_${safeId}_GU`;
  if (variant === 'english') return `GD_CF_${safeId}_EN`;
  return `GD_CF_${safeId}`;
}

function escapeCssUrl(url: string): string {
  return url.replace(/['"\\()]/g, '\\$&');
}

function renderFontFaceRule(
  familyName: string,
  font: CustomFontAsset,
  unicodeRange?: string
): string {
  const rangeLine = unicodeRange ? `  unicode-range: ${unicodeRange};\n` : '';
  return (
    `@font-face {\n` +
    `  font-family: '${familyName}';\n` +
    `  src: url('${escapeCssUrl(font.fileUrl)}') format('${getFontCssFormat(font.format)}');\n` +
    `  font-weight: 100 900;\n` +
    `  font-style: normal;\n` +
    `  font-display: swap;\n` +
    rangeLine +
    `}`
  );
}

/**
 * Builds dynamic @font-face declarations for all active/referenced custom fonts
 * (or every uploaded font when Admin preview mode is enabled).
 */
export function buildCustomFontFaceCss(
  rawSettings: CustomFontSettings | undefined | null,
  options: { includeAllForPreview?: boolean } = {}
): string {
  if (!rawSettings) return '';
  const settings = normalizeCustomFontSettings(rawSettings);
  if (settings.fonts.length === 0) return '';

  const referencedIds = new Set<string>();
  if (settings.defaultFontId) referencedIds.add(settings.defaultFontId);
  if (settings.defaultGujaratiFontId) referencedIds.add(settings.defaultGujaratiFontId);
  if (settings.defaultEnglishFontId) referencedIds.add(settings.defaultEnglishFontId);
  for (const id of Object.values(settings.roleFonts)) {
    if (id) referencedIds.add(id);
  }
  for (const id of Object.values(settings.pageFonts)) {
    if (id) referencedIds.add(id);
  }

  const emitted = new Set<string>();
  const rules: string[] = [];

  for (const font of settings.fonts) {
    if (!options.includeAllForPreview && (!font.enabled || !referencedIds.has(font.id))) {
      continue;
    }
    const baseName = getSafeFontFamilyId(font, 'full');
    if (!emitted.has(baseName)) {
      emitted.add(baseName);
      const baseRange =
        font.script === 'gujarati'
          ? GUJARATI_UNICODE_RANGE
          : font.script === 'english'
            ? ENGLISH_UNICODE_RANGE
            : undefined;
      rules.push(renderFontFaceRule(baseName, font, baseRange));
    }

    if (
      settings.defaultGujaratiFontId === font.id ||
      (options.includeAllForPreview && font.script === 'gujarati')
    ) {
      const guName = getSafeFontFamilyId(font, 'gujarati');
      if (!emitted.has(guName)) {
        emitted.add(guName);
        rules.push(renderFontFaceRule(guName, font, GUJARATI_UNICODE_RANGE));
      }
    }

    if (
      settings.defaultEnglishFontId === font.id ||
      (options.includeAllForPreview && font.script === 'english')
    ) {
      const enName = getSafeFontFamilyId(font, 'english');
      if (!emitted.has(enName)) {
        emitted.add(enName);
        rules.push(renderFontFaceRule(enName, font, ENGLISH_UNICODE_RANGE));
      }
    }
  }

  return rules.join('\n\n');
}

export function resolveCustomFontStackForTarget(
  rawSettings: CustomFontSettings | undefined | null,
  options: {
    pageKey?: FontPageKey | null;
    role?: FontElementRole | null;
    fallback?: string;
  } = {}
): string | null {
  if (!rawSettings) return null;
  const settings = normalizeCustomFontSettings(rawSettings);
  const parts: string[] = [];
  const pushUnique = (family: string) => {
    const quoted = `'${family}'`;
    if (!parts.includes(quoted)) parts.push(quoted);
  };

  if (options.role) {
    const roleFont = findEnabledFontById(settings, settings.roleFonts[options.role]);
    if (roleFont) {
      pushUnique(getSafeFontFamilyId(roleFont, 'full'));
    }
  }

  if (options.pageKey) {
    const pageFont = findEnabledFontById(settings, settings.pageFonts[options.pageKey]);
    if (pageFont) {
      pushUnique(getSafeFontFamilyId(pageFont, 'full'));
    }
  }

  const guDefault = findEnabledFontById(settings, settings.defaultGujaratiFontId);
  if (guDefault) {
    pushUnique(getSafeFontFamilyId(guDefault, 'gujarati'));
  }

  const enDefault = findEnabledFontById(settings, settings.defaultEnglishFontId);
  if (enDefault) {
    pushUnique(getSafeFontFamilyId(enDefault, 'english'));
  }

  const globalDefault = findEnabledFontById(settings, settings.defaultFontId);
  if (globalDefault) {
    pushUnique(getSafeFontFamilyId(globalDefault, 'full'));
  }

  if (parts.length === 0) return null;
  const fallback =
    options.fallback ||
    (options.role === 'heading' ? SYSTEM_DISPLAY_FONT_FALLBACK : SYSTEM_BODY_FONT_FALLBACK);
  return `${parts.join(', ')}, ${fallback}`;
}

export function hasActiveCustomFontOverrides(
  rawSettings: CustomFontSettings | undefined | null,
  activeView?: AppView
): boolean {
  if (!rawSettings) return false;
  if (activeView === 'admin') return false;
  const settings = normalizeCustomFontSettings(rawSettings);
  if (settings.fonts.length === 0) return false;

  if (
    settings.defaultFontId ||
    settings.defaultGujaratiFontId ||
    settings.defaultEnglishFontId ||
    Object.keys(settings.roleFonts).length > 0
  ) {
    return true;
  }

  if (activeView) {
    const pageKey = mapAppViewToFontPageKey(activeView);
    return Boolean(pageKey && settings.pageFonts[pageKey]);
  }
  return Object.keys(settings.pageFonts).length > 0;
}

export function buildCustomFontCssVariables(
  rawSettings: CustomFontSettings | undefined | null,
  activeView: AppView
): Record<string, string> {
  const pageKey = mapAppViewToFontPageKey(activeView);
  if (!pageKey || !rawSettings) return {};

  const vars: Record<string, string> = {};
  const bodyStack = resolveCustomFontStackForTarget(rawSettings, {
    pageKey,
    fallback: SYSTEM_BODY_FONT_FALLBACK,
  });
  const headingStack = resolveCustomFontStackForTarget(rawSettings, {
    pageKey,
    role: 'heading',
    fallback: SYSTEM_DISPLAY_FONT_FALLBACK,
  });
  const serviceNameStack = resolveCustomFontStackForTarget(rawSettings, {
    pageKey,
    role: 'serviceName',
    fallback: SYSTEM_DISPLAY_FONT_FALLBACK,
  });
  const descriptionStack = resolveCustomFontStackForTarget(rawSettings, {
    pageKey,
    role: 'description',
    fallback: SYSTEM_BODY_FONT_FALLBACK,
  });
  const buttonStack = resolveCustomFontStackForTarget(rawSettings, {
    pageKey,
    role: 'button',
    fallback: SYSTEM_BODY_FONT_FALLBACK,
  });
  const priceStack = resolveCustomFontStackForTarget(rawSettings, {
    pageKey,
    role: 'price',
    fallback: SYSTEM_DISPLAY_FONT_FALLBACK,
  });

  if (bodyStack) vars['--gd-cf-body'] = bodyStack;
  if (headingStack) vars['--gd-cf-heading'] = headingStack;
  if (serviceNameStack) vars['--gd-cf-service-name'] = serviceNameStack;
  if (descriptionStack) vars['--gd-cf-description'] = descriptionStack;
  if (buttonStack) vars['--gd-cf-button'] = buttonStack;
  if (priceStack) vars['--gd-cf-price'] = priceStack;

  return vars;
}

export function upsertCustomFont(
  rawSettings: CustomFontSettings | undefined | null,
  font: CustomFontAsset
): CustomFontSettings {
  const current = normalizeCustomFontSettings(rawSettings);
  const exists = current.fonts.some((f) => f.id === font.id);
  const nextFonts = exists
    ? current.fonts.map((f) => (f.id === font.id ? { ...font } : f))
    : [font, ...current.fonts].slice(0, MAX_CUSTOM_FONTS);

  return normalizeCustomFontSettings({
    ...current,
    fonts: nextFonts,
    updatedAtIso: new Date().toISOString(),
  });
}

export function toggleCustomFontEnabled(
  rawSettings: CustomFontSettings | undefined | null,
  fontId: string,
  enabled: boolean
): CustomFontSettings {
  const current = normalizeCustomFontSettings(rawSettings);
  const nextFonts = current.fonts.map((f) =>
    f.id === fontId ? { ...f, enabled, updatedAt: new Date().toISOString() } : f
  );
  return normalizeCustomFontSettings({
    ...current,
    fonts: nextFonts,
    updatedAtIso: new Date().toISOString(),
  });
}

export function deleteCustomFont(
  rawSettings: CustomFontSettings | undefined | null,
  fontId: string
): CustomFontSettings {
  const current = normalizeCustomFontSettings(rawSettings);
  const nextFonts = current.fonts.filter((f) => f.id !== fontId);
  return normalizeCustomFontSettings({
    ...current,
    fonts: nextFonts,
    defaultFontId: current.defaultFontId === fontId ? null : current.defaultFontId,
    defaultGujaratiFontId:
      current.defaultGujaratiFontId === fontId ? null : current.defaultGujaratiFontId,
    defaultEnglishFontId:
      current.defaultEnglishFontId === fontId ? null : current.defaultEnglishFontId,
    updatedAtIso: new Date().toISOString(),
  });
}

export function clearFontAssignments(
  rawSettings: CustomFontSettings | undefined | null
): CustomFontSettings {
  const current = normalizeCustomFontSettings(rawSettings);
  return normalizeCustomFontSettings({
    ...current,
    fonts: current.fonts.map((f) => ({ ...f, isDefault: false })),
    defaultFontId: null,
    defaultGujaratiFontId: null,
    defaultEnglishFontId: null,
    roleFonts: {},
    pageFonts: {},
    updatedAtIso: new Date().toISOString(),
  });
}
