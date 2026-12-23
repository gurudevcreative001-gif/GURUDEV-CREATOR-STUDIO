import type {
  PhotoLockEntry,
  PhotoLockMap,
  SiteSettings,
  WebsiteGalleryItem,
  WebsiteSliderItem,
} from '../types/design.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';

export const MAX_LOCKED_PHOTOS = 150;
const MAX_LOCK_KEY_LENGTH = 128;

export function hashPhotoUrl(url: string): string {
  const input = String(url || '').trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizeKeyPart(raw: string, maxLen = 64): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_:\-]/g, '_')
    .slice(0, maxLen);
}

export function slotLockKey(slotKey: string): string {
  return sanitizeKeyPart(slotKey, MAX_LOCK_KEY_LENGTH);
}

export function sliderLockKey(slideId: string): string {
  return sanitizeKeyPart(`slider:${slideId}`, MAX_LOCK_KEY_LENGTH);
}

export function galleryLockKey(galleryId: string): string {
  return sanitizeKeyPart(`gallery:${galleryId}`, MAX_LOCK_KEY_LENGTH);
}

export function servicePhotoLockKey(serviceId: string, photoUrl: string): string {
  const cleanServiceId = sanitizeKeyPart(serviceId, 80);
  const urlHash = hashPhotoUrl(photoUrl);
  return `svcPhoto:${cleanServiceId}:${urlHash}`.slice(0, MAX_LOCK_KEY_LENGTH);
}

export function serviceLogoLockKey(targetId: string): string {
  return sanitizeKeyPart(`serviceLogo:${targetId}`, MAX_LOCK_KEY_LENGTH);
}

export function offerBannerLockKey(offerId: string): string {
  return sanitizeKeyPart(`offerBanner:${offerId}`, MAX_LOCK_KEY_LENGTH);
}

export function logoEditorDefaultLockKey(): string {
  return 'logoEditorDefault';
}

export function normalizeLockedPhotosMap(raw: unknown): PhotoLockMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: PhotoLockMap = {};
  let kept = 0;
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    if (kept >= MAX_LOCKED_PHOTOS) break;
    const key = sanitizeKeyPart(rawKey, MAX_LOCK_KEY_LENGTH);
    if (!key) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    const entry = rawVal as Partial<PhotoLockEntry> & { isLocked?: unknown };
    if (entry.locked !== true || entry.isLocked === false) continue;
    const url = sanitizePersistedMediaUrl(entry.url, 1000);
    if (!url) continue;
    const lockedAt =
      typeof entry.lockedAt === 'string' && entry.lockedAt.trim()
        ? entry.lockedAt.trim().slice(0, 40)
        : new Date().toISOString();
    if (!result[key]) kept += 1;
    result[key] = {
      locked: true,
      url,
      lockedAt,
    };
  }
  return result;
}

export function getLockedPhotoEntry(
  lockedPhotos: PhotoLockMap | undefined,
  key: string
): PhotoLockEntry | null {
  if (!lockedPhotos || !key) return null;
  const normalizedKey = sanitizeKeyPart(key, MAX_LOCK_KEY_LENGTH);
  const entry = (lockedPhotos[normalizedKey] ?? lockedPhotos[key]) as
    | (Partial<PhotoLockEntry> & { isLocked?: unknown })
    | undefined;
  if (!entry || entry.locked !== true || entry.isLocked === false || !entry.url) return null;
  return {
    locked: true,
    url: entry.url,
    lockedAt: typeof entry.lockedAt === 'string' ? entry.lockedAt : '',
  };
}

export function isPhotoLocked(
  lockedPhotos: PhotoLockMap | undefined,
  key: string
): boolean {
  return getLockedPhotoEntry(lockedPhotos, key) !== null;
}

export function isUrlLockedAnywhere(
  lockedPhotos: PhotoLockMap | undefined,
  url: string
): boolean {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl || !lockedPhotos) return false;
  return Object.values(lockedPhotos).some(
    (entry) => entry && entry.locked === true && String(entry.url || '').trim() === cleanUrl
  );
}

export function countLockedPhotos(lockedPhotos: PhotoLockMap | undefined): number {
  if (!lockedPhotos) return 0;
  return Object.values(lockedPhotos).filter((entry) => entry && entry.locked === true && Boolean(entry.url)).length;
}

export function togglePhotoLockInMap(
  currentMap: PhotoLockMap | undefined,
  key: string,
  url: string,
  lock: boolean,
  nowIso: string = new Date().toISOString()
): PhotoLockMap {
  const next: PhotoLockMap = { ...normalizeLockedPhotosMap(currentMap) };
  const cleanKey = sanitizeKeyPart(key, MAX_LOCK_KEY_LENGTH);
  if (!cleanKey) return next;

  if (lock) {
    const cleanUrl = sanitizePersistedMediaUrl(url, 1000);
    if (!cleanUrl) {
      throw new Error('Cannot lock an empty photo slot. Please upload a photo first.');
    }
    if (!next[cleanKey] && Object.keys(next).length >= MAX_LOCKED_PHOTOS) {
      throw new Error(`Maximum ${MAX_LOCKED_PHOTOS} locked photos reached. Unlock an unused photo first.`);
    }
    next[cleanKey] = {
      locked: true,
      url: cleanUrl,
      lockedAt: nowIso.slice(0, 40),
    };
  } else {
    delete next[cleanKey];
  }
  return next;
}

/**
 * Enforces every active lock stored in Firestore against an incoming SiteSettings payload.
 * Guarantees that locked logos, banners, owner photos, QR codes, category logos, slider photos,
 * and gallery photos cannot be overwritten, cleared, hidden, or deleted by stale drafts,
 * auto-refresh, backup restore, or another Admin update until explicitly unlocked.
 */
export function enforceLockedPhotosOnSettings(
  existingSettings: Partial<SiteSettings> | null | undefined,
  nextSettings: SiteSettings,
  activeLocksInput?: PhotoLockMap
): SiteSettings {
  const locks = normalizeLockedPhotosMap(activeLocksInput ?? existingSettings?.lockedPhotos);
  if (Object.keys(locks).length === 0) {
    return nextSettings;
  }

  let result: SiteSettings = { ...nextSettings };

  const lockedBrandLogo = getLockedPhotoEntry(locks, 'brandLogo');
  if (lockedBrandLogo) {
    result.logoUrl = lockedBrandLogo.url;
  }

  const lockedSplashLogo = getLockedPhotoEntry(locks, 'splashLogo');
  if (lockedSplashLogo) {
    result.splashLogoUrl = lockedSplashLogo.url;
  }

  const lockedOwnerPhoto = getLockedPhotoEntry(locks, 'ownerProfilePhoto');
  if (lockedOwnerPhoto) {
    result.ownerProfilePhotoUrl = lockedOwnerPhoto.url;
  }

  const lockedHomeBanner = getLockedPhotoEntry(locks, 'homeBanner');
  if (lockedHomeBanner) {
    result.bannerImageUrl = lockedHomeBanner.url;
    if (existingSettings?.homeBannerEnabled === true || result.homeBannerEnabled === false) {
      result.homeBannerEnabled = existingSettings?.homeBannerEnabled ?? true;
    }
  }

  const lockedPaymentQr = getLockedPhotoEntry(locks, 'paymentQr');
  if (lockedPaymentQr) {
    result.paymentQrUrl = lockedPaymentQr.url;
  }

  const lockedAbout = getLockedPhotoEntry(locks, 'aboutPhoto');
  const lockedWaBanner = getLockedPhotoEntry(locks, 'whatsappBanner');
  const lockedCatFallback = getLockedPhotoEntry(locks, 'categoryFallback');
  if (lockedAbout || lockedWaBanner || lockedCatFallback) {
    result.sectionPhotos = {
      ...(result.sectionPhotos || {}),
      ...(lockedAbout ? { aboutImageUrl: lockedAbout.url } : {}),
      ...(lockedWaBanner ? { whatsappBannerUrl: lockedWaBanner.url } : {}),
      ...(lockedCatFallback ? { categoryFallbackUrl: lockedCatFallback.url } : {}),
    };
  }

  const lockedLogoEditor = getLockedPhotoEntry(locks, logoEditorDefaultLockKey());
  if (lockedLogoEditor && result.logoEditorSettings) {
    result.logoEditorSettings = {
      ...result.logoEditorSettings,
      defaultLogoUrl: lockedLogoEditor.url,
    };
  }

  if (Array.isArray(result.categories)) {
    result.categories = result.categories.map((cat) => {
      const lockedCat = getLockedPhotoEntry(locks, `categoryLogo:${cat.id}`);
      if (!lockedCat) return cat;
      return {
        ...cat,
        logoUrl: lockedCat.url,
      };
    });
  }

  // Enforce locked slider photos (prevent URL change, deletion, or hiding)
  const existingSlides = Array.isArray(existingSettings?.sliderImages)
    ? existingSettings!.sliderImages
    : [];
  const incomingSlides: WebsiteSliderItem[] = Array.isArray(result.sliderImages)
    ? [...result.sliderImages]
    : [];
  const preservedSlides: WebsiteSliderItem[] = incomingSlides.map((slide) => {
    const locked = getLockedPhotoEntry(locks, sliderLockKey(slide.id));
    if (!locked) return slide;
    return {
      ...slide,
      imageUrl: locked.url,
      enabled: true,
    };
  });
  for (const existingSlide of existingSlides) {
    const locked = getLockedPhotoEntry(locks, sliderLockKey(existingSlide.id));
    if (!locked) continue;
    if (!preservedSlides.some((s) => s.id === existingSlide.id)) {
      preservedSlides.push({
        ...existingSlide,
        imageUrl: locked.url,
        enabled: true,
      });
    }
  }
  result.sliderImages = preservedSlides.sort(
    (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
  );

  // Enforce locked website gallery photos (prevent URL change, deletion, or hiding)
  const existingGallery = Array.isArray(existingSettings?.galleryImages)
    ? existingSettings!.galleryImages
    : [];
  const incomingGallery: WebsiteGalleryItem[] = Array.isArray(result.galleryImages)
    ? [...result.galleryImages]
    : [];
  const preservedGallery: WebsiteGalleryItem[] = incomingGallery.map((gal) => {
    const locked = getLockedPhotoEntry(locks, galleryLockKey(gal.id));
    if (!locked) return gal;
    return {
      ...gal,
      imageUrl: locked.url,
      enabled: true,
    };
  });
  for (const existingItem of existingGallery) {
    const locked = getLockedPhotoEntry(locks, galleryLockKey(existingItem.id));
    if (!locked) continue;
    if (!preservedGallery.some((g) => g.id === existingItem.id)) {
      preservedGallery.push({
        ...existingItem,
        imageUrl: locked.url,
        enabled: true,
      });
    }
  }
  result.galleryImages = preservedGallery.sort(
    (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
  );

  result = {
    ...result,
    lockedPhotos: locks,
  };

  return result;
}

/**
 * Finds any locked photo URLs belonging to a specific service that would be lost/removed
 * by a proposed photos array update. Returns the preserved photos list.
 */
export function enforceLockedServicePhotos(
  serviceId: string,
  existingPhotos: string[],
  nextPhotos: string[],
  lockedPhotos: PhotoLockMap | undefined
): string[] {
  if (!lockedPhotos || !serviceId) return nextPhotos;
  const lockedUrls: string[] = [];
  for (const url of existingPhotos) {
    const clean = String(url || '').trim();
    if (!clean) continue;
    const entry = getLockedPhotoEntry(lockedPhotos, servicePhotoLockKey(serviceId, clean));
    if (entry && !lockedUrls.includes(entry.url)) {
      lockedUrls.push(entry.url);
    }
  }
  if (lockedUrls.length === 0) return nextPhotos;

  const result = [...nextPhotos];
  for (const lockedUrl of lockedUrls) {
    if (!result.some((u) => String(u || '').trim() === lockedUrl)) {
      result.push(lockedUrl);
    }
  }
  return result;
}

export function getLockedServicePhotoUrls(
  serviceId: string,
  photos: string[],
  lockedPhotos: PhotoLockMap | undefined
): string[] {
  if (!lockedPhotos || !serviceId) return [];
  const locked: string[] = [];
  for (const url of photos) {
    const clean = String(url || '').trim();
    if (!clean) continue;
    if (isPhotoLocked(lockedPhotos, servicePhotoLockKey(serviceId, clean))) {
      locked.push(clean);
    }
  }
  return locked;
}

/**
 * Finds the index of the first locked active slide (or -1 if none are locked).
 * Used on the customer homepage to pause automatic slide rotation when a photo is locked.
 */
export function findFirstLockedActiveSlideIndex(
  activeSlides: WebsiteSliderItem[],
  lockedPhotos: PhotoLockMap | undefined
): number {
  if (!lockedPhotos || !Array.isArray(activeSlides) || activeSlides.length === 0) {
    return -1;
  }
  return activeSlides.findIndex((slide) => isPhotoLocked(lockedPhotos, sliderLockKey(slide.id)));
}

export function formatPhotoLockedWarning(label?: string): string {
  const target = label ? `"${label}"` : 'This photo';
  return `${target} is locked (🔒). Unlock it first before replacing, editing, or deleting.`;
}
