import type { PhotoLockMap, SiteSettings } from '../types/design.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';
import { getLockedPhotoEntry } from './photoLockUtils.ts';

export const SPLASH_LOGO_LOCK_KEY = 'splashLogo';
export const SPLASH_LOGO_CACHE_KEY = 'gd_splash_logo_url';
export const DEFAULT_SPLASH_LOGO_URL =
  '/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png';

export function readCachedSplashLogoUrl(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return sanitizePersistedMediaUrl(window.localStorage.getItem(SPLASH_LOGO_CACHE_KEY) || '', 1000);
  } catch {
    return '';
  }
}

export function writeCachedSplashLogoUrl(url: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = sanitizePersistedMediaUrl(url, 1000);
    if (!clean) {
      window.localStorage.removeItem(SPLASH_LOGO_CACHE_KEY);
    } else {
      window.localStorage.setItem(SPLASH_LOGO_CACHE_KEY, clean);
    }
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function clearCachedSplashLogoUrl(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(SPLASH_LOGO_CACHE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function isSplashLogoLocked(lockedPhotos: PhotoLockMap | undefined): boolean {
  return getLockedPhotoEntry(lockedPhotos, SPLASH_LOGO_LOCK_KEY) !== null;
}

export function canModifySplashLogo(lockedPhotos: PhotoLockMap | undefined): boolean {
  return !isSplashLogoLocked(lockedPhotos);
}

/**
 * Resolves the logo URL to display on the app Splash Screen:
 * 1. Explicit custom `settings.splashLogoUrl` (when non-empty)
 * 2. Cached last-saved splash logo URL while Firestore has not yet delivered `splashLogoUrl`
 * 3. `settings.logoUrl` (excluding legacy `/icons/icon-192.png`)
 * 4. `DEFAULT_SPLASH_LOGO_URL`
 *
 * When `settings.splashLogoUrl === ''` (explicitly restored default after Firestore loads),
 * stale cached custom URLs are NOT resurrected.
 */
export function resolveSplashLogoUrl(
  settings: Partial<Pick<SiteSettings, 'splashScreenSettings' | 'splashLogoUrl' | 'logoUrl' | 'lockedPhotos'>>,
  cachedUrl?: string
): string {
  const lockedEntry = getLockedPhotoEntry(settings.lockedPhotos, SPLASH_LOGO_LOCK_KEY);
  if (lockedEntry?.url) {
    return lockedEntry.url;
  }

  // 1. Dedicated splashScreenSettings.logoUrl (when set)
  if (settings.splashScreenSettings && typeof settings.splashScreenSettings.logoUrl === 'string') {
    const cleanConfigLogo = sanitizePersistedMediaUrl(settings.splashScreenSettings.logoUrl, 1000);
    if (cleanConfigLogo) return cleanConfigLogo;
  }

  // 2. Custom splashLogoUrl
  if (typeof settings.splashLogoUrl === 'string') {
    const cleanCustom = sanitizePersistedMediaUrl(settings.splashLogoUrl, 1000);
    if (cleanCustom) return cleanCustom;
  } else {
    const cleanCache = sanitizePersistedMediaUrl(cachedUrl ?? readCachedSplashLogoUrl(), 1000);
    if (cleanCache) return cleanCache;
  }

  const brandLogo = sanitizePersistedMediaUrl(settings.logoUrl, 1000);
  if (brandLogo && brandLogo !== '/icons/icon-192.png') {
    return brandLogo;
  }

  return DEFAULT_SPLASH_LOGO_URL;
}
