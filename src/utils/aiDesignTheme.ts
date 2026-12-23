import type {
  AiDesignButtonStyle,
  AiDesignFontFamily,
  AiDesignLayoutMode,
  AiDesignShadowPreset,
  AiDesignTheme,
} from '../types/design.ts';

export const ALLOWED_AI_FONT_FAMILIES: ReadonlyArray<{
  id: AiDesignFontFamily;
  label: string;
  cssStack: string;
}> = [
  {
    id: 'system-sans',
    label: 'Modern Sans (Default)',
    cssStack:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif",
  },
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans',
    cssStack: "'Plus Jakarta Sans', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif",
  },
  {
    id: 'poppins',
    label: 'Poppins Rounded',
    cssStack: "'Poppins', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif",
  },
  {
    id: 'inter',
    label: 'Inter Clean',
    cssStack: "'Inter', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif",
  },
  {
    id: 'manrope',
    label: 'Manrope Geometric',
    cssStack: "'Manrope', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif",
  },
  {
    id: 'playfair',
    label: 'Editorial Serif',
    cssStack: "'Playfair Display', Georgia, 'Noto Sans Gujarati', 'Noto Sans Devanagari', serif",
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk Tech',
    cssStack: "'Space Grotesk', 'DM Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari', system-ui, sans-serif",
  },
];

export const ALLOWED_AI_LAYOUT_MODES: ReadonlyArray<AiDesignLayoutMode> = [
  'list',
  'compact',
  'grid',
];

export const ALLOWED_AI_BUTTON_STYLES: ReadonlyArray<AiDesignButtonStyle> = [
  'pill',
  'rounded',
  'sharp',
];

export const ALLOWED_AI_SHADOW_PRESETS: ReadonlyArray<AiDesignShadowPreset> = [
  'none',
  'soft',
  'medium',
  'strong',
];

export const DEFAULT_DESIGN_THEME: AiDesignTheme = {
  enabled: false,
  version: 1,
  styleName: 'Gurudev Default Blue',
  moodSummary: 'Clean white rounded cards over a soft light blue gradient with a dark navy header.',
  headerBgStart: '#0D1526',
  headerBgEnd: '#1B2846',
  headerTextColor: '#FFFFFF',
  canvasBgStart: '#EEF4FF',
  canvasBgMid: '#CEDFFF',
  canvasBgEnd: '#7BA5FF',
  cardBgColor: '#FFFFFF',
  cardBorderColor: '#4975B9',
  cardShadow: 'soft',
  cardRadiusPx: 22,
  cardPaddingPx: 16,
  cardGapPx: 12,
  headingColor: '#121B30',
  bodyTextColor: '#1E293B',
  priceColor: '#4C63FF',
  badgeBgColor: '#F14E4E',
  badgeTextColor: '#FFFFFF',
  buttonBgColor: '#4975B9',
  buttonTextColor: '#FFFFFF',
  buttonStyle: 'rounded',
  buttonRadiusPx: 14,
  displayFont: 'system-sans',
  bodyFont: 'system-sans',
  headingSizePx: 26,
  cardTitleSizePx: 15,
  priceSizePx: 17,
  layoutMode: 'list',
  quantityHeadingText: 'Select Quantity',
  sourceImageLabel: '',
  updatedAtIso: '',
};

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizePlainText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function normalizeFontFamily(value: unknown, fallback: AiDesignFontFamily): AiDesignFontFamily {
  if (typeof value !== 'string') return fallback;
  const found = ALLOWED_AI_FONT_FAMILIES.find((f) => f.id === value.trim());
  return found ? found.id : fallback;
}

function normalizeEnum<T extends string>(
  value: unknown,
  allowed: ReadonlyArray<T>,
  fallback: T
): T {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim() as T;
  return allowed.includes(trimmed) ? trimmed : fallback;
}

export function getFontCssStack(id: AiDesignFontFamily): string {
  const match = ALLOWED_AI_FONT_FAMILIES.find((f) => f.id === id);
  return match ? match.cssStack : ALLOWED_AI_FONT_FAMILIES[0].cssStack;
}

export function getShadowCssValue(preset: AiDesignShadowPreset): string {
  switch (preset) {
    case 'none':
      return 'none';
    case 'medium':
      return '0 10px 26px rgba(15, 23, 42, 0.14), 0 3px 8px rgba(15, 23, 42, 0.06)';
    case 'strong':
      return '0 16px 36px rgba(15, 23, 42, 0.22), 0 5px 14px rgba(15, 23, 42, 0.10)';
    case 'soft':
    default:
      return '0 6px 18px rgba(18, 27, 48, 0.10), 0 2px 5px rgba(15, 23, 42, 0.04)';
  }
}

export function hexToRgba(hex: string, alpha: number): string {
  const safeHex = normalizeHexColor(hex, '#4975B9');
  const clampedAlpha = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  const r = parseInt(safeHex.slice(1, 3), 16);
  const g = parseInt(safeHex.slice(3, 5), 16);
  const b = parseInt(safeHex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${clampedAlpha})`;
}

export function getRelativeLuminance(hex: string): number {
  const safeHex = normalizeHexColor(hex, '#FFFFFF');
  const channels = [1, 3, 5].map((idx) => {
    const s = parseInt(safeHex.slice(idx, idx + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function pickAccessibleTextColor(bgHex: string): string {
  return getRelativeLuminance(bgHex) > 0.45 ? '#0F172A' : '#FFFFFF';
}

/**
 * Strictly validates, clamps, and sanitizes an AI-generated or Admin-edited theme object.
 * Blocks CSS injection, invalid colors, extreme font sizes, or extra ghost keys.
 */
export function normalizeAiDesignTheme(
  raw: unknown,
  fallback: AiDesignTheme = DEFAULT_DESIGN_THEME
): AiDesignTheme {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const buttonStyle = normalizeEnum(obj.buttonStyle, ALLOWED_AI_BUTTON_STYLES, fallback.buttonStyle);
  const rawButtonRadius = clampNumber(obj.buttonRadiusPx, 0, 999, fallback.buttonRadiusPx);
  const buttonRadiusPx =
    buttonStyle === 'pill'
      ? 999
      : buttonStyle === 'sharp'
        ? Math.min(rawButtonRadius, 6)
        : Math.max(6, Math.min(rawButtonRadius, 28));

  const updatedRaw = typeof obj.updatedAtIso === 'string' ? obj.updatedAtIso.trim().slice(0, 40) : '';
  const updatedAtIso = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$/.test(updatedRaw)
    ? updatedRaw
    : fallback.updatedAtIso;

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled,
    version: 1,
    styleName: sanitizePlainText(obj.styleName, 80, fallback.styleName),
    moodSummary: sanitizePlainText(obj.moodSummary, 240, fallback.moodSummary),
    headerBgStart: normalizeHexColor(obj.headerBgStart, fallback.headerBgStart),
    headerBgEnd: normalizeHexColor(obj.headerBgEnd, fallback.headerBgEnd),
    headerTextColor: normalizeHexColor(obj.headerTextColor, fallback.headerTextColor),
    canvasBgStart: normalizeHexColor(obj.canvasBgStart, fallback.canvasBgStart),
    canvasBgMid: normalizeHexColor(obj.canvasBgMid, fallback.canvasBgMid),
    canvasBgEnd: normalizeHexColor(obj.canvasBgEnd, fallback.canvasBgEnd),
    cardBgColor: normalizeHexColor(obj.cardBgColor, fallback.cardBgColor),
    cardBorderColor: normalizeHexColor(obj.cardBorderColor, fallback.cardBorderColor),
    cardShadow: normalizeEnum(obj.cardShadow, ALLOWED_AI_SHADOW_PRESETS, fallback.cardShadow),
    cardRadiusPx: clampNumber(obj.cardRadiusPx, 0, 40, fallback.cardRadiusPx),
    cardPaddingPx: clampNumber(obj.cardPaddingPx, 8, 32, fallback.cardPaddingPx),
    cardGapPx: clampNumber(obj.cardGapPx, 4, 28, fallback.cardGapPx),
    headingColor: normalizeHexColor(obj.headingColor, fallback.headingColor),
    bodyTextColor: normalizeHexColor(obj.bodyTextColor, fallback.bodyTextColor),
    priceColor: normalizeHexColor(obj.priceColor, fallback.priceColor),
    badgeBgColor: normalizeHexColor(obj.badgeBgColor, fallback.badgeBgColor),
    badgeTextColor: normalizeHexColor(obj.badgeTextColor, fallback.badgeTextColor),
    buttonBgColor: normalizeHexColor(obj.buttonBgColor, fallback.buttonBgColor),
    buttonTextColor: normalizeHexColor(obj.buttonTextColor, fallback.buttonTextColor),
    buttonStyle,
    buttonRadiusPx,
    displayFont: normalizeFontFamily(obj.displayFont, fallback.displayFont),
    bodyFont: normalizeFontFamily(obj.bodyFont, fallback.bodyFont),
    headingSizePx: clampNumber(obj.headingSizePx, 18, 40, fallback.headingSizePx),
    cardTitleSizePx: clampNumber(obj.cardTitleSizePx, 12, 24, fallback.cardTitleSizePx),
    priceSizePx: clampNumber(obj.priceSizePx, 12, 28, fallback.priceSizePx),
    layoutMode: normalizeEnum(obj.layoutMode, ALLOWED_AI_LAYOUT_MODES, fallback.layoutMode),
    quantityHeadingText: sanitizePlainText(
      obj.quantityHeadingText,
      60,
      fallback.quantityHeadingText
    ),
    sourceImageLabel: sanitizePlainText(obj.sourceImageLabel, 100, fallback.sourceImageLabel),
    updatedAtIso,
  };
}

/**
 * Returns undefined when raw is missing/null/non-object so optional Firestore fields remain clean.
 */
export function normalizeOptionalAiDesignTheme(raw: unknown): AiDesignTheme | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return normalizeAiDesignTheme(raw, DEFAULT_DESIGN_THEME);
}

/**
 * Parses a raw JSON text response from Gemini into a strictly sanitized AiDesignTheme draft.
 * Always leaves `enabled: false` so an AI-generated draft never auto-publishes without Admin approval.
 */
export function parseAiThemeJsonResponse(
  rawText: string,
  sourceImageLabel = ''
): AiDesignTheme {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('AI returned an empty design analysis response.');
  }

  let jsonCandidate = trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    jsonCandidate = fenced[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    throw new Error('AI design analysis could not be parsed as valid structured JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI design analysis did not return a valid theme object.');
  }

  const normalized = normalizeAiDesignTheme(
    {
      ...(parsed as Record<string, unknown>),
      enabled: false,
      sourceImageLabel,
      updatedAtIso: new Date().toISOString(),
    },
    DEFAULT_DESIGN_THEME
  );

  // Never preserve blank or brand-copying heading text — default safely
  return {
    ...normalized,
    enabled: false,
    quantityHeadingText: DEFAULT_DESIGN_THEME.quantityHeadingText,
  };
}

/**
 * Generates CSS custom properties map for an active custom theme.
 * Returns an empty object when the theme is disabled/unset so default site styling stays untouched.
 */
export function buildAiThemeCssVariables(
  theme: AiDesignTheme | null | undefined
): Record<string, string> {
  if (!theme || !theme.enabled) return {};
  const safe = normalizeAiDesignTheme(theme);
  return {
    '--ai-header-start': safe.headerBgStart,
    '--ai-header-end': safe.headerBgEnd,
    '--ai-header-text': safe.headerTextColor,
    '--ai-canvas-start': safe.canvasBgStart,
    '--ai-canvas-mid': safe.canvasBgMid,
    '--ai-canvas-end': safe.canvasBgEnd,
    '--ai-card-bg': safe.cardBgColor,
    '--ai-card-border': hexToRgba(safe.cardBorderColor, 0.35),
    '--ai-card-border-strong': safe.cardBorderColor,
    '--ai-card-shadow': getShadowCssValue(safe.cardShadow),
    '--ai-card-radius': `${safe.cardRadiusPx}px`,
    '--ai-card-padding': `${safe.cardPaddingPx}px`,
    '--ai-card-gap': `${safe.cardGapPx}px`,
    '--ai-heading-color': safe.headingColor,
    '--ai-body-color': safe.bodyTextColor,
    '--ai-price-color': safe.priceColor,
    '--ai-badge-bg': safe.badgeBgColor,
    '--ai-badge-text': safe.badgeTextColor,
    '--ai-btn-bg': safe.buttonBgColor,
    '--ai-btn-text': safe.buttonTextColor,
    '--ai-btn-radius': `${safe.buttonRadiusPx}px`,
    '--ai-font-display': getFontCssStack(safe.displayFont),
    '--ai-font-body': getFontCssStack(safe.bodyFont),
    '--ai-heading-size': `${safe.headingSizePx}px`,
    '--ai-card-title-size': `${safe.cardTitleSizePx}px`,
    '--ai-price-size': `${safe.priceSizePx}px`,
  };
}

export const AI_THEME_ALLOWED_DATA_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const MAX_AI_IMAGE_BASE64_BYTES = 4 * 1024 * 1024; // ~3MB binary image limit

/**
 * Validates and splits a browser Data URL (`data:image/png;base64,...`) safely before upload or Gemini call.
 */
export function parseReferenceImageDataUrl(dataUrl: unknown): {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
} | null {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mimeType = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
  const base64Data = match[2].replace(/\s+/g, '');
  if (!base64Data || base64Data.length < 32 || base64Data.length > MAX_AI_IMAGE_BASE64_BYTES) {
    return null;
  }
  return { mimeType, base64Data };
}

export function getThemeColorSwatches(theme: AiDesignTheme): Array<{ label: string; color: string }> {
  return [
    { label: 'Header', color: theme.headerBgStart },
    { label: 'Canvas', color: theme.canvasBgMid },
    { label: 'Card', color: theme.cardBgColor },
    { label: 'Price', color: theme.priceColor },
    { label: 'Badge', color: theme.badgeBgColor },
    { label: 'Button', color: theme.buttonBgColor },
  ];
}
