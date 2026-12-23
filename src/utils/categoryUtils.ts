import type {
  CategoryIconKey,
  ServiceCategoryConfig,
  ServiceItem,
  SiteSettings,
} from '../types/design.ts';
import { calculateSelectiveServicePricing, normalizeServiceDiscountFields } from './pricing.ts';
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
  VIDEO_EDITING: 'cat-video-editing',
  DESIGNING: 'cat-other-designing',
  OTHER_DESIGNING: 'cat-other-designing',
  SHOOTING: 'cat-shooting',
  DIGITAL_MARKETING_BUSINESS: 'cat-digital-marketing-business',
} as const;

export const PERMANENT_CATEGORY_LOGO_BY_KEY: Partial<Record<CategoryIconKey, string>> = {
  instagram: '/assets/aistudio/4c5256619805526f82cbe5dd3a7f4f07_ccd15228.jpg',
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
    id: PLATFORM_CATEGORY_IDS.VIDEO_EDITING,
    name: 'Video Editing Services',
    description: 'Professional video editing for Reels, Shorts, Vlogs, Status, Birthdays & Weddings.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.video || '',
    iconKey: 'video',
    enabled: true,
    displayOrder: 2,
  },
  {
    id: PLATFORM_CATEGORY_IDS.DESIGNING,
    name: 'Designing Services',
    description:
      'Business posters, logos, visiting cards, invitations, Shraddhanjali, Facebook, YouTube & festival designs.',
    imageUrl: '',
    logoUrl: PERMANENT_CATEGORY_LOGO_BY_KEY.design || '',
    iconKey: 'design',
    enabled: true,
    displayOrder: 3,
  },
  {
    id: PLATFORM_CATEGORY_IDS.SHOOTING,
    name: 'Shooting Service',
    description:
      'Photography, videography, wedding & pre-wedding shoots, product shoots, and event coverage.',
    imageUrl: '',
    logoUrl: '',
    iconKey: 'photo',
    enabled: true,
    displayOrder: 4,
  },
  {
    id: PLATFORM_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    name: 'Digital Marketing & Creative Business',
    description:
      'Account management, Google Business, ad campaigns, websites, digital catalogues & business growth.',
    imageUrl: '',
    logoUrl: '',
    iconKey: 'marketing',
    enabled: true,
    displayOrder: 5,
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

const RETIRED_CONSOLIDATED_CATEGORY_IDS = new Set([
  'cat-facebook',
  'cat-youtube',
  'cat-whatsapp',
  'cat-social-media-designing',
  'cat-digital-marketing',
  'cat-logo-branding',
  'cat-website-creative',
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
  'designing services',
  'logo & branding design',
  'social media designing',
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
  'marketing',
  'branding',
  'website',
];

export function inferCategoryIconKey(
  cat: Partial<Pick<ServiceCategoryConfig, 'id' | 'name' | 'iconKey' | 'logoUrl'>>
): CategoryIconKey {
  if (cat.iconKey && VALID_ICON_KEYS.includes(cat.iconKey)) {
    return cat.iconKey;
  }
  const idLower = String(cat.id || '').toLowerCase();
  const nameLower = String(cat.name || '').toLowerCase();
  if (
    idLower.includes('shooting') ||
    nameLower.includes('shooting') ||
    idLower.includes('photo') ||
    nameLower.includes('photo')
  ) {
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
  if (idLower.includes('marketing') || nameLower.includes('marketing')) return 'marketing';
  if (idLower.includes('branding') || nameLower.includes('branding') || nameLower.includes('logo')) {
    return 'branding';
  }
  if (idLower.includes('website') || nameLower.includes('website')) return 'website';
  if (idLower.includes('social-media') || nameLower.includes('social media')) return 'instagram';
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
  if (
    cat.iconKey === 'custom' ||
    cat.iconKey === 'marketing' ||
    cat.iconKey === 'branding' ||
    cat.iconKey === 'website' ||
    cat.iconKey === 'photo' ||
    cat.iconKey === 'graphic' ||
    cat.iconKey === 'whatsapp'
  ) {
    return '';
  }
  if (cat.iconKey && PERMANENT_CATEGORY_LOGO_BY_KEY[cat.iconKey]) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY[cat.iconKey] || '';
  }
  const idLower = String(cat.id || '').toLowerCase();
  const nameLower = String(cat.name || '').toLowerCase();
  if (
    idLower.includes('marketing') ||
    nameLower.includes('marketing') ||
    idLower.includes('branding') ||
    nameLower.includes('branding') ||
    idLower.includes('website') ||
    nameLower.includes('website') ||
    idLower.includes('shooting') ||
    nameLower.includes('shooting') ||
    idLower.includes('photo') ||
    nameLower.includes('photo') ||
    idLower.includes('whatsapp') ||
    nameLower.includes('whatsapp')
  ) {
    return '';
  }
  if (idLower.includes('instagram') || nameLower.includes('instagram')) {
    return PERMANENT_CATEGORY_LOGO_BY_KEY.instagram || '';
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

export interface NormalizeCategoryOptions {
  allowLegacyVideoUpgrade?: boolean;
  preserveExactList?: boolean;
}

function isShootingCategoryConfig(cat: Pick<ServiceCategoryConfig, 'id' | 'name' | 'iconKey'>): boolean {
  const idLower = String(cat.id || '').toLowerCase();
  const nameLower = String(cat.name || '').toLowerCase();
  return (
    idLower === PLATFORM_CATEGORY_IDS.SHOOTING ||
    idLower.startsWith('cat-shooting') ||
    nameLower.includes('shooting') ||
    cat.iconKey === 'photo'
  );
}

function isDigitalMarketingBusinessCategory(cat: Pick<ServiceCategoryConfig, 'id' | 'name'>): boolean {
  const idLower = String(cat.id || '').toLowerCase();
  const nameLower = String(cat.name || '').toLowerCase();
  return (
    idLower === PLATFORM_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS ||
    nameLower.includes('digital marketing')
  );
}

export function reconcileFiveMainCategories(
  mapped: ServiceCategoryConfig[]
): ServiceCategoryConfig[] {
  const usedIds = new Set<string>();

  const findMatch = (template: ServiceCategoryConfig): ServiceCategoryConfig | undefined => {
    if (template.id === PLATFORM_CATEGORY_IDS.INSTAGRAM) {
      return mapped.find(
        (c) =>
          !usedIds.has(c.id) &&
          (c.id === PLATFORM_CATEGORY_IDS.INSTAGRAM ||
            c.name.trim().toLowerCase() === 'instagram services')
      );
    }
    if (template.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING) {
      return mapped.find(
        (c) =>
          !usedIds.has(c.id) &&
          (c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING ||
            c.name.trim().toLowerCase() === 'video editing services')
      );
    }
    if (template.id === PLATFORM_CATEGORY_IDS.DESIGNING) {
      return (
        mapped.find(
          (c) =>
            !usedIds.has(c.id) &&
            (c.id === PLATFORM_CATEGORY_IDS.DESIGNING ||
              c.name.trim().toLowerCase() === 'designing services' ||
              c.name.trim().toLowerCase() === 'other designing services' ||
              c.name.trim().toLowerCase() === 'other design services')
        ) ||
        mapped.find(
          (c) =>
            !usedIds.has(c.id) &&
            (c.id === 'cat-logo-branding' || c.id === 'cat-social-media-designing')
        )
      );
    }
    if (template.id === PLATFORM_CATEGORY_IDS.SHOOTING) {
      return mapped.find((c) => !usedIds.has(c.id) && isShootingCategoryConfig(c));
    }
    return (
      mapped.find((c) => !usedIds.has(c.id) && isDigitalMarketingBusinessCategory(c)) ||
      mapped.find(
        (c) =>
          !usedIds.has(c.id) &&
          (c.id === 'cat-digital-marketing' || c.id === 'cat-website-creative')
      )
    );
  };

  const reconciledFive: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES.map(
    (template, idx) => {
      const match = findMatch(template);
      if (match) {
        usedIds.add(match.id);
        const keepCustomShootingId =
          template.id === PLATFORM_CATEGORY_IDS.SHOOTING &&
          match.id.toLowerCase().startsWith('cat-shooting')
            ? match.id
            : template.id;
        const normalizedName =
          match.name.trim().toLowerCase() === 'other designing services' ||
          match.name.trim().toLowerCase() === 'other design services' ||
          match.name.trim().toLowerCase() === 'logo & branding design' ||
          match.name.trim().toLowerCase() === 'digital marketing'
            ? template.name
            : match.name || template.name;

        return {
          ...match,
          id: keepCustomShootingId,
          name: normalizedName,
          description: match.description?.trim() ? match.description : template.description,
          logoUrl: match.logoUrl?.trim()
            ? match.logoUrl
            : match.iconKey === 'custom'
              ? ''
              : template.logoUrl || '',
          iconKey: match.iconKey === 'custom' || match.logoUrl ? match.iconKey : template.iconKey,
          enabled: match.enabled !== false,
          displayOrder: idx + 1,
        };
      }
      return {
        ...template,
        enabled: true,
        displayOrder: idx + 1,
      };
    }
  );

  // Preserve any Admin-created custom categories beyond the retired legacy platform defaults
  const extras = mapped
    .filter((c) => !usedIds.has(c.id) && !RETIRED_CONSOLIDATED_CATEGORY_IDS.has(c.id))
    .slice(0, MAX_CATEGORIES - reconciledFive.length)
    .map((c, idx) => ({
      ...c,
      displayOrder: reconciledFive.length + idx + 1,
    }));

  return [...reconciledFive, ...extras];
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

  if (options?.preserveExactList) {
    return mapped;
  }

  const hasRetiredLegacyIds = mapped.some((c) => RETIRED_CONSOLIDATED_CATEGORY_IDS.has(c.id));
  const hasOtherDesigningAlias = mapped.some(
    (c) =>
      c.name.trim().toLowerCase() === 'other designing services' ||
      c.name.trim().toLowerCase() === 'other design services'
  );
  const presentMainSlots = [
    mapped.some((c) => c.id === PLATFORM_CATEGORY_IDS.INSTAGRAM),
    mapped.some((c) => c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING),
    mapped.some((c) => c.id === PLATFORM_CATEGORY_IDS.DESIGNING),
    mapped.some((c) => isShootingCategoryConfig(c)),
    mapped.some((c) => isDigitalMarketingBusinessCategory(c)),
  ].filter(Boolean).length;

  // Automatically upgrade partial/legacy Firestore category sets to the 5 Main Categories
  // while leaving any 4-5 slot Admin customization (single delete, rename, toggle, custom category) untouched.
  if (hasRetiredLegacyIds || hasOtherDesigningAlias || presentMainSlots < 4) {
    return reconcileFiveMainCategories(mapped);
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

  const fingerprint = `${service.id || ''} ${service.serviceId || ''} ${service.name || ''} ${service.category || ''}`.toLowerCase();

  // 1. Video Editing Services (check before Instagram so "Instagram Reels Editing" stays in Video Editing)
  if (
    fingerprint.includes('video editing') ||
    fingerprint.includes('reels editing') ||
    fingerprint.includes('shorts editing') ||
    fingerprint.includes('vlogs editing') ||
    fingerprint.includes('story videos') ||
    fingerprint.includes('birthday video') ||
    fingerprint.includes('anniversary video') ||
    fingerprint.includes('wedding highlights') ||
    fingerprint.includes('teaser editing') ||
    fingerprint.includes('slideshow video') ||
    fingerprint.includes('status video') ||
    fingerprint.includes('promotional video') ||
    fingerprint.includes('voiceover video') ||
    fingerprint.includes('invitation video') ||
    fingerprint.includes('festival video')
  ) {
    const videoCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING ||
        c.iconKey === 'video' ||
        c.name.toLowerCase().includes('video editing')
    );
    if (videoCat) return videoCat.id;
  }

  // 2. Shooting Service
  if (
    explicitCategoryId.toLowerCase().startsWith('cat-shooting') ||
    fingerprint.includes('shooting') ||
    fingerprint.includes('photography') ||
    fingerprint.includes('videography') ||
    fingerprint.includes('drone shoot') ||
    fingerprint.includes('candid shoot')
  ) {
    const shootingCat = safeCategories.find((c) => isShootingCategoryConfig(c));
    if (shootingCat) return shootingCat.id;
  }

  // 3. Digital Marketing & Creative Business
  if (
    explicitCategoryId === 'cat-digital-marketing' ||
    explicitCategoryId === 'cat-website-creative' ||
    fingerprint.includes('digital marketing') ||
    fingerprint.includes('creative business') ||
    fingerprint.includes('account management') ||
    fingerprint.includes('page management') ||
    fingerprint.includes('post management') ||
    fingerprint.includes('content planning') ||
    fingerprint.includes('profile setup') ||
    fingerprint.includes('bio optimization') ||
    fingerprint.includes('page setup') ||
    fingerprint.includes('promotion strategy') ||
    fingerprint.includes('google business') ||
    fingerprint.includes('consultation') ||
    fingerprint.includes('online promotion') ||
    fingerprint.includes('campaign design') ||
    fingerprint.includes('website') ||
    fingerprint.includes('e-commerce') ||
    fingerprint.includes('ecommerce') ||
    fingerprint.includes('pwa app') ||
    fingerprint.includes('catalogue') ||
    fingerprint.includes('catalog')
  ) {
    const dmCat = safeCategories.find((c) => isDigitalMarketingBusinessCategory(c));
    if (dmCat) return dmCat.id;
  }

  // 4. Instagram Services
  if (fingerprint.includes('instagram')) {
    const igCat = safeCategories.find(
      (c) =>
        c.id === PLATFORM_CATEGORY_IDS.INSTAGRAM ||
        c.iconKey === 'instagram' ||
        c.name.toLowerCase().includes('instagram')
    );
    if (igCat) return igCat.id;
  }

  // 5. Designing Services (includes Logo & Branding, Business, Invitation, Festival, Shraddhanjali, Facebook, YouTube, WhatsApp)
  const designCat =
    safeCategories.find((c) => c.id === PLATFORM_CATEGORY_IDS.DESIGNING) ||
    safeCategories.find(
      (c) => c.iconKey === 'design' || LEGACY_OTHER_DESIGNING_NAMES.has(c.name.toLowerCase())
    ) ||
    safeCategories[safeCategories.length - 1];

  return designCat?.id || PLATFORM_CATEGORY_IDS.DESIGNING;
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
  const pricing = calculateSelectiveServicePricing(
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
    category: matchedCat?.name || raw.category || 'Designing Services',
    imageUrl: syncedMedia.imageUrl,
    photos: syncedMedia.photos,
    features: cleanFeatures,
    originalPrice: discountFields.price,
    discountedPrice: pricing.finalOfferPrice,
    offerEnabled: discountFields.offerEnabled,
    specialOfferBadge: String(raw.specialOfferBadge || '').trim().slice(0, 60),
    orderEnabled: raw.orderEnabled !== false,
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

