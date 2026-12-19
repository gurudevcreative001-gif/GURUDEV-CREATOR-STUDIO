import type {
  CategoryIconKey,
  ServiceCategoryConfig,
  ServiceItem,
  SiteSettings,
} from '../types/design.ts';
import { calculateServicePricing, normalizeServiceDiscountFields } from './pricing.ts';
import {
  sanitizeServiceFeatures,
  sanitizeServicePhotosList,
  syncServicePhotosAndCover,
} from './serviceDetailsUtils.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';

export const MAX_CATEGORIES = 10;
export const MAX_CUSTOM_SERVICES = 30;

export const PLATFORM_CATEGORY_IDS = {
  INSTAGRAM: 'cat-instagram',
  FACEBOOK: 'cat-facebook',
  YOUTUBE: 'cat-youtube',
  WHATSAPP: 'cat-whatsapp',
  OTHER_DESIGNING: 'cat-other-designing',
  VIDEO_EDITING: 'cat-video-editing',
} as const;

export const PERMANENT_CATEGORY_LOGO_BY_KEY: Partial<Record<CategoryIconKey, string>> = {
  instagram: '/assets/aistudio/4c5256619805526f82cbe5dd3a7f4f07_ccd15228.jpg',
  facebook: '/assets/aistudio/7bed398644d61cae7c4dd853b558a1c9_c51d7f6f.jpg',
  youtube: '/assets/aistudio/52c7ce2a105f546720f14203a31f0f6d_706bc9bf.jpg',
  video: '/assets/aistudio/8748e66279fec186da3b32b310028755_d5e3d16c.jpg',
  design: '/assets/aistudio/54a8d473c815e07f75b94659b8092591_188bd5ad.jpg',
};

export const DEFAULT_PLATFORM_CATEGORIES: ServiceCategoryConfig[] = [
  {
    id: PLATFORM_CATEGORY_IDS.INSTAGRAM,
    name: 'Instagram Services',
    description: 'Instagram posts, stories, highlight covers & engaging social graphics.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.instagram || '',
    iconKey: 'instagram',
    enabled: true,
    displayOrder: 1,
  },
  {
    id: PLATFORM_CATEGORY_IDS.FACEBOOK,
    name: 'Facebook Services',
    description: 'Facebook promotional posts, cover banners & business feed creatives.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.facebook || '',
    iconKey: 'facebook',
    enabled: true,
    displayOrder: 2,
  },
  {
    id: PLATFORM_CATEGORY_IDS.YOUTUBE,
    name: 'YouTube Services',
    description: 'High-CTR YouTube thumbnails, channel banners & creator graphics.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.youtube || '',
    iconKey: 'youtube',
    enabled: true,
    displayOrder: 3,
  },
  {
    id: PLATFORM_CATEGORY_IDS.VIDEO_EDITING,
    name: 'Video Editing Services',
    description: 'Professional video editing for Reels, Shorts, Vlogs, Status, Birthdays & Weddings.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.video || '',
    iconKey: 'video',
    enabled: true,
    displayOrder: 4,
  },
  {
    id: PLATFORM_CATEGORY_IDS.WHATSAPP,
    name: 'WhatsApp Services',
    description: 'WhatsApp status flyers, broadcast promos & festive wish creatives.',
    imageUrl: '',
    logoUrl: '',
    iconKey: 'whatsapp',
    enabled: true,
    displayOrder: 5,
  },
  {
    id: PLATFORM_CATEGORY_IDS.OTHER_DESIGNING,
    name: 'Other Designing Services',
    description:
      'Business posters, visiting cards, logos, Gujarati invitations, Shraddhanjali & festival designs.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.design || '',
    iconKey: 'design',
    enabled: true,
    displayOrder: 6,
  },
];

export const LEGACY_DEFAULT_CATEGORY_IDS = new Set([
  'cat-social-media',
  'cat-business',
  'cat-invitation',
  'cat-shraddhanjali',
  'cat-festival',
  'cat-special',
]);

export const LEGACY_OTHER_DESIGNING_NAMES = new Set([
  'social media design',
  'business design',
  'invitation card design',
  'shraddhanjali design',
  'festival & religious design',
  'special design',
  'other designing services',
  'other design services',
]);

const VALID_ICON_KEYS: readonly CategoryIconKey[] = [
  'instagram',
  'facebook',
  'youtube',
  'whatsapp',
  'design',
  'custom',
  'video',
  'photo',
  'graphic',
];

export function inferCategoryIconKey(
  cat: Partial<Pick<ServiceCategoryConfig, 'id' | 'name' | 'iconKey' | 'logoUrl'>>
): CategoryIconKey {
  if (cat.iconKey && VALID_ICON_KEYS.includes(cat.iconKey)) {
    return cat.iconKey;
  }
  const idLower = String(cat.id || '').toLowerCase();
  const nameLower = String(cat.name || '').toLowerCase();
  if (idLower.includes('photo') || nameLower.includes('photo')) {
    return 'photo';
  }
  if (idLower.includes('graphic') || nameLower.includes('graphic')) {
    return 'graphic';
  }
  if (
    idLower.includes('video') ||
    nameLower.includes('video') ||
    idLower.includes('editing') ||
    nameLower.includes('editing')
  ) {
    return 'video';
  }
  if (idLower.includes('instagram') || nameLower.includes('instagram')) return 'instagram';
  if (idLower.includes('facebook') || nameLower.includes('facebook')) return 'facebook';
  if (idLower.includes('youtube') || nameLower.includes('youtube')) return 'youtube';
  if (idLower.includes('whatsapp') || nameLower.includes('whatsapp')) return 'whatsapp';
  if (idLower.includes('other') || nameLower.includes('design')) return 'design';
  return cat.logoUrl ? 'custom' : 'design';
}

export function getPermanentCategoryLogoUrl(
  cat?: Partial<Pick<ServiceCategoryConfig, 'id' | 'name' | 'iconKey'>> | null
): string {
  if (!cat) return '';
  if (cat.iconKey === 'custom') return '';
  if (cat.iconKey && PERMANENT_CATEGORY_LOGO_BY_KEY[cat.iconKey]) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY[cat.iconKey] || '';
  }
  const idLower = String(cat.id || '').toLowerCase();
  const nameLower = String(cat.name || '').toLowerCase();
  if (idLower.includes('photo') || nameLower.includes('photo')) return '';
  if (idLower.includes('whatsapp') || nameLower.includes('whatsapp')) return '';
  if (idLower.includes('instagram') || nameLower.includes('instagram')) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY.instagram || '';
  }
  if (idLower.includes('facebook') || nameLower.includes('facebook')) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY.facebook || '';
  }
  if (idLower.includes('youtube') || nameLower.includes('youtube')) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY.youtube || '';
  }
  if (
    idLower.includes('video') ||
    nameLower.includes('video') ||
    idLower.includes('editing') ||
    nameLower.includes('editing')
  ) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY.video || '';
  }
  if (idLower.includes('other-designing') || nameLower.includes('design')) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY.design || '';
  }
  return '';
}

export function isLegacySeedCategorySet(raw: unknown): boolean {
  if (!Array.isArray(raw) || raw.length === 0) return false;
  const ids = raw
    .filter((item): item is Partial<ServiceCategoryConfig> => typeof item === 'object' && item !== null)
    .map((item) => String(item.id || '').trim());
  if (ids.length === 0) return false;
  return ids.every((id) => LEGACY_DEFAULT_CATEGORY_IDS.has(id));
}

const LEGACY_FIVE_PLATFORM_IDS = new Set<string>([
  PLATFORM_CATEGORY_IDS.INSTAGRAM,
  PLATFORM_CATEGORY_IDS.FACEBOOK,
  PLATFORM_CATEGORY_IDS.YOUTUBE,
  PLATFORM_CATEGORY_IDS.WHATSAPP,
  PLATFORM_CATEGORY_IDS.OTHER_DESIGNING,
]);

export interface NormalizeCategoryOptions {
  allowLegacyVideoUpgrade?: boolean;
}

export function normalizeCategoryConfigList(
  raw: unknown,
  options?: NormalizeCategoryOptions
): ServiceCategoryConfig[] {
  if (!Array.isArray(raw) || raw.length === 0 || isLegacySeedCategorySet(raw)) {
    return DEFAULT_PLATFORM_CATEGORIES.map((c) => ({ ...c }));
  }

  const mapped: ServiceCategoryConfig[] = raw
    .filter((item): item is Partial<ServiceCategoryConfig> => typeof item === 'object' && item !== null)
    .slice(0, MAX_CATEGORIES)
    .map((item, idx) => {
      const id = String(item.id || '').trim().slice(0, 80) || `cat-${idx + 1}`;
      const name = String(item.name || '').trim().slice(0, 80) || `Category ${idx + 1}`;
      const rawLogoUrl = sanitizePersistedMediaUrl(item.logoUrl, 1000);
      const imageUrl = sanitizePersistedMediaUrl(item.imageUrl, 1000);
      const iconKey = inferCategoryIconKey({ id, name, iconKey: item.iconKey, logoUrl: rawLogoUrl });
      const logoUrl = rawLogoUrl || getPermanentCategoryLogoUrl({ id, name, iconKey });
      return {
        id,
        name,
        description: String(item.description || '').trim().slice(0, 300),
        imageUrl,
        logoUrl,
        iconKey,
        enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
        displayOrder:
          typeof item.displayOrder === 'number' && Number.isFinite(item.displayOrder)
            ? Math.max(0, Math.min(100, Math.round(item.displayOrder)))
            : idx + 1,
      };
    })
    .sort((a, b) => a.displayOrder - b.displayOrder);

  // Only upgrade untouched 5-category Firestore docs when explicitly flagged (pre-video migration),
  // never after Video Editing has been seeded or manually deleted by Admin.
  if (options?.allowLegacyVideoUpgrade) {
    const isPreVideoLegacyFive =
      mapped.length === 5 &&
      mapped.every((c) => LEGACY_FIVE_PLATFORM_IDS.has(c.id)) &&
      !mapped.some((c) => c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING);

    if (isPreVideoLegacyFive) {
      const videoEditingCat = DEFAULT_PLATFORM_CATEGORIES.find(
        (c) => c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING
      )!;
      const ytIndex = mapped.findIndex((c) => c.id === PLATFORM_CATEGORY_IDS.YOUTUBE);
      const insertAt = ytIndex >= 0 ? ytIndex + 1 : 3;
      const upgraded = [...mapped];
      upgraded.splice(insertAt, 0, { ...videoEditingCat });
      return upgraded.map((c, idx) => ({ ...c, displayOrder: idx + 1 }));
    }
  }

  return mapped;
}

/**
 * Resolves the authoritative categoryId for any service record — works identically
 * for newly created services with explicit categoryId AND legacy Firestore services
 * that only carry old `category` strings or service IDs.
 */
export function resolveServiceCategoryId(
  service: Pick<ServiceItem, 'id' | 'serviceId' | 'name' | 'categoryId' | 'category'>,
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES
): string {
  const safeCategories =
    categories && categories.length > 0 ? categories : DEFAULT_PLATFORM_CATEGORIES;

  const explicitCategoryId = String(service.categoryId || '').trim();
  if (
    explicitCategoryId &&
    safeCategories.some((c) => c.id.toLowerCase() === explicitCategoryId.toLowerCase())
  ) {
    return safeCategories.find((c) => c.id.toLowerCase() === explicitCategoryId.toLowerCase())!.id;
  }

  const rawCategoryName = String(service.category || '').trim().toLowerCase();
  if (rawCategoryName) {
    const exactNameMatch = safeCategories.find(
      (c) => c.name.trim().toLowerCase() === rawCategoryName
    );
    if (exactNameMatch) {
      return exactNameMatch.id;
    }
  }

  // Deterministic platform detection for legacy SOCIAL MEDIA DESIGN and unmigrated docs
  const fingerprint = `${service.id || ''} ${service.serviceId || ''} ${service.name || ''} ${service.category || ''}`.toLowerCase();

  if (
    fingerprint.includes('video editing') ||
    fingerprint.includes('reels editing') ||
    fingerprint.includes('shorts editing') ||
    fingerprint.includes('vlogs editing') ||
    fingerprint.includes('story videos') ||
    fingerprint.includes('birthday video') ||
    fingerprint.includes('anniversary video') ||
    fingerprint.includes('wedding highlights')
  ) {
    const videoCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING ||
        c.iconKey === 'video' ||
        c.name.toLowerCase().includes('video editing')
    );
    if (videoCat) return videoCat.id;
  }

  if (fingerprint.includes('instagram')) {
    const igCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.INSTAGRAM ||
        c.iconKey === 'instagram' ||
        c.name.toLowerCase().includes('instagram')
    );
    if (igCat) return igCat.id;
  }

  if (fingerprint.includes('facebook')) {
    const fbCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.FACEBOOK ||
        c.iconKey === 'facebook' ||
        c.name.toLowerCase().includes('facebook')
    );
    if (fbCat) return fbCat.id;
  }

  if (fingerprint.includes('youtube')) {
    const ytCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.YOUTUBE ||
        c.iconKey === 'youtube' ||
        c.name.toLowerCase().includes('youtube')
    );
    if (ytCat) return ytCat.id;
  }

  if (fingerprint.includes('whatsapp')) {
    const waCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.WHATSAPP ||
        c.iconKey === 'whatsapp' ||
        c.name.toLowerCase().includes('whatsapp')
    );
    if (waCat) return waCat.id;
  }

  // Fallback for BUSINESS DESIGN, INVITATION CARD DESIGN, SHRADDHANJALI, FESTIVAL, SPECIAL, social ad poster
  const otherCat =
    safeCategories.find((c) => c.id === PLATFORM_CATEGORY_IDS.OTHER_DESIGNING) ||
    safeCategories.find(
      (c) => c.iconKey === 'design' || LEGACY_OTHER_DESIGNING_NAMES.has(c.name.toLowerCase())
    ) ||
    safeCategories[safeCategories.length - 1];

  return otherCat?.id || PLATFORM_CATEGORY_IDS.OTHER_DESIGNING;
}

export function resolveCategoryBySelection(
  selection: string | 'ALL',
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES
): ServiceCategoryConfig | null {
  if (!selection || selection === 'ALL') return null;
  const safeCategories =
    categories && categories.length > 0 ? categories : DEFAULT_PLATFORM_CATEGORIES;
  const lower = selection.trim().toLowerCase();
  return (
    safeCategories.find((c) => c.id.toLowerCase() === lower) ||
    safeCategories.find((c) => c.name.trim().toLowerCase() === lower) ||
    null
  );
}

/**
 * Normalizes a ServiceItem so canonical schema fields (`serviceId`, `serviceName`,
 * `categoryId`, `originalPrice`, `discountedPrice`, `offerEnabled`, `isActive`)
 * are always populated cleanly alongside legacy fields.
 */
export function normalizeServiceRecord(
  raw: ServiceItem,
  settings?: Pick<SiteSettings, 'discountPercent' | 'discountFlat' | 'discountLabel' | 'categories'>,
  categories: ServiceCategoryConfig[] = settings?.categories || DEFAULT_PLATFORM_CATEGORIES
): ServiceItem {
  const safeId = String(raw.id || raw.serviceId || '').trim();
  const safeName = String(raw.name || raw.serviceName || '').trim();
  const resolvedOriginalPrice =
    typeof raw.price === 'number' && Number.isFinite(raw.price) && raw.price >= 0
      ? raw.price
      : typeof raw.originalPrice === 'number' &&
          Number.isFinite(raw.originalPrice) &&
          raw.originalPrice >= 0
        ? raw.originalPrice
        : 0;
  const discountFields = normalizeServiceDiscountFields({
    ...raw,
    price: resolvedOriginalPrice,
  });
  const enabledFlag =
    typeof raw.enabled === 'boolean'
      ? raw.enabled
      : typeof raw.isActive === 'boolean'
        ? raw.isActive
        : true;
  const resolvedCategoryId = resolveServiceCategoryId(
    {
      id: safeId,
      serviceId: safeId,
      name: safeName,
      categoryId: raw.categoryId,
      category: raw.category,
    },
    categories
  );
  const matchedCat = categories.find((c) => c.id === resolvedCategoryId);
  const pricing = calculateServicePricing(
    {
      ...raw,
      ...discountFields,
    },
    settings
  );

  const syncedMedia = syncServicePhotosAndCover(
    sanitizeServicePhotosList(raw.photos),
    raw.imageUrl || ''
  );
  const cleanFeatures = sanitizeServiceFeatures(raw.features);

  return {
    ...raw,
    ...discountFields,
    id: safeId,
    serviceId: safeId,
    name: safeName,
    serviceName: safeName,
    categoryId: resolvedCategoryId,
    category: matchedCat?.name || raw.category || 'Other Designing Services',
    imageUrl: syncedMedia.imageUrl,
    photos: syncedMedia.photos,
    features: cleanFeatures,
    originalPrice: discountFields.price,
    discountedPrice: pricing.finalOfferPrice,
    offerEnabled: discountFields.offerEnabled,
    enabled: enabledFlag,
    isActive: enabledFlag,
    status: enabledFlag ? 'active' : 'inactive',
  };
}

/**
 * Returns the enabled Home Screen categories in display order
 * (Instagram, Facebook, YouTube, Video Editing, WhatsApp, Other Designing, plus any enabled custom categories).
 */
export function getHomeDisplayCategories(
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES
): ServiceCategoryConfig[] {
  const normalized = normalizeCategoryConfigList(categories);
  return normalized.filter((c) => c.enabled !== false);
}

/**
 * Strictly filters ONLY active services belonging to a specific categoryId
 * (never returns all services together when a category is active).
 */
export function filterActiveServicesForCategory(
  services: ServiceItem[],
  categoryId: string,
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES,
  searchQuery = ''
): ServiceItem[] {
  const normalizedCategories = normalizeCategoryConfigList(categories).filter(
    (c) => c.enabled !== false
  );
  const activeCategory = resolveCategoryBySelection(categoryId, normalizedCategories);
  if (!activeCategory) return [];

  const q = searchQuery.trim().toLowerCase();
  return services
    .filter((svc) => svc.enabled && svc.isActive !== false)
    .filter((svc) => resolveServiceCategoryId(svc, normalizedCategories) === activeCategory.id)
    .filter((svc) => {
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q) ||
        activeCategory.name.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

/**
 * Counts Admin-added custom services (non-seed catalog items) so up to 30 custom
 * services can be managed cleanly without forcing deletion of the 53 seeded catalog items.
 */
export function getCustomAddedServiceCount(
  services: ReadonlyArray<Pick<ServiceItem, 'id'>>,
  seedServiceIds: ReadonlySet<string>
): number {
  return services.filter((svc) => !seedServiceIds.has(svc.id)).length;
}

/**
 * Checks whether another service inside the same category already has the given name.
 */
export function hasDuplicateServiceInCategory(
  services: ReadonlyArray<Pick<ServiceItem, 'id' | 'serviceId' | 'name' | 'categoryId' | 'category'>>,
  serviceName: string,
  categoryId: string,
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES,
  excludeServiceId?: string
): boolean {
  const cleanName = serviceName.trim().toLowerCase();
  if (!cleanName || !categoryId) return false;
  return services.some((svc) => {
    if (excludeServiceId && svc.id === excludeServiceId) return false;
    return (
      resolveServiceCategoryId(svc, categories) === categoryId &&
      svc.name.trim().toLowerCase() === cleanName
    );
  });
}

/**
 * Computes total and active service counts keyed by categoryId.
 */
export function countServicesByCategory(
  services: ReadonlyArray<
    Pick<ServiceItem, 'id' | 'serviceId' | 'name' | 'categoryId' | 'category' | 'enabled' | 'isActive'>
  >,
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES
): Record<string, { total: number; active: number }> {
  const result: Record<string, { total: number; active: number }> = {};
  for (const cat of categories) {
    result[cat.id] = { total: 0, active: 0 };
  }
  for (const svc of services) {
    const cid = resolveServiceCategoryId(svc, categories);
    if (!result[cid]) {
      result[cid] = { total: 0, active: 0 };
    }
    result[cid].total += 1;
    if (svc.enabled !== false && svc.isActive !== false) {
      result[cid].active += 1;
    }
  }
  return result;
}

