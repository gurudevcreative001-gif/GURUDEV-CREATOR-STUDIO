import type {
  DynamicMenuIconKey,
  DynamicMenuIconType,
  DynamicMenuItem,
  DynamicMenuLinkType,
} from '../types/design.ts';

export interface DynamicMenuLinkPreset {
  linkType: DynamicMenuLinkType;
  label: string;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultIconKey: DynamicMenuIconKey;
  urlPlaceholder: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}

export const DYNAMIC_MENU_LINK_PRESETS: Record<DynamicMenuLinkType, DynamicMenuLinkPreset> = {
  instagram: {
    linkType: 'instagram',
    label: 'Instagram',
    defaultTitle: 'Instagram',
    defaultSubtitle: 'Open Instagram Profile',
    defaultIconKey: 'instagram',
    urlPlaceholder: 'https://www.instagram.com/gurudevstudio.official',
    accentBg: 'bg-pink-50',
    accentText: 'text-pink-600',
    accentBorder: 'border-pink-200',
  },
  youtube: {
    linkType: 'youtube',
    label: 'YouTube',
    defaultTitle: 'YouTube',
    defaultSubtitle: 'Open YouTube Channel',
    defaultIconKey: 'youtube',
    urlPlaceholder: 'https://www.youtube.com/@yourchannel',
    accentBg: 'bg-rose-50',
    accentText: 'text-rose-600',
    accentBorder: 'border-rose-200',
  },
  facebook: {
    linkType: 'facebook',
    label: 'Facebook',
    defaultTitle: 'Facebook',
    defaultSubtitle: 'Open Facebook Page',
    defaultIconKey: 'facebook',
    urlPlaceholder: 'https://www.facebook.com/yourpage',
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-600',
    accentBorder: 'border-blue-200',
  },
  telegram: {
    linkType: 'telegram',
    label: 'Telegram',
    defaultTitle: 'Telegram',
    defaultSubtitle: 'Join Telegram Channel',
    defaultIconKey: 'telegram',
    urlPlaceholder: 'https://t.me/yourchannel',
    accentBg: 'bg-sky-50',
    accentText: 'text-sky-600',
    accentBorder: 'border-sky-200',
  },
  whatsapp: {
    linkType: 'whatsapp',
    label: 'WhatsApp',
    defaultTitle: 'WhatsApp',
    defaultSubtitle: 'Open WhatsApp',
    defaultIconKey: 'whatsapp',
    urlPlaceholder: 'https://wa.me/916353894486',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-600',
    accentBorder: 'border-emerald-200',
  },
  custom: {
    linkType: 'custom',
    label: 'Custom Link',
    defaultTitle: 'Website Link',
    defaultSubtitle: 'Open Any Website',
    defaultIconKey: 'globe',
    urlPlaceholder: 'https://example.com',
    accentBg: 'bg-[#ACC0ED]/35',
    accentText: 'text-[#4975B9]',
    accentBorder: 'border-[#4975B9]/30',
  },
};

export const VALID_MENU_LINK_TYPES = new Set<DynamicMenuLinkType>([
  'instagram',
  'youtube',
  'facebook',
  'telegram',
  'whatsapp',
  'custom',
]);

export const VALID_MENU_ICON_KEYS = new Set<DynamicMenuIconKey>([
  'instagram',
  'youtube',
  'facebook',
  'telegram',
  'whatsapp',
  'globe',
  'link',
  'video',
  'photo',
  'sparkles',
  'star',
  'store',
]);

export function sanitizeMenuItemId(raw?: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  if (clean && /^[a-zA-Z0-9_-]+$/.test(clean)) {
    return clean;
  }
  return `menu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeMenuLinkType(raw: unknown): DynamicMenuLinkType {
  const val = String(raw || '').trim().toLowerCase() as DynamicMenuLinkType;
  return VALID_MENU_LINK_TYPES.has(val) ? val : 'custom';
}

export function normalizeMenuIconKey(
  raw: unknown,
  fallbackLinkType: DynamicMenuLinkType = 'custom'
): DynamicMenuIconKey {
  const val = String(raw || '').trim().toLowerCase() as DynamicMenuIconKey;
  if (VALID_MENU_ICON_KEYS.has(val)) return val;
  return DYNAMIC_MENU_LINK_PRESETS[fallbackLinkType].defaultIconKey;
}

export function normalizeMenuIconType(raw: unknown, customIconUrl?: string): DynamicMenuIconType {
  if (raw === 'custom' && String(customIconUrl || '').trim()) {
    return 'custom';
  }
  return 'preset';
}

/**
 * Sanitizes and normalizes user-entered URLs safely.
 * Blocks javascript:, data:, vbscript:, file: and malformed protocols.
 * Auto-prefixes https:// for bare domain entries or converts bare WhatsApp digits into https://wa.me/...
 */
export function sanitizeDynamicMenuUrl(
  rawUrl: unknown,
  linkType: DynamicMenuLinkType = 'custom'
): string {
  const trimmed = String(rawUrl || '').trim().slice(0, 1000);
  if (!trimmed) return '';

  // Reject dangerous or non-web schemes explicitly
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) {
    return '';
  }

  // Allow safe internal site paths starting with a single slash
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return /^\/[a-zA-Z0-9_\-#/?=&.%]*$/.test(trimmed) ? trimmed : '';
  }

  // WhatsApp convenience: allow bare phone number (e.g. 916353894486 or +91 6353894486)
  if (linkType === 'whatsapp' && /^[+\d\s()-]{8,20}$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 8) {
      const normalized = digits.length === 10 ? `91${digits}` : digits;
      return `https://wa.me/${normalized}`;
    }
  }

  // Handle @username shortcuts for Instagram / YouTube / Telegram
  if (trimmed.startsWith('@') && trimmed.length > 1) {
    const handle = trimmed.slice(1).replace(/\s+/g, '');
    if (linkType === 'instagram') return `https://www.instagram.com/${handle}`;
    if (linkType === 'youtube') return `https://www.youtube.com/@${handle}`;
    if (linkType === 'telegram') return `https://t.me/${handle}`;
  }

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith('//')
      ? `https:${trimmed}`
      : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return '';
    }
    return parsed.toString().slice(0, 1000);
  } catch {
    return '';
  }
}

export function sanitizeCustomIconUrl(raw: unknown): string {
  const trimmed = String(raw || '').trim().slice(0, 1000);
  if (!trimmed) return '';
  if (/^(javascript|vbscript):/i.test(trimmed)) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return '';
}

export function normalizeDynamicMenuItem(
  raw: Partial<DynamicMenuItem>,
  index = 0
): DynamicMenuItem | null {
  const title = String(raw.title || '').trim().slice(0, 120);
  const linkType = normalizeMenuLinkType(raw.linkType);
  const url = sanitizeDynamicMenuUrl(raw.url, linkType);
  if (!title || !url) return null;

  const customIconUrl = sanitizeCustomIconUrl(raw.customIconUrl);
  const iconType = normalizeMenuIconType(raw.iconType, customIconUrl);
  const iconKey = normalizeMenuIconKey(raw.iconKey, linkType);
  const rawOrder = Number(raw.displayOrder);
  const displayOrder = Number.isFinite(rawOrder)
    ? Math.max(0, Math.min(10000, Math.round(rawOrder)))
    : index + 1;

  return {
    id: sanitizeMenuItemId(raw.id),
    title,
    subtitle: String(raw.subtitle || '').trim().slice(0, 160),
    linkType,
    url,
    iconType,
    iconKey,
    customIconUrl: iconType === 'custom' ? customIconUrl : '',
    enabled: raw.enabled !== false,
    displayOrder,
    openInNewTab: raw.openInNewTab !== false,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function sortDynamicMenuItems(items: DynamicMenuItem[]): DynamicMenuItem[] {
  return [...items].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
}

export function getCustomerVisibleDynamicMenuItems(
  items: DynamicMenuItem[] | undefined | null
): DynamicMenuItem[] {
  if (!Array.isArray(items)) return [];
  return sortDynamicMenuItems(
    items.filter(
      (item) =>
        Boolean(item) &&
        item.enabled !== false &&
        Boolean(item.title?.trim()) &&
        Boolean(sanitizeDynamicMenuUrl(item.url, item.linkType))
    )
  );
}

/**
 * Reorders an array of DynamicMenuItem cleanly and reassigns sequential 1-based displayOrder values.
 */
export function reorderDynamicMenuItemsList(
  items: DynamicMenuItem[],
  fromIndex: number,
  toIndex: number
): DynamicMenuItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((item, idx) => ({
    ...item,
    displayOrder: idx + 1,
  }));
}

export function validateDynamicMenuDraft(draft: {
  title: string;
  url: string;
  linkType: DynamicMenuLinkType;
  iconType: DynamicMenuIconType;
  customIconUrl: string;
}): string | null {
  if (!draft.title.trim()) {
    return 'Please enter a Menu Item Name.';
  }
  if (draft.title.trim().length > 120) {
    return 'Menu Item Name must be 120 characters or less.';
  }
  const safeUrl = sanitizeDynamicMenuUrl(draft.url, draft.linkType);
  if (!safeUrl) {
    return 'Please enter a valid website URL or link (for example https://instagram.com/yourpage).';
  }
  if (draft.iconType === 'custom' && !sanitizeCustomIconUrl(draft.customIconUrl)) {
    return 'Please upload a custom icon/logo or switch to a Preset Icon.';
  }
  return null;
}

export function createStarterMenuPresets(baseOrder = 1): Array<Omit<DynamicMenuItem, 'createdAt' | 'updatedAt'>> {
  return [
    {
      id: 'preset_instagram',
      title: 'Instagram',
      subtitle: 'Open Instagram Profile',
      linkType: 'instagram',
      url: 'https://www.instagram.com/gurudevstudio.official',
      iconType: 'preset',
      iconKey: 'instagram',
      customIconUrl: '',
      enabled: true,
      displayOrder: baseOrder,
      openInNewTab: true,
    },
    {
      id: 'preset_youtube',
      title: 'YouTube',
      subtitle: 'Open YouTube Channel',
      linkType: 'youtube',
      url: 'https://www.youtube.com',
      iconType: 'preset',
      iconKey: 'youtube',
      customIconUrl: '',
      enabled: true,
      displayOrder: baseOrder + 1,
      openInNewTab: true,
    },
    {
      id: 'preset_facebook',
      title: 'Facebook',
      subtitle: 'Open Facebook Page',
      linkType: 'facebook',
      url: 'https://www.facebook.com',
      iconType: 'preset',
      iconKey: 'facebook',
      customIconUrl: '',
      enabled: true,
      displayOrder: baseOrder + 2,
      openInNewTab: true,
    },
    {
      id: 'preset_whatsapp',
      title: 'WhatsApp',
      subtitle: 'Open WhatsApp',
      linkType: 'whatsapp',
      url: 'https://wa.me/916353894486',
      iconType: 'preset',
      iconKey: 'whatsapp',
      customIconUrl: '',
      enabled: true,
      displayOrder: baseOrder + 3,
      openInNewTab: true,
    },
  ];
}
