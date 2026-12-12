import type {
  DemoGalleryItem,
  DemoGalleryMediaType,
  WebsiteGalleryItem,
} from '../types/design.ts';

export type DemoGalleryFilterType = 'all' | DemoGalleryMediaType;

export const DEMO_GALLERY_DELETE_CONFIRM_MESSAGE =
  'Are you sure you want to permanently delete this demo gallery item?';

export function inferMediaTypeFromUrl(url: string): DemoGalleryMediaType {
  const lower = String(url || '').trim().toLowerCase().split('?')[0];
  if (lower.endsWith('.mp4')) return 'video';
  return 'photo';
}

export function normalizeDemoGalleryItem(
  raw: Partial<DemoGalleryItem>,
  fallbackIndex = 0
): DemoGalleryItem | null {
  const mediaUrl = String(raw.mediaUrl || '').trim().slice(0, 1000);
  if (!mediaUrl) return null;

  const id =
    String(raw.id || `demo_${fallbackIndex + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || `demo_${fallbackIndex + 1}`;

  const mediaType: DemoGalleryMediaType =
    raw.mediaType === 'video' || raw.mediaType === 'photo'
      ? raw.mediaType
      : inferMediaTypeFromUrl(mediaUrl);

  return {
    id,
    mediaType,
    mediaUrl,
    thumbnailUrl: String(raw.thumbnailUrl || '').trim().slice(0, 1000),
    title: String(raw.title || (mediaType === 'video' ? 'Studio Video Demo' : 'Studio Design Demo'))
      .trim()
      .slice(0, 120),
    description: String(raw.description || '').trim().slice(0, 500),
    category: String(raw.category || 'Portfolio').trim().slice(0, 80),
    enabled: raw.enabled !== false,
    displayOrder: typeof raw.displayOrder === 'number' ? raw.displayOrder : fallbackIndex + 1,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

/**
 * Merges /demo_gallery Firestore documents with legacy settings.galleryImages
 * so previously uploaded Admin gallery photos continue showing seamlessly.
 */
export function mergeDemoGalleryWithLegacy(
  demoItems: DemoGalleryItem[],
  _legacyGalleryImages: WebsiteGalleryItem[] | undefined
): DemoGalleryItem[] {
  const merged: DemoGalleryItem[] = [];
  const sortedDemo = [...demoItems].sort(
    (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
  );
  for (const item of sortedDemo) {
    const clean = normalizeDemoGalleryItem(item);
    if (!clean) continue;
    merged.push(clean);
  }
  return merged;
}

export function filterDemoGalleryItems(
  items: DemoGalleryItem[],
  options: {
    mediaType?: DemoGalleryFilterType;
    category?: string;
    onlyEnabled?: boolean;
  }
): DemoGalleryItem[] {
  const { mediaType = 'all', category = 'All', onlyEnabled = true } = options;
  return items.filter((item) => {
    if (onlyEnabled && !item.enabled) return false;
    if (mediaType !== 'all' && item.mediaType !== mediaType) return false;
    if (category && category !== 'All' && item.category !== category) return false;
    return true;
  });
}

export function extractDemoGalleryCategories(items: DemoGalleryItem[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    const cat = String(item.category || '').trim();
    if (cat) set.add(cat);
  }
  return ['All', ...Array.from(set)];
}

export const DEFAULT_HOME_DEMO_SAMPLES: readonly DemoGalleryItem[] = [
  {
    id: 'sample-social-poster',
    mediaType: 'photo',
    mediaUrl: '/src/assets/images/portfolio_poster_collection_1795608985937.jpg',
    title: 'Social Media & Business Poster Showcase',
    description: 'High-impact promotional graphics tailored for Instagram, Facebook, and brand campaigns.',
    category: 'Instagram Services',
    enabled: true,
    displayOrder: 1,
  },
  {
    id: 'sample-festival-invitation',
    mediaType: 'photo',
    mediaUrl: '/src/assets/images/cat_invitation_festival_1795608985167.jpg',
    title: 'Gujarati Invitation & Festival Templates',
    description: 'Custom wedding Kankotri, festival wishes, and religious event flyers.',
    category: 'Other Designing Services',
    enabled: true,
    displayOrder: 2,
  },
  {
    id: 'sample-creator-graphics',
    mediaType: 'photo',
    mediaUrl: '/src/assets/images/cat_social_business_1795608982527.jpg',
    title: 'YouTube Thumbnails & Channel Branding',
    description: 'Eye-catching creator graphics, channel banners, and promotional posts.',
    category: 'YouTube Services',
    enabled: true,
    displayOrder: 3,
  },
  {
    id: 'sample-studio-craft',
    mediaType: 'photo',
    mediaUrl: '/src/assets/images/hero_design_studio_1795608983810.jpg',
    title: 'Reels, Shorts & Studio Editing',
    description: 'Dynamic video editing, motion graphics, and custom design packages.',
    category: 'Video Editing Services',
    enabled: true,
    displayOrder: 4,
  },
] as const;

export function resolveHomeDemoGalleryItems(
  demoItems: DemoGalleryItem[],
  legacyGalleryImages?: WebsiteGalleryItem[],
  maxItems = 6
): { items: DemoGalleryItem[]; isUsingSamples: boolean } {
  const cleanLive = mergeDemoGalleryWithLegacy(demoItems, legacyGalleryImages);
  if (cleanLive.length > 0) {
    const enabledOnly = cleanLive.filter((item) => item.enabled !== false);
    return {
      items: enabledOnly.slice(0, maxItems),
      isUsingSamples: false,
    };
  }

  if (Array.isArray(legacyGalleryImages) && legacyGalleryImages.length > 0) {
    const enabledLegacy = legacyGalleryImages
      .filter((g) => g.enabled !== false && Boolean(g.imageUrl?.trim()))
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
      .map((g, idx) =>
        normalizeDemoGalleryItem(
          {
            id: g.id || `legacy_${idx + 1}`,
            mediaType: inferMediaTypeFromUrl(g.imageUrl),
            mediaUrl: g.imageUrl,
            title: g.title,
            category: g.category || 'Portfolio',
            description: '',
            enabled: g.enabled !== false,
            displayOrder: g.displayOrder ?? idx + 1,
          },
          idx
        )
      )
      .filter((x): x is DemoGalleryItem => x !== null);

    if (enabledLegacy.length > 0) {
      return {
        items: enabledLegacy.slice(0, maxItems),
        isUsingSamples: false,
      };
    }
  }

  return {
    items: DEFAULT_HOME_DEMO_SAMPLES.slice(0, maxItems).map((item) => ({ ...item })),
    isUsingSamples: true,
  };
}

