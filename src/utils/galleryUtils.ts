import type { SiteSettings, WebsiteGalleryItem } from '../types/design';

export const GALLERY_DELETE_CONFIRM_MESSAGE =
  'Are you sure you want to permanently delete this gallery image?';

/**
 * Normalizes gallery items, sorting by displayOrder and guaranteeing unique IDs
 * so deleting or reordering one card can never affect sibling cards.
 */
export function cleanGalleryItems(
  items: WebsiteGalleryItem[] | undefined
): WebsiteGalleryItem[] {
  if (!Array.isArray(items)) return [];

  const sorted = [...items].sort(
    (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
  );
  const seenIds = new Set<string>();

  return sorted.map((item, idx) => {
    const baseId = String(item.id || `gal-${idx + 1}`).trim().slice(0, 64) || `gal-${idx + 1}`;
    let uniqueId = baseId;
    if (seenIds.has(uniqueId)) {
      let suffix = 2;
      while (seenIds.has(`${baseId.slice(0, 56)}-${suffix}`)) {
        suffix += 1;
      }
      uniqueId = `${baseId.slice(0, 56)}-${suffix}`;
    }
    seenIds.add(uniqueId);

    return {
      id: uniqueId,
      title: String(item.title || '').trim().slice(0, 100),
      category: String(item.category || 'Portfolio').trim().slice(0, 80),
      imageUrl: String(item.imageUrl || '').trim().slice(0, 1000),
      enabled: item.enabled !== false,
      displayOrder: idx + 1,
    };
  });
}

/**
 * Removes ONLY the specified gallery image by exact ID (never deleting other cards)
 * and re-indexes displayOrder cleanly 1..N.
 */
export function removeGalleryImageById(
  items: WebsiteGalleryItem[] | undefined,
  targetId: string
): WebsiteGalleryItem[] {
  const cleaned = cleanGalleryItems(items);
  const normalizedTargetId = String(targetId || '').trim();
  if (!normalizedTargetId) return cleaned;

  const targetIndex = cleaned.findIndex((item) => item.id === normalizedTargetId);
  if (targetIndex === -1) return cleaned;

  const remaining = cleaned.filter((_, idx) => idx !== targetIndex);
  return remaining.map((item, idx) => ({
    ...item,
    displayOrder: idx + 1,
  }));
}

/**
 * Checks whether an image URL is still referenced by any slot in SiteSettings
 * (remaining gallery items, slider banners, brand logo, hero banner, QR, or categories)
 * before removing the underlying file from storage.
 */
export function isImageUrlReferencedInSettings(
  settings: SiteSettings,
  url: string
): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;

  if ((settings.logoUrl || '').trim() === trimmed) return true;
  if ((settings.bannerImageUrl || '').trim() === trimmed) return true;
  if ((settings.paymentQrUrl || '').trim() === trimmed) return true;
  if ((settings.sectionPhotos?.aboutImageUrl || '').trim() === trimmed) return true;
  if ((settings.sectionPhotos?.whatsappBannerUrl || '').trim() === trimmed) return true;
  if ((settings.sectionPhotos?.categoryFallbackUrl || '').trim() === trimmed) return true;

  if ((settings.galleryImages || []).some((g) => (g.imageUrl || '').trim() === trimmed)) {
    return true;
  }
  if ((settings.sliderImages || []).some((s) => (s.imageUrl || '').trim() === trimmed)) {
    return true;
  }
  if (
    (settings.categories || []).some(
      (c) => (c.logoUrl || '').trim() === trimmed || (c.imageUrl || '').trim() === trimmed
    )
  ) {
    return true;
  }

  return false;
}
