import type { SiteSettings } from '../types/design.ts';
import { resolveAssetUrl } from './assetUrl.ts';

export function sanitizePersistedMediaUrl(raw: unknown, maxLength = 1000): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:')) {
    const valid = resolveAssetUrl(trimmed);
    if (!valid || valid.length > maxLength) {
      return '';
    }
    return valid;
  }
  return trimmed.slice(0, maxLength);
}

export type MediaSlotKey =
  | 'brandLogo'
  | 'ownerProfilePhoto'
  | 'homeBanner'
  | 'paymentQr'
  | 'aboutPhoto'
  | 'whatsappBanner'
  | 'categoryFallback'
  | `categoryLogo:${string}`
  | `servicePhoto:${string}`;

export interface StagedMediaDraft {
  slotKey: string;
  stagedUrl: string;
  previousUrl: string;
}

/**
 * Reads the persisted image URL for a given slot from live SiteSettings.
 */
export function getPersistedSlotUrl(settings: SiteSettings, slotKey: string): string {
  if (slotKey === 'brandLogo') return settings.logoUrl || '';
  if (slotKey === 'ownerProfilePhoto') return settings.ownerProfilePhotoUrl || '';
  if (slotKey === 'homeBanner') return settings.bannerImageUrl || '';
  if (slotKey === 'paymentQr') return settings.paymentQrUrl || '';
  if (slotKey === 'aboutPhoto') return settings.sectionPhotos?.aboutImageUrl || '';
  if (slotKey === 'whatsappBanner') return settings.sectionPhotos?.whatsappBannerUrl || '';
  if (slotKey === 'categoryFallback') return settings.sectionPhotos?.categoryFallbackUrl || '';
  if (slotKey.startsWith('categoryLogo:')) {
    const catId = slotKey.slice('categoryLogo:'.length);
    return (settings.categories || []).find((c) => c.id === catId)?.logoUrl || '';
  }
  return '';
}

/**
 * Applies a committed URL to SiteSettings while saving the previous URL into mediaBackups[slotKey]
 * so the Admin can always restore the previous image later.
 */
export function applySlotUrlWithBackup(
  settings: SiteSettings,
  slotKey: string,
  nextUrl: string
): { nextSettings: SiteSettings; replacedUrl: string } {
  const cleanNext = sanitizePersistedMediaUrl(nextUrl, 1000);
  const prevUrl = getPersistedSlotUrl(settings, slotKey).trim();

  const nextBackups: Record<string, string> = {
    ...(settings.mediaBackups || {}),
  };
  if (prevUrl && prevUrl !== cleanNext) {
    nextBackups[slotKey] = prevUrl;
  }

  let nextSettings: SiteSettings = {
    ...settings,
    mediaBackups: nextBackups,
  };

  if (slotKey === 'brandLogo') {
    nextSettings = { ...nextSettings, logoUrl: cleanNext };
  } else if (slotKey === 'ownerProfilePhoto') {
    nextSettings = { ...nextSettings, ownerProfilePhotoUrl: cleanNext };
  } else if (slotKey === 'homeBanner') {
    nextSettings = { ...nextSettings, bannerImageUrl: cleanNext };
  } else if (slotKey === 'paymentQr') {
    nextSettings = { ...nextSettings, paymentQrUrl: cleanNext };
  } else if (slotKey === 'aboutPhoto') {
    nextSettings = {
      ...nextSettings,
      sectionPhotos: { ...(nextSettings.sectionPhotos || {}), aboutImageUrl: cleanNext },
    };
  } else if (slotKey === 'whatsappBanner') {
    nextSettings = {
      ...nextSettings,
      sectionPhotos: { ...(nextSettings.sectionPhotos || {}), whatsappBannerUrl: cleanNext },
    };
  } else if (slotKey === 'categoryFallback') {
    nextSettings = {
      ...nextSettings,
      sectionPhotos: { ...(nextSettings.sectionPhotos || {}), categoryFallbackUrl: cleanNext },
    };
  } else if (slotKey.startsWith('categoryLogo:')) {
    const catId = slotKey.slice('categoryLogo:'.length);
    nextSettings = {
      ...nextSettings,
      categories: (nextSettings.categories || []).map((c) =>
        c.id === catId ? { ...c, logoUrl: cleanNext, iconKey: 'custom' } : c
      ),
    };
  }

  return { nextSettings, replacedUrl: prevUrl };
}

/**
 * Restores a media slot from settings.mediaBackups[slotKey], swapping current URL into backup.
 */
export function restoreSlotFromBackup(
  settings: SiteSettings,
  slotKey: string
): SiteSettings | null {
  const backupUrl = String(settings.mediaBackups?.[slotKey] || '').trim();
  if (!backupUrl) return null;
  const { nextSettings } = applySlotUrlWithBackup(settings, slotKey, backupUrl);
  return nextSettings;
}

export function normalizeMediaBackupsMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 30);
  const result: Record<string, string> = {};
  for (const [k, v] of entries) {
    const key = String(k || '').trim().slice(0, 80);
    const val = sanitizePersistedMediaUrl(v, 1000);
    if (key && val) {
      result[key] = val;
    }
  }
  return result;
}
