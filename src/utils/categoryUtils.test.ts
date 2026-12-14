import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PLATFORM_CATEGORIES,
  MAX_CATEGORIES,
  MAX_CUSTOM_SERVICES,
  PLATFORM_CATEGORY_IDS,
  countServicesByCategory,
  filterActiveServicesForCategory,
  getCustomAddedServiceCount,
  getHomeDisplayCategories,
  hasDuplicateServiceInCategory,
  normalizeCategoryConfigList,
  normalizeServiceRecord,
  resolveCategoryBySelection,
  resolveServiceCategoryId,
} from './categoryUtils.ts';
import { SEED_SERVICES } from '../data/seedCatalog.ts';
import type { ServiceCategoryConfig, ServiceItem } from '../types/design.ts';

test('normalizeCategoryConfigList upgrades untouched legacy 6-category seed to the 6 platform categories', () => {
  const legacySix = [
    { id: 'cat-social-media', name: 'SOCIAL MEDIA DESIGN', description: '', imageUrl: 'a.jpg', enabled: true, displayOrder: 1 },
    { id: 'cat-business', name: 'BUSINESS DESIGN', description: '', imageUrl: 'b.jpg', enabled: true, displayOrder: 2 },
    { id: 'cat-invitation', name: 'INVITATION CARD DESIGN', description: '', imageUrl: 'c.jpg', enabled: true, displayOrder: 3 },
    { id: 'cat-shraddhanjali', name: 'SHRADDHANJALI DESIGN', description: '', imageUrl: 'd.jpg', enabled: true, displayOrder: 4 },
    { id: 'cat-festival', name: 'FESTIVAL & RELIGIOUS DESIGN', description: '', imageUrl: 'e.jpg', enabled: true, displayOrder: 5 },
    { id: 'cat-special', name: 'SPECIAL DESIGN', description: '', imageUrl: 'f.jpg', enabled: true, displayOrder: 6 },
  ];
  const upgraded = normalizeCategoryConfigList(legacySix);
  assert.equal(upgraded.length, 6);
  assert.deepEqual(
    upgraded.map((c) => c.id),
    [
      PLATFORM_CATEGORY_IDS.INSTAGRAM,
      PLATFORM_CATEGORY_IDS.FACEBOOK,
      PLATFORM_CATEGORY_IDS.YOUTUBE,
      PLATFORM_CATEGORY_IDS.VIDEO_EDITING,
      PLATFORM_CATEGORY_IDS.WHATSAPP,
      PLATFORM_CATEGORY_IDS.OTHER_DESIGNING,
    ]
  );
  assert.deepEqual(
    upgraded.map((c) => c.iconKey),
    ['instagram', 'facebook', 'youtube', 'video', 'whatsapp', 'design']
  );
});

test('normalizeCategoryConfigList upgrades older 5-category Firestore doc by inserting Video Editing Services after YouTube', () => {
  const preVideoFive = [
    { id: PLATFORM_CATEGORY_IDS.INSTAGRAM, name: 'Instagram Services', description: '', imageUrl: '', iconKey: 'instagram', enabled: true, displayOrder: 1 },
    { id: PLATFORM_CATEGORY_IDS.FACEBOOK, name: 'Facebook Services', description: '', imageUrl: '', iconKey: 'facebook', enabled: true, displayOrder: 2 },
    { id: PLATFORM_CATEGORY_IDS.YOUTUBE, name: 'YouTube Services', description: '', imageUrl: '', iconKey: 'youtube', enabled: true, displayOrder: 3 },
    { id: PLATFORM_CATEGORY_IDS.WHATSAPP, name: 'WhatsApp Services', description: '', imageUrl: '', iconKey: 'whatsapp', enabled: true, displayOrder: 4 },
    { id: PLATFORM_CATEGORY_IDS.OTHER_DESIGNING, name: 'Other Designing Services', description: '', imageUrl: '', iconKey: 'design', enabled: true, displayOrder: 5 },
  ];
  const upgraded = normalizeCategoryConfigList(preVideoFive, {
    allowLegacyVideoUpgrade: true,
  });
  assert.equal(upgraded.length, 6);
  assert.deepEqual(
    upgraded.map((c) => c.id),
    [
      PLATFORM_CATEGORY_IDS.INSTAGRAM,
      PLATFORM_CATEGORY_IDS.FACEBOOK,
      PLATFORM_CATEGORY_IDS.YOUTUBE,
      PLATFORM_CATEGORY_IDS.VIDEO_EDITING,
      PLATFORM_CATEGORY_IDS.WHATSAPP,
      PLATFORM_CATEGORY_IDS.OTHER_DESIGNING,
    ]
  );
});

test('normalizeCategoryConfigList preserves custom admin-added categories', () => {
  const withCustom: ServiceCategoryConfig[] = [
    ...DEFAULT_PLATFORM_CATEGORIES,
    {
      id: 'cat-packaging-99',
      name: 'Packaging Design',
      description: 'Box & label packaging creatives',
      imageUrl: '',
      logoUrl: 'https://example.com/logo.png',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 7,
    },
  ];
  const normalized = normalizeCategoryConfigList(withCustom);
  assert.equal(normalized.length, 7);
  assert.equal(normalized[6].id, 'cat-packaging-99');
  assert.equal(normalized[6].name, 'Packaging Design');
  assert.equal(normalized[6].logoUrl, 'https://example.com/logo.png');
});

test('resolveServiceCategoryId maps all 53 seed services cleanly including 8 Video Editing services', () => {
  const counts: Record<string, number> = {};
  for (const svc of SEED_SERVICES) {
    const cid = resolveServiceCategoryId(svc, DEFAULT_PLATFORM_CATEGORIES);
    counts[cid] = (counts[cid] || 0) + 1;
  }
  assert.equal(counts[PLATFORM_CATEGORY_IDS.INSTAGRAM], 3);
  assert.equal(counts[PLATFORM_CATEGORY_IDS.FACEBOOK], 1);
  assert.equal(counts[PLATFORM_CATEGORY_IDS.YOUTUBE], 2);
  assert.equal(counts[PLATFORM_CATEGORY_IDS.VIDEO_EDITING], 8);
  assert.equal(counts[PLATFORM_CATEGORY_IDS.WHATSAPP], 1);
  assert.equal(counts[PLATFORM_CATEGORY_IDS.OTHER_DESIGNING], 38);
});

test('resolveServiceCategoryId maps unmigrated legacy Firestore docs without categoryId field', () => {
  const legacyDoc: ServiceItem = {
    id: 'instagram-story',
    name: 'Instagram Story Video',
    category: 'SOCIAL MEDIA DESIGN',
    price: 150,
    discountType: 'fixed',
    discountValue: 80,
    offerEnabled: true,
    description: 'Story creative',
    imageUrl: '',
    enabled: true,
    displayOrder: 2,
    turnaround: '24 hrs',
    deliverables: ['HD'],
  };

  assert.equal(
    resolveServiceCategoryId(legacyDoc, DEFAULT_PLATFORM_CATEGORIES),
    PLATFORM_CATEGORY_IDS.INSTAGRAM
  );

  const normalized = normalizeServiceRecord(legacyDoc, undefined, DEFAULT_PLATFORM_CATEGORIES);
  assert.equal(normalized.serviceId, 'instagram-story');
  assert.equal(normalized.serviceName, 'Instagram Story Video');
  assert.equal(normalized.categoryId, PLATFORM_CATEGORY_IDS.INSTAGRAM);
  assert.equal(normalized.category, 'Instagram Services');
  assert.equal(normalized.originalPrice, 150);
  assert.equal(normalized.discountedPrice, 70);
  assert.equal(normalized.offerEnabled, true);
  assert.equal(normalized.isActive, true);
});

test('resolveServiceCategoryId prioritizes explicit custom categoryId when admin assigns a service', () => {
  const customCategories: ServiceCategoryConfig[] = [
    ...DEFAULT_PLATFORM_CATEGORIES,
    {
      id: 'cat-custom-reels',
      name: 'Reels Editing',
      description: 'Short-form video',
      imageUrl: '',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 7,
    },
  ];
  const svc: ServiceItem = {
    id: 'instagram-reel-custom',
    serviceId: 'instagram-reel-custom',
    name: 'Instagram Reel Cut',
    categoryId: 'cat-custom-reels',
    category: 'Reels Editing',
    price: 499,
    description: 'Edited reel',
    imageUrl: '',
    enabled: true,
    displayOrder: 1,
    turnaround: '24 hrs',
    deliverables: ['MP4'],
  };
  assert.equal(resolveServiceCategoryId(svc, customCategories), 'cat-custom-reels');
  assert.equal(resolveCategoryBySelection('Reels Editing', customCategories)?.id, 'cat-custom-reels');
  assert.equal(resolveCategoryBySelection('cat-custom-reels', customCategories)?.name, 'Reels Editing');
});

test('getHomeDisplayCategories returns enabled service categories in exact order with Video Editing after YouTube', () => {
  const homeCats = getHomeDisplayCategories(DEFAULT_PLATFORM_CATEGORIES);
  assert.equal(homeCats.length, 6);
  assert.deepEqual(
    homeCats.map((c) => c.name),
    [
      'Instagram Services',
      'Facebook Services',
      'YouTube Services',
      'Video Editing Services',
      'WhatsApp Services',
      'Other Designing Services',
    ]
  );

  // Toggling Home Screen visibility hides disabled category
  const hiddenVideo = getHomeDisplayCategories(
    DEFAULT_PLATFORM_CATEGORIES.map((c) =>
      c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING ? { ...c, enabled: false } : c
    )
  );
  assert.equal(
    hiddenVideo.some((c) => c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING),
    false
  );
});

test('filterActiveServicesForCategory strictly shows active services of that categoryId only', () => {
  const sample: ServiceItem[] = [
    {
      id: 'ig-1',
      name: 'Instagram Post',
      categoryId: PLATFORM_CATEGORY_IDS.INSTAGRAM,
      category: 'Instagram Services',
      price: 199,
      description: 'Post design',
      imageUrl: '',
      enabled: true,
      isActive: true,
      displayOrder: 1,
      turnaround: '24 hrs',
      deliverables: ['PNG'],
    },
    {
      id: 'ig-hidden',
      name: 'Instagram Disabled',
      categoryId: PLATFORM_CATEGORY_IDS.INSTAGRAM,
      category: 'Instagram Services',
      price: 299,
      description: 'Disabled service',
      imageUrl: '',
      enabled: false,
      isActive: false,
      displayOrder: 2,
      turnaround: '24 hrs',
      deliverables: ['PNG'],
    },
    {
      id: 'fb-1',
      name: 'Facebook Post',
      categoryId: PLATFORM_CATEGORY_IDS.FACEBOOK,
      category: 'Facebook Services',
      price: 249,
      description: 'FB post',
      imageUrl: '',
      enabled: true,
      isActive: true,
      displayOrder: 3,
      turnaround: '24 hrs',
      deliverables: ['PNG'],
    },
  ];

  const igOnly = filterActiveServicesForCategory(sample, PLATFORM_CATEGORY_IDS.INSTAGRAM);
  assert.deepEqual(
    igOnly.map((s) => s.id),
    ['ig-1']
  );
  assert.deepEqual(
    filterActiveServicesForCategory(sample, 'ALL'),
    []
  );
});

test('MAX_CATEGORIES (10) & MAX_CUSTOM_SERVICES (30) enforce limits cleanly without deleting seed services', () => {
  assert.equal(MAX_CATEGORIES, 10);
  assert.equal(MAX_CUSTOM_SERVICES, 30);

  const twelveCategories: ServiceCategoryConfig[] = [
    ...DEFAULT_PLATFORM_CATEGORIES,
    ...[7, 8, 9, 10, 11, 12].map((num) => ({
      id: `cat-custom-${num}`,
      name: `Custom Category ${num}`,
      description: `Extra category ${num}`,
      imageUrl: '',
      iconKey: 'custom' as const,
      enabled: true,
      displayOrder: num,
    })),
  ];

  const normalizedTen = normalizeCategoryConfigList(twelveCategories);
  assert.equal(normalizedTen.length, 10);
  assert.equal(normalizedTen[9].id, 'cat-custom-10');

  // Adding 30 custom services on top of 53 seeded services should count 30 custom items
  const thirtyCustomServices: ServiceItem[] = Array.from({ length: 30 }, (_, idx) => ({
    id: `custom-svc-${idx + 1}`,
    name: `Custom Service ${idx + 1}`,
    categoryId: 'cat-custom-7',
    category: 'Custom Category 7',
    price: 199 + idx,
    description: 'Custom test service',
    imageUrl: '',
    enabled: true,
    isActive: true,
    status: 'active',
    displayOrder: 100 + idx,
    turnaround: '24 hrs',
    deliverables: ['HD'],
  }));

  const combined = [...SEED_SERVICES, ...thirtyCustomServices];
  const seedIdSet = new Set(SEED_SERVICES.map((s) => s.id));
  assert.equal(combined.length, 83);
  assert.equal(getCustomAddedServiceCount(combined, seedIdSet), 30);

  const counts = countServicesByCategory(combined, normalizedTen);
  assert.equal(counts['cat-custom-7'].total, 30);
  assert.equal(counts['cat-custom-7'].active, 30);
  assert.equal(counts[PLATFORM_CATEGORY_IDS.INSTAGRAM].total, 3);
});

test('hasDuplicateServiceInCategory scopes duplicates strictly by categoryId and respects excludeServiceId', () => {
  const sample: ServiceItem[] = [
    {
      id: 'svc-ig-reel',
      name: 'Instagram Reel Edit',
      categoryId: PLATFORM_CATEGORY_IDS.INSTAGRAM,
      category: 'Instagram Services',
      price: 299,
      description: 'IG reel',
      imageUrl: '',
      enabled: true,
      displayOrder: 1,
      turnaround: '24 hrs',
      deliverables: ['MP4'],
    },
  ];

  // Duplicate inside same category (case/whitespace insensitive)
  assert.equal(
    hasDuplicateServiceInCategory(
      sample,
      '  instagram reel edit ',
      PLATFORM_CATEGORY_IDS.INSTAGRAM,
      DEFAULT_PLATFORM_CATEGORIES
    ),
    true
  );
  // Same service being edited should be excluded
  assert.equal(
    hasDuplicateServiceInCategory(
      sample,
      'Instagram Reel Edit',
      PLATFORM_CATEGORY_IDS.INSTAGRAM,
      DEFAULT_PLATFORM_CATEGORIES,
      'svc-ig-reel'
    ),
    false
  );
  // Same name in a DIFFERENT category is allowed
  assert.equal(
    hasDuplicateServiceInCategory(
      sample,
      'Instagram Reel Edit',
      PLATFORM_CATEGORY_IDS.FACEBOOK,
      DEFAULT_PLATFORM_CATEGORIES
    ),
    false
  );
});

test('normalizeCategoryConfigList assigns permanent static logo paths when Firestore categories have empty logoUrl', () => {
  const firestoreLikeCategories = [
    { id: PLATFORM_CATEGORY_IDS.INSTAGRAM, name: 'Instagram Services', logoUrl: '', iconKey: 'instagram', enabled: true, displayOrder: 1 },
    { id: PLATFORM_CATEGORY_IDS.FACEBOOK, name: 'Facebook Services', logoUrl: '', iconKey: 'facebook', enabled: true, displayOrder: 2 },
    { id: PLATFORM_CATEGORY_IDS.YOUTUBE, name: 'YouTube Services', logoUrl: '', iconKey: 'youtube', enabled: true, displayOrder: 3 },
    { id: PLATFORM_CATEGORY_IDS.VIDEO_EDITING, name: 'Video Editing Services', logoUrl: '', iconKey: 'video', enabled: true, displayOrder: 4 },
    { id: PLATFORM_CATEGORY_IDS.OTHER_DESIGNING, name: 'Designing Services', logoUrl: '', iconKey: 'design', enabled: true, displayOrder: 5 },
  ];

  const normalized = normalizeCategoryConfigList(firestoreLikeCategories);
  assert.equal(normalized[0].logoUrl, '/assets/aistudio/4c5256619805526f82cbe5dd3a7f4f07_ccd15228.jpg');
  assert.equal(normalized[1].logoUrl, '/assets/aistudio/7bed398644d61cae7c4dd853b558a1c9_c51d7f6f.jpg');
  assert.equal(normalized[2].logoUrl, '/assets/aistudio/52c7ce2a105f546720f14203a31f0f6d_706bc9bf.jpg');
  assert.equal(normalized[3].logoUrl, '/assets/aistudio/8748e66279fec186da3b32b310028755_d5e3d16c.jpg');
  assert.equal(normalized[4].logoUrl, '/assets/aistudio/54a8d473c815e07f75b94659b8092591_188bd5ad.jpg');
});

test('custom category services retain exact categoryId and counts when normalized with live categories', () => {
  const customCategories: ServiceCategoryConfig[] = [
    ...DEFAULT_PLATFORM_CATEGORIES,
    {
      id: 'cat-shooting-service-vmkr',
      name: 'Shooting Service',
      description: 'Wedding & birthday shooting',
      imageUrl: '',
      logoUrl: '',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 7,
    },
  ];
  const rawService: ServiceItem = {
    id: 'custom-service-mx0lvuur',
    name: 'Wedding Video Shooting',
    categoryId: 'cat-shooting-service-vmkr',
    category: 'Shooting Service',
    price: 5000,
    description: 'Full wedding shooting package',
    imageUrl: '',
    enabled: true,
    displayOrder: 54,
    turnaround: '7 Days',
    deliverables: ['4K Highlight'],
  };

  const normalized = normalizeServiceRecord(rawService, undefined, customCategories);
  assert.equal(normalized.categoryId, 'cat-shooting-service-vmkr');
  assert.equal(normalized.category, 'Shooting Service');

  const counts = countServicesByCategory([normalized], customCategories);
  assert.equal(counts['cat-shooting-service-vmkr'].total, 1);
  assert.equal(counts['cat-shooting-service-vmkr'].active, 1);
});

test('custom category logo with empty logoUrl and iconKey custom stays cleared without preset fallback', () => {
  const withDeletedInstagramLogo: ServiceCategoryConfig[] = [
    {
      id: PLATFORM_CATEGORY_IDS.INSTAGRAM,
      name: 'Instagram Services',
      description: 'Instagram creatives',
      imageUrl: '',
      logoUrl: '',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 1,
    },
    {
      id: 'cat-festival-custom',
      name: 'Festival Design',
      description: 'Custom festival logo',
      imageUrl: '',
      logoUrl: 'https://firebasestorage.googleapis.com/v0/b/demo/o/custom-festival.webp?alt=media',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 2,
    },
  ];

  const normalized = normalizeCategoryConfigList(withDeletedInstagramLogo);
  assert.equal(normalized[0].iconKey, 'custom');
  assert.equal(normalized[0].logoUrl, '');
  assert.equal(normalized[1].iconKey, 'custom');
  assert.equal(
    normalized[1].logoUrl,
    'https://firebasestorage.googleapis.com/v0/b/demo/o/custom-festival.webp?alt=media'
  );
});

test('normalizeCategoryConfigList keeps Video Editing deleted once videoEditingSeeded is true (default)', () => {
  const afterDeletingVideoEditing = DEFAULT_PLATFORM_CATEGORIES.filter(
    (c) => c.id !== PLATFORM_CATEGORY_IDS.VIDEO_EDITING
  );
  const normalized = normalizeCategoryConfigList(afterDeletingVideoEditing);
  assert.equal(normalized.length, 5);
  assert.equal(
    normalized.some((c) => c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING),
    false
  );
});
