import type {
  BackgroundCustomizationConfig,
  CustomIconConfig,
  HomeIconTargetId,
  IconBackgroundSettings,
  IconTargetScope,
  ServiceIconKey,
} from '../types/design.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';

export const MAX_CUSTOM_ICON_ENTRIES = 150;
export const ICON_SIZE_MIN_PERCENT = 50;
export const ICON_SIZE_MAX_PERCENT = 200;
export const ICON_SIZE_DEFAULT_PERCENT = 100;

export const BG_BLUR_MIN_PX = 0;
export const BG_BLUR_MAX_PX = 20;
export const BG_BRIGHTNESS_MIN_PERCENT = 25;
export const BG_BRIGHTNESS_MAX_PERCENT = 175;
export const BG_OVERLAY_OPACITY_MIN_PERCENT = 0;
export const BG_OVERLAY_OPACITY_MAX_PERCENT = 90;

export const DEFAULT_GURUDEV_BG_GRADIENT =
  'linear-gradient(180deg, #EEF4FF 0%, #CEDFFF 45%, #7BA5FF 100%)';

export const DEFAULT_CUSTOM_ICON_CONFIG: CustomIconConfig = {
  sourceType: 'default',
  customUrl: '',
  sizePercent: ICON_SIZE_DEFAULT_PERCENT,
  color: '',
};

export const DEFAULT_BACKGROUND_CUSTOMIZATION: BackgroundCustomizationConfig = {
  mode: 'default',
  imageUrl: '',
  color: '#EEF4FF',
  blurPx: 0,
  brightnessPercent: 100,
  overlayColor: '#0F172A',
  overlayOpacityPercent: 0,
};

export function createDefaultIconBackgroundSettings(): IconBackgroundSettings {
  return {
    icons: {},
    background: { ...DEFAULT_BACKGROUND_CUSTOMIZATION },
    updatedAtIso: '',
  };
}

export interface SubCategoryIconTarget {
  key: ServiceIconKey;
  label: string;
  subtitle: string;
}

export const SUB_CATEGORY_ICON_TARGETS: ReadonlyArray<SubCategoryIconTarget> = [
  { key: 'reels', label: 'Instagram Reels', subtitle: 'Reels & Trending Video Edits' },
  { key: 'shorts', label: 'YouTube Shorts', subtitle: 'Short-form Vertical Videos' },
  { key: 'vlog', label: 'Vlog / Full Video', subtitle: 'YouTube & Long Video Edits' },
  { key: 'status', label: 'Status / Story Video', subtitle: 'WhatsApp & Story Status' },
  { key: 'birthday', label: 'Birthday Design & Video', subtitle: 'Birthday Cards & Wishes' },
  { key: 'anniversary', label: 'Anniversary Specials', subtitle: 'Anniversary Invites & Reels' },
  { key: 'wedding', label: 'Wedding Highlights', subtitle: 'Wedding Cards & Teasers' },
  { key: 'instagram', label: 'Instagram Graphics', subtitle: 'Posts, Carousels & Covers' },
  { key: 'facebook', label: 'Facebook Creatives', subtitle: 'FB Ads & Banner Designs' },
  { key: 'youtube', label: 'YouTube Thumbnails', subtitle: 'Channel Art & Thumbnails' },
  { key: 'whatsapp', label: 'WhatsApp Creatives', subtitle: 'DP, Flyer & Status Packs' },
  { key: 'design', label: 'Poster & Banner Design', subtitle: 'Graphic & Flyer Services' },
  { key: 'marketing', label: 'Digital Marketing', subtitle: 'Promotions & Social Ads' },
  { key: 'branding', label: 'Logo & Branding', subtitle: 'Brand Kit & Business Identity' },
  { key: 'website', label: 'Website & UI Design', subtitle: 'Landing Pages & Web Graphics' },
  { key: 'video', label: 'General Video Editing', subtitle: 'Custom Video Production' },
];

export interface HomePageIconTarget {
  id: HomeIconTargetId;
  label: string;
  description: string;
}

export const HOME_PAGE_ICON_TARGETS: ReadonlyArray<HomePageIconTarget> = [
  {
    id: 'home-nav-home',
    label: 'Home Navigation Icon',
    description: 'Header navigation bar Home icon',
  },
  {
    id: 'home-nav-orders',
    label: 'My Orders Icon',
    description: 'Top navigation & mobile bottom bar Orders icon',
  },
  {
    id: 'home-nav-profile',
    label: 'Profile Icon',
    description: 'Top navigation bar Profile icon',
  },
  {
    id: 'home-nav-create-order',
    label: 'Create Order (+) Icon',
    description: 'Primary Create Order pill button icon',
  },
  {
    id: 'home-nav-menu',
    label: 'Menu Icon',
    description: 'Top bar & mobile bottom bar Menu drawer icon',
  },
  {
    id: 'home-notifications-bell',
    label: 'Notifications Bell Icon',
    description: 'Header notification bell button icon',
  },
  {
    id: 'home-category-arrow',
    label: 'Category Card Arrow',
    description: 'Right action arrow on Home category cards',
  },
  {
    id: 'home-whatsapp-floating',
    label: 'WhatsApp Support Icon',
    description: 'Floating WhatsApp support button & community icon',
  },
];

const SAFE_OVERRIDE_KEY_PATTERN = /^[a-zA-Z0-9:_-]{2,140}$/;

function sanitizeSafeCustomizationUrl(raw: unknown): string {
  const cleaned = sanitizePersistedMediaUrl(raw, 1000);
  if (!cleaned) return '';
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) {
    return cleaned;
  }
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  return '';
}

export function buildIconOverrideKey(scope: IconTargetScope, rawId: string): string {
  const safeId = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 120);
  if (!safeId) return '';
  const prefix =
    scope === 'service'
      ? 'svc'
      : scope === 'category'
        ? 'cat'
        : scope === 'subcategory'
          ? 'subcat'
          : 'home';
  return `${prefix}:${safeId}`;
}

export function sanitizeHexColor(raw: unknown, fallback = ''): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed);
  if (!match) return fallback;
  const hex = match[1];
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
  }
  return `#${hex}`.toUpperCase();
}

export function clampIconSizePercent(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return ICON_SIZE_DEFAULT_PERCENT;
  return Math.round(
    Math.max(ICON_SIZE_MIN_PERCENT, Math.min(ICON_SIZE_MAX_PERCENT, num))
  );
}

export function clampBackgroundBlurPx(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.max(BG_BLUR_MIN_PX, Math.min(BG_BLUR_MAX_PX, num)) * 10) / 10;
}

export function clampBackgroundBrightnessPercent(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 100;
  return Math.round(
    Math.max(BG_BRIGHTNESS_MIN_PERCENT, Math.min(BG_BRIGHTNESS_MAX_PERCENT, num))
  );
}

export function clampBackgroundOverlayOpacityPercent(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(
    Math.max(
      BG_OVERLAY_OPACITY_MIN_PERCENT,
      Math.min(BG_OVERLAY_OPACITY_MAX_PERCENT, num)
    )
  );
}

export function normalizeCustomIconConfig(
  raw: Partial<CustomIconConfig> | null | undefined
): CustomIconConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CUSTOM_ICON_CONFIG };
  }
  const customUrl = sanitizeSafeCustomizationUrl(raw.customUrl);
  const sizePercent = clampIconSizePercent(raw.sizePercent);
  const color = sanitizeHexColor(raw.color, '');
  const hasAnyOverride =
    Boolean(customUrl) || sizePercent !== ICON_SIZE_DEFAULT_PERCENT || Boolean(color);
  return {
    sourceType: hasAnyOverride && (raw.sourceType === 'custom' || Boolean(customUrl) || sizePercent !== 100 || Boolean(color))
      ? 'custom'
      : 'default',
    customUrl,
    sizePercent,
    color,
  };
}

export function isIconOverrideMeaningful(cfg: Partial<CustomIconConfig> | null | undefined): boolean {
  if (!cfg) return false;
  const norm = normalizeCustomIconConfig(cfg);
  return (
    Boolean(norm.customUrl) ||
    norm.sizePercent !== ICON_SIZE_DEFAULT_PERCENT ||
    Boolean(norm.color)
  );
}

export function normalizeBackgroundCustomization(
  raw: Partial<BackgroundCustomizationConfig> | null | undefined
): BackgroundCustomizationConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BACKGROUND_CUSTOMIZATION };
  }
  const imageUrl = sanitizeSafeCustomizationUrl(raw.imageUrl);
  const rawMode = raw.mode;
  let mode: BackgroundCustomizationConfig['mode'] =
    rawMode === 'image' || rawMode === 'color' ? rawMode : 'default';
  if (mode === 'image' && !imageUrl) {
    mode = 'default';
  }
  return {
    mode,
    imageUrl,
    color: sanitizeHexColor(raw.color, DEFAULT_BACKGROUND_CUSTOMIZATION.color),
    blurPx: clampBackgroundBlurPx(raw.blurPx),
    brightnessPercent: clampBackgroundBrightnessPercent(raw.brightnessPercent),
    overlayColor: sanitizeHexColor(
      raw.overlayColor,
      DEFAULT_BACKGROUND_CUSTOMIZATION.overlayColor
    ),
    overlayOpacityPercent: clampBackgroundOverlayOpacityPercent(raw.overlayOpacityPercent),
  };
}

export function normalizeIconBackgroundSettings(
  raw: Partial<IconBackgroundSettings> | null | undefined
): IconBackgroundSettings {
  if (!raw || typeof raw !== 'object') {
    return createDefaultIconBackgroundSettings();
  }
  const normalizedIcons: Record<string, CustomIconConfig> = {};
  if (raw.icons && typeof raw.icons === 'object' && !Array.isArray(raw.icons)) {
    const entries = Object.entries(raw.icons).slice(0, MAX_CUSTOM_ICON_ENTRIES);
    for (const [key, val] of entries) {
      const cleanKey = String(key || '').trim();
      if (!SAFE_OVERRIDE_KEY_PATTERN.test(cleanKey)) continue;
      const norm = normalizeCustomIconConfig(val);
      if (isIconOverrideMeaningful(norm)) {
        normalizedIcons[cleanKey] = norm;
      }
    }
  }

  return {
    icons: normalizedIcons,
    background: normalizeBackgroundCustomization(raw.background),
    updatedAtIso:
      typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso.trim().slice(0, 40) : '',
  };
}

export function normalizeOptionalIconBackgroundSettings(
  raw: unknown
): IconBackgroundSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return normalizeIconBackgroundSettings(raw as Partial<IconBackgroundSettings>);
}

export function hasActiveBackgroundCustomization(
  bg: Partial<BackgroundCustomizationConfig> | null | undefined
): boolean {
  const norm = normalizeBackgroundCustomization(bg);
  if (norm.mode === 'image' && norm.imageUrl) return true;
  if (norm.mode === 'color') return true;
  if (norm.blurPx > 0) return true;
  if (norm.brightnessPercent !== 100) return true;
  if (norm.overlayOpacityPercent > 0) return true;
  return false;
}

export interface ComputedBackgroundStyles {
  active: boolean;
  hasImage: boolean;
  imageUrl: string;
  baseBackground: string;
  baseFilter: string;
  imageFilter: string;
  imageTransform: string;
  overlayColor: string;
  overlayOpacity: number;
}

export function computeBackgroundLayerStyles(
  rawBg: Partial<BackgroundCustomizationConfig> | null | undefined,
  options?: { isGradientSelectionView?: boolean }
): ComputedBackgroundStyles {
  const bg = normalizeBackgroundCustomization(rawBg);
  const active = hasActiveBackgroundCustomization(bg);
  const hasImage = bg.mode === 'image' && Boolean(bg.imageUrl);

  const defaultGradient = options?.isGradientSelectionView
    ? 'linear-gradient(180deg, #F4F8FF 0%, #BDD3FF 45%, #6B95FF 100%)'
    : DEFAULT_GURUDEV_BG_GRADIENT;

  const baseBackground =
    bg.mode === 'color' || (hasImage && bg.color)
      ? bg.color
      : defaultGradient;

  const blurCss = bg.blurPx > 0 ? `blur(${bg.blurPx}px)` : '';
  const brightnessCss =
    bg.brightnessPercent !== 100 ? `brightness(${bg.brightnessPercent}%)` : '';
  const imageFilter = [blurCss, brightnessCss].filter(Boolean).join(' ') || 'none';
  const baseFilter = !hasImage && brightnessCss ? brightnessCss : 'none';
  // Slight scale prevents bright halo around viewport edges when Gaussian blur is applied
  const imageTransform = hasImage && bg.blurPx > 0 ? 'scale(1.08)' : 'scale(1)';

  return {
    active,
    hasImage,
    imageUrl: bg.imageUrl,
    baseBackground,
    baseFilter,
    imageFilter,
    imageTransform,
    overlayColor: bg.overlayColor,
    overlayOpacity: Math.round((bg.overlayOpacityPercent / 100) * 1000) / 1000,
  };
}

export function resolveIconOverrideForService(
  settings: IconBackgroundSettings | null | undefined,
  serviceId?: string,
  subCategoryKey?: ServiceIconKey
): CustomIconConfig | null {
  const icons = settings?.icons;
  if (!icons) return null;
  if (serviceId) {
    const svcKey = buildIconOverrideKey('service', serviceId);
    if (svcKey && icons[svcKey] && isIconOverrideMeaningful(icons[svcKey])) {
      return icons[svcKey];
    }
  }
  if (subCategoryKey) {
    const subKey = buildIconOverrideKey('subcategory', subCategoryKey);
    if (subKey && icons[subKey] && isIconOverrideMeaningful(icons[subKey])) {
      return icons[subKey];
    }
  }
  return null;
}

export function resolveIconOverrideForCategory(
  settings: IconBackgroundSettings | null | undefined,
  categoryId?: string
): CustomIconConfig | null {
  const icons = settings?.icons;
  if (!icons || !categoryId) return null;
  const catKey = buildIconOverrideKey('category', categoryId);
  if (catKey && icons[catKey] && isIconOverrideMeaningful(icons[catKey])) {
    return icons[catKey];
  }
  return null;
}

export function resolveIconOverrideForHome(
  settings: IconBackgroundSettings | null | undefined,
  homeId: HomeIconTargetId
): CustomIconConfig | null {
  const icons = settings?.icons;
  if (!icons || !homeId) return null;
  const key = buildIconOverrideKey('home', homeId);
  if (key && icons[key] && isIconOverrideMeaningful(icons[key])) {
    return icons[key];
  }
  return null;
}

export function setIconOverrideEntry(
  settings: IconBackgroundSettings,
  overrideKey: string,
  nextIcon: Partial<CustomIconConfig>
): IconBackgroundSettings {
  const cleanKey = String(overrideKey || '').trim();
  if (!SAFE_OVERRIDE_KEY_PATTERN.test(cleanKey)) {
    return settings;
  }
  const normalized = normalizeCustomIconConfig(nextIcon);
  const nextIcons = { ...settings.icons };
  if (!isIconOverrideMeaningful(normalized)) {
    delete nextIcons[cleanKey];
  } else {
    nextIcons[cleanKey] = normalized;
  }
  return {
    ...settings,
    icons: nextIcons,
    updatedAtIso: new Date().toISOString(),
  };
}

export function removeIconOverrideEntry(
  settings: IconBackgroundSettings,
  overrideKey: string
): IconBackgroundSettings {
  const nextIcons = { ...settings.icons };
  delete nextIcons[overrideKey];
  return {
    ...settings,
    icons: nextIcons,
    updatedAtIso: new Date().toISOString(),
  };
}

export function computeScaledIconPx(basePx: number, sizePercent?: number): number {
  const safeBase = Number.isFinite(basePx) && basePx > 0 ? basePx : 24;
  const pct = clampIconSizePercent(sizePercent ?? ICON_SIZE_DEFAULT_PERCENT);
  return Math.max(10, Math.round((safeBase * pct) / 100));
}

export function cloneIconBackgroundSettings(
  raw: Partial<IconBackgroundSettings> | null | undefined
): IconBackgroundSettings {
  const norm = normalizeIconBackgroundSettings(raw);
  const clonedIcons: Record<string, CustomIconConfig> = {};
  for (const [k, v] of Object.entries(norm.icons)) {
    clonedIcons[k] = { ...v };
  }
  return {
    icons: clonedIcons,
    background: { ...norm.background },
    updatedAtIso: norm.updatedAtIso || '',
  };
}

export function areIconBackgroundSettingsEqual(
  a: Partial<IconBackgroundSettings> | null | undefined,
  b: Partial<IconBackgroundSettings> | null | undefined
): boolean {
  const normA = normalizeIconBackgroundSettings(a);
  const normB = normalizeIconBackgroundSettings(b);
  const keysA = Object.keys(normA.icons).sort();
  const keysB = Object.keys(normB.icons).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    if (keysA[i] !== keysB[i]) return false;
    const itemA = normA.icons[keysA[i]];
    const itemB = normB.icons[keysB[i]];
    if (
      itemA.sourceType !== itemB.sourceType ||
      itemA.customUrl !== itemB.customUrl ||
      itemA.sizePercent !== itemB.sizePercent ||
      itemA.color !== itemB.color
    ) {
      return false;
    }
  }
  const bgA = normA.background;
  const bgB = normB.background;
  return (
    bgA.mode === bgB.mode &&
    bgA.imageUrl === bgB.imageUrl &&
    bgA.color === bgB.color &&
    bgA.blurPx === bgB.blurPx &&
    bgA.brightnessPercent === bgB.brightnessPercent &&
    bgA.overlayColor === bgB.overlayColor &&
    bgA.overlayOpacityPercent === bgB.overlayOpacityPercent
  );
}
