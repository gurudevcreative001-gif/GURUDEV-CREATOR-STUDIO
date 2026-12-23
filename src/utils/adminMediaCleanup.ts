import type {
  DynamicMenuItem,
  ServiceItem,
  ServiceLogoRecord,
  SiteSettings,
} from '../types/design.ts';
import { isImageUrlReferencedInSettings } from './galleryUtils.ts';
import { isUrlLockedAnywhere } from './photoLockUtils.ts';
import { getServiceGalleryPhotos } from './serviceDetailsUtils.ts';

/**
 * Checks whether a stored media URL is still referenced by ANY remaining slot
 * in SiteSettings (including owner photo & logo editor default logo), ANY locked photo entry,
 * ANY remaining service, ANY active ServiceLogoRecord, or ANY DynamicMenuItem.
 */
export function isMediaUrlStillReferenced(
  url: string,
  settings: SiteSettings,
  services: ServiceItem[],
  serviceLogos?: Record<string, ServiceLogoRecord>,
  dynamicMenuItems?: DynamicMenuItem[]
): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;

  if (isUrlLockedAnywhere(settings.lockedPhotos, trimmed)) {
    return true;
  }
  if (isImageUrlReferencedInSettings(settings, trimmed)) {
    return true;
  }
  if ((settings.ownerProfilePhotoUrl || '').trim() === trimmed) {
    return true;
  }
  if ((settings.logoEditorSettings?.defaultLogoUrl || '').trim() === trimmed) {
    return true;
  }

  for (const svc of services) {
    if ((svc.imageUrl || '').trim() === trimmed) return true;
    const photos = getServiceGalleryPhotos(svc);
    if (photos.some((p) => p.trim() === trimmed)) return true;
  }

  if (serviceLogos) {
    for (const logo of Object.values(serviceLogos)) {
      if ((logo?.logoUrl || '').trim() === trimmed) return true;
    }
  }

  if (dynamicMenuItems) {
    for (const item of dynamicMenuItems) {
      if ((item?.customIconUrl || '').trim() === trimmed) return true;
    }
  }

  return false;
}

/**
 * Determines whether a Storage / R2 / server-hosted media URL is safe to purge
 * after the Firestore record referencing it has been updated/deleted.
 * Never attempts to delete bundled static `/assets/` or `/icons/` files.
 */
export function shouldDeleteStorageMediaUrl(
  url: string,
  nextSettings: SiteSettings,
  remainingServices: ServiceItem[],
  serviceLogos?: Record<string, ServiceLogoRecord>,
  dynamicMenuItems?: DynamicMenuItem[]
): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;

  // Never delete bundled static assets or non-uploaded relative paths
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/icons/') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return false;
  }

  const isUploadedRemoteOrMedia =
    trimmed.startsWith('/media/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://');
  if (!isUploadedRemoteOrMedia) {
    return false;
  }

  return !isMediaUrlStillReferenced(
    trimmed,
    nextSettings,
    remainingServices,
    serviceLogos,
    dynamicMenuItems
  );
}

/**
 * Removes stale backup references pointing to a permanently deleted media URL
 * so "Restore Previous" never points to a deleted 404 object.
 */
export function clearDeletedUrlFromBackups(
  mediaBackups: Record<string, string> | undefined,
  deletedUrl: string
): Record<string, string> {
  const cleanDeleted = String(deletedUrl || '').trim();
  if (!mediaBackups || !cleanDeleted) {
    return { ...(mediaBackups || {}) };
  }
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(mediaBackups)) {
    if (String(value || '').trim() !== cleanDeleted) {
      next[key] = value;
    }
  }
  return next;
}
