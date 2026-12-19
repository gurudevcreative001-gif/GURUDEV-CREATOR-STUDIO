import {
  DEFAULT_MENU_VISIBILITY,
  DEFAULT_SITE_SETTINGS,
} from '../data/seedCatalog.ts';
import type {
  ServiceCategoryConfig,
  SiteSettings,
  WebsiteGalleryItem,
  WebsiteSectionPhotos,
  WebsiteSliderItem,
} from '../types/design.ts';
import { normalizeCategoryConfigList } from '../utils/categoryUtils.ts';
import { normalizeLogoEditorSettings } from '../utils/logoEditorUtils.ts';
import { normalizeMenuVisibility } from '../utils/menuConfig.ts';
import {
  normalizeMediaBackupsMap,
  sanitizePersistedMediaUrl,
} from '../utils/permanentMediaUtils.ts';
import { normalizeDateString } from '../utils/pricing.ts';
import { OFFICIAL_OWNER_EMAIL, OFFICIAL_OWNER_NAME } from '../utils/profileUtils.ts';
import {
  resolveWhatsAppCommunityEnabled,
  resolveWhatsAppCommunityMarqueeText,
  resolveWhatsAppCommunityUrl,
} from '../utils/whatsappConfig.ts';

export function normalizeSliderImages(raw: unknown): WebsiteSliderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 20)
    .map((entry, idx) => {
      const item = (entry || {}) as Partial<WebsiteSliderItem>;
      const imageUrl = sanitizePersistedMediaUrl(item.imageUrl, 1000);
      if (!imageUrl) return null;
      const rawOrder = Number(item.displayOrder);
      const displayOrder = Number.isFinite(rawOrder)
        ? Math.max(0, Math.min(10000, Math.round(rawOrder)))
        : idx + 1;
      return {
        id: String(item.id || '').trim().slice(0, 64) || `slide_${idx + 1}`,
        title: String(item.title || '').trim().slice(0, 120),
        subtitle: String(item.subtitle || '').trim().slice(0, 200),
        imageUrl,
        linkUrl: String(item.linkUrl || '').trim().slice(0, 300),
        enabled: item.enabled !== false,
        displayOrder,
      } satisfies WebsiteSliderItem;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function normalizeGalleryImages(raw: unknown): WebsiteGalleryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 60)
    .map((entry, idx) => {
      const item = (entry || {}) as Partial<WebsiteGalleryItem>;
      const imageUrl = sanitizePersistedMediaUrl(item.imageUrl, 1000);
      if (!imageUrl) return null;
      const rawOrder = Number(item.displayOrder);
      const displayOrder = Number.isFinite(rawOrder)
        ? Math.max(0, Math.min(10000, Math.round(rawOrder)))
        : idx + 1;
      return {
        id: String(item.id || '').trim().slice(0, 64) || `gal_${idx + 1}`,
        title: String(item.title || '').trim().slice(0, 120) || 'Studio Design',
        category: String(item.category || '').trim().slice(0, 80) || 'Portfolio',
        imageUrl,
        enabled: item.enabled !== false,
        displayOrder,
      } satisfies WebsiteGalleryItem;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function normalizeSectionPhotos(raw: unknown): WebsiteSectionPhotos {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<WebsiteSectionPhotos>;
  return {
    aboutImageUrl: sanitizePersistedMediaUrl(obj.aboutImageUrl, 1000),
    whatsappBannerUrl: sanitizePersistedMediaUrl(obj.whatsappBannerUrl, 1000),
    categoryFallbackUrl: sanitizePersistedMediaUrl(obj.categoryFallbackUrl, 1000),
  };
}

export interface SiteSettingsPayloadOptions {
  useDefaultLogoIfMissing?: boolean;
  useDefaultQrIfMissing?: boolean;
  forceSeededFlags?: boolean;
}

/**
 * Produces the exact Firestore document fields for /settings/site (excluding updatedAt
 * serverTimestamp), strictly enforcing every key, length, range, and nested constraint
 * required by firestore.rules `isValidSiteSettings`.
 */
export function buildSiteSettingsFirestorePayload(
  settings: Partial<SiteSettings>,
  options: SiteSettingsPayloadOptions = {}
): Omit<SiteSettings, 'updatedAt'> & {
  categories: ServiceCategoryConfig[];
  sliderImages: WebsiteSliderItem[];
  galleryImages: WebsiteGalleryItem[];
  sectionPhotos: WebsiteSectionPhotos;
  mediaBackups: Record<string, string>;
  videoEditingSeeded: boolean;
  defaultPricesSeeded: boolean;
} {
  const brandName =
    String(settings.brandName || '').trim().slice(0, 80) || DEFAULT_SITE_SETTINGS.brandName;

  const logoUrl =
    options.useDefaultLogoIfMissing && typeof settings.logoUrl !== 'string'
      ? DEFAULT_SITE_SETTINGS.logoUrl
      : sanitizePersistedMediaUrl(settings.logoUrl, 1000);

  const paymentQrUrl =
    options.useDefaultQrIfMissing && typeof settings.paymentQrUrl !== 'string'
      ? DEFAULT_SITE_SETTINGS.paymentQrUrl
      : sanitizePersistedMediaUrl(settings.paymentQrUrl, 1000);

  const rawWa = String(settings.whatsappNumber || '').trim().slice(0, 20);
  const whatsappNumber =
    rawWa.length >= 8 ? rawWa : DEFAULT_SITE_SETTINGS.whatsappNumber;

  const websiteDescription =
    String(settings.websiteDescription || '').trim().slice(0, 600) ||
    DEFAULT_SITE_SETTINGS.websiteDescription;

  const bannerTitle =
    String(settings.bannerTitle || '').trim().slice(0, 120) ||
    DEFAULT_SITE_SETTINGS.bannerTitle;

  const bannerSubtitle =
    String(settings.bannerSubtitle || '').trim().slice(0, 200) ||
    DEFAULT_SITE_SETTINGS.bannerSubtitle;

  const rawDiscountPct = Number(settings.discountPercent);
  const discountPercent = Number.isFinite(rawDiscountPct)
    ? Math.max(0, Math.min(100, Math.round(rawDiscountPct)))
    : 0;

  const rawDiscountFlat = Number(settings.discountFlat);
  const discountFlat = Number.isFinite(rawDiscountFlat)
    ? Math.max(0, Math.round(rawDiscountFlat))
    : 0;

  return {
    brandName,
    logoUrl,
    ownerName: OFFICIAL_OWNER_NAME,
    ownerEmail: OFFICIAL_OWNER_EMAIL,
    ownerProfilePhotoUrl: sanitizePersistedMediaUrl(settings.ownerProfilePhotoUrl, 1000),
    mediaBackups: normalizeMediaBackupsMap(settings.mediaBackups),
    whatsappNumber,
    whatsappCommunityEnabled: resolveWhatsAppCommunityEnabled(settings.whatsappCommunityEnabled),
    whatsappCommunityUrl: resolveWhatsAppCommunityUrl(settings.whatsappCommunityUrl),
    whatsappCommunityMarqueeText: resolveWhatsAppCommunityMarqueeText(
      settings.whatsappCommunityMarqueeText
    ),
    instagramUrl: String(settings.instagramUrl || '').trim().slice(0, 300),
    contactEmail: String(settings.contactEmail || '').trim().slice(0, 120),
    contactPhone: String(settings.contactPhone || '').trim().slice(0, 100),
    contactAddress: String(settings.contactAddress || '').trim().slice(0, 250),
    websiteDescription,
    paymentQrUrl,
    upiId: String(settings.upiId || '').trim().slice(0, 100),
    razorpayEnabled:
      typeof settings.razorpayEnabled === 'boolean'
        ? settings.razorpayEnabled
        : Boolean(DEFAULT_SITE_SETTINGS.razorpayEnabled ?? true),
    razorpayKeyId: String(settings.razorpayKeyId || '').trim().slice(0, 100),
    razorpayMerchantName:
      String(settings.razorpayMerchantName || brandName || 'gurudev_designs')
        .trim()
        .slice(0, 100) || 'gurudev_designs',
    codEnabled:
      typeof settings.codEnabled === 'boolean'
        ? settings.codEnabled
        : Boolean(DEFAULT_SITE_SETTINGS.codEnabled ?? true),
    discountPercent,
    discountFlat,
    discountLabel: String(settings.discountLabel || '').trim().slice(0, 80),
    discountStartDate: normalizeDateString(settings.discountStartDate),
    discountEndDate: normalizeDateString(settings.discountEndDate),
    bannerTitle,
    bannerSubtitle,
    bannerImageUrl: sanitizePersistedMediaUrl(settings.bannerImageUrl, 1000),
    homeBannerEnabled: settings.homeBannerEnabled !== false,
    homeBannerFit: ['cover', 'contain'].includes(settings.homeBannerFit || '') ? settings.homeBannerFit : 'cover',
    homeBannerPosition: ['center', 'top', 'bottom'].includes(settings.homeBannerPosition || '') ? settings.homeBannerPosition : 'center',
    homeBannerHeading: String(settings.homeBannerHeading || '').trim().slice(0, 200),
    homeBannerSubheading: String(settings.homeBannerSubheading || '').trim().slice(0, 400),
    homeBannerLinkUrl: String(settings.homeBannerLinkUrl || '').trim().slice(0, 500),
    sliderImages: normalizeSliderImages(settings.sliderImages),
    galleryImages: normalizeGalleryImages(settings.galleryImages),
    sectionPhotos: normalizeSectionPhotos(settings.sectionPhotos),
    categories: normalizeCategoryConfigList(
      settings.categories || DEFAULT_SITE_SETTINGS.categories,
      { allowLegacyVideoUpgrade: false }
    ),
    logoEditorSettings: normalizeLogoEditorSettings(settings.logoEditorSettings),
    videoEditingSeeded: options.forceSeededFlags
      ? true
      : Boolean(settings.videoEditingSeeded),
    defaultPricesSeeded: options.forceSeededFlags
      ? true
      : typeof settings.defaultPricesSeeded === 'boolean'
        ? settings.defaultPricesSeeded
        : true,
    menuVisibility: normalizeMenuVisibility(settings.menuVisibility, DEFAULT_MENU_VISIBILITY),
  };
}
