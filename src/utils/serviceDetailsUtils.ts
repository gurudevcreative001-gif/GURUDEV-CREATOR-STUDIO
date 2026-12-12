import type { ServiceItem } from '../types/design.ts';

export const MAX_SERVICE_PHOTOS = 10;
export const MAX_SERVICE_PHOTO_URL_LENGTH = 1000;
export const MAX_SERVICE_FEATURES = 15;
export const MAX_SERVICE_FEATURE_LENGTH = 200;

/**
 * Cleans and deduplicates an array of service photo URLs while enforcing
 * Firestore & blueprint limits (max 10 photos, each <= 1000 chars).
 */
export function sanitizeServicePhotosList(rawPhotos: unknown): string[] {
  if (!Array.isArray(rawPhotos)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const entry of rawPhotos) {
    const trimmed = String(entry || '').trim();
    if (!trimmed || trimmed.length > MAX_SERVICE_PHOTO_URL_LENGTH) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= MAX_SERVICE_PHOTOS) break;
  }

  return cleaned;
}

/**
 * Returns the full ordered gallery photos array for a service.
 * When `photos` is populated, preserves Admin's exact display order and appends/prepends
 * `imageUrl` only if `imageUrl` is not already present in `photos`.
 */
export function getServiceGalleryPhotos(
  service: Pick<ServiceItem, 'imageUrl' | 'photos'> | null | undefined
): string[] {
  if (!service) return [];
  const list = sanitizeServicePhotosList(service.photos);
  const cover = String(service.imageUrl || '').trim();

  if (cover && cover.length <= MAX_SERVICE_PHOTO_URL_LENGTH && !list.includes(cover)) {
    return [cover, ...list].slice(0, MAX_SERVICE_PHOTOS);
  }

  return list;
}

/**
 * Returns the primary cover photo URL for service cards.
 */
export function getServiceCoverPhotoUrl(
  service: Pick<ServiceItem, 'imageUrl' | 'photos'> | null | undefined
): string {
  const photos = getServiceGalleryPhotos(service);
  return photos[0] || '';
}

/**
 * Syncs `photos` and `imageUrl` after gallery mutations so the #1 gallery photo
 * always acts as the primary card cover photo (`imageUrl`).
 */
export function syncServicePhotosAndCover(
  photos: string[],
  fallbackCoverUrl = ''
): { photos: string[]; imageUrl: string } {
  const cleaned = sanitizeServicePhotosList(photos);
  const safeFallback = String(fallbackCoverUrl || '').trim().slice(0, MAX_SERVICE_PHOTO_URL_LENGTH);
  return {
    photos: cleaned,
    imageUrl: cleaned[0] || safeFallback,
  };
}

/**
 * Moves a photo left (-1) or right (+1) in the gallery display order.
 */
export function moveGalleryPhoto(
  photos: string[],
  index: number,
  direction: -1 | 1
): string[] {
  const cleaned = sanitizeServicePhotosList(photos);
  const targetIndex = index + direction;
  if (
    index < 0 ||
    index >= cleaned.length ||
    targetIndex < 0 ||
    targetIndex >= cleaned.length
  ) {
    return cleaned;
  }
  const next = [...cleaned];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

/**
 * Promotes the photo at `index` to position #1 (primary cover photo).
 */
export function setPrimaryGalleryPhoto(photos: string[], index: number): string[] {
  const cleaned = sanitizeServicePhotosList(photos);
  if (index <= 0 || index >= cleaned.length) return cleaned;
  const next = [...cleaned];
  const [selected] = next.splice(index, 1);
  next.unshift(selected);
  return next;
}

/**
 * Replaces a photo URL at a given gallery index cleanly.
 */
export function replaceGalleryPhoto(
  photos: string[],
  index: number,
  newUrl: string
): string[] {
  const cleaned = sanitizeServicePhotosList(photos);
  const safeNewUrl = String(newUrl || '').trim();
  if (!safeNewUrl || safeNewUrl.length > MAX_SERVICE_PHOTO_URL_LENGTH) return cleaned;
  if (index < 0 || index >= cleaned.length) {
    return sanitizeServicePhotosList([...cleaned, safeNewUrl]);
  }
  const next = [...cleaned];
  next[index] = safeNewUrl;
  return sanitizeServicePhotosList(next);
}

/**
 * Removes a photo at a given gallery index.
 */
export function removeGalleryPhoto(photos: string[], index: number): string[] {
  const cleaned = sanitizeServicePhotosList(photos);
  if (index < 0 || index >= cleaned.length) return cleaned;
  return cleaned.filter((_, idx) => idx !== index);
}

/**
 * Normalizes service features & benefits (up to 15 items, each <= 200 chars).
 */
export function sanitizeServiceFeatures(rawFeatures: unknown): string[] {
  if (!Array.isArray(rawFeatures)) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of rawFeatures) {
    const trimmed = String(item || '').trim().slice(0, MAX_SERVICE_FEATURE_LENGTH);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= MAX_SERVICE_FEATURES) break;
  }

  return result;
}

/**
 * Parses newline- or comma-separated feature lines entered by Admin.
 */
export function parseServiceFeaturesInput(input: string): string[] {
  const rawLines = String(input || '')
    .split(/\r?\n|,/)
    .map((line) => line.trim())
    .filter(Boolean);
  return sanitizeServiceFeatures(rawLines);
}

/**
 * Wraps gallery navigation index cleanly for swipe and arrow buttons.
 */
export function stepGalleryIndex(
  currentIndex: number,
  total: number,
  delta: -1 | 1
): number {
  if (total <= 1) return 0;
  const safeCurrent = ((currentIndex % total) + total) % total;
  return (safeCurrent + delta + total) % total;
}
