import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIVE_MAIN_CATEGORIES,
  FIVE_MAIN_CATEGORY_IDS,
  SEVENTY_SEVEN_SUB_SERVICES,
  buildNonDestructiveCatalogSync,
} from './fiveMainCatalog.ts';
import type { ServiceCategoryConfig, ServiceItem } from '../types/design.ts';

test('FIVE_MAIN_CATEGORIES contains the exact 5 requested enabled categories in order', () => {
  assert.equal(FIVE_MAIN_CATEGORIES.length, 5);
  assert.deepEqual(
    FIVE_MAIN_CATEGORIES.map((c) => c.name),
    [
      'Instagram Services',
      'Video Editing Services',
      'Designing Services',
      'Shooting Service',
      'Digital Marketing & Creative Business',
    ]
  );
  assert.ok(FIVE_MAIN_CATEGORIES.every((c) => c.enabled === true));
});

test('SEVENTY_SEVEN_SUB_SERVICES contains all 83 sub-services across the 5 categories with zero demo prices and unique IDs', () => {
  assert.equal(SEVENTY_SEVEN_SUB_SERVICES.length, 83);

  const ids = new Set(SEVENTY_SEVEN_SUB_SERVICES.map((s) => s.id));
  assert.equal(ids.size, 83, 'Every sub-service must have a unique ID');

  const countsByCat: Record<string, number> = {};
  for (const svc of SEVENTY_SEVEN_SUB_SERVICES) {
    const catId = String(svc.categoryId || '');
    countsByCat[catId] = (countsByCat[catId] || 0) + 1;
    assert.equal(svc.price, 0, `${svc.name} must not have a demo price`);
    assert.equal(svc.originalPrice, 0);
    assert.equal(svc.discountedPrice, 0);
    assert.equal(svc.orderEnabled, true);
    assert.equal(svc.enabled, true);
  }

  assert.equal(countsByCat[FIVE_MAIN_CATEGORY_IDS.INSTAGRAM], 4);
  assert.equal(countsByCat[FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING], 16);
  assert.equal(countsByCat[FIVE_MAIN_CATEGORY_IDS.DESIGNING], 28);
  assert.equal(countsByCat[FIVE_MAIN_CATEGORY_IDS.SHOOTING], 6);
  assert.equal(countsByCat[FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS], 29);
});

test('buildNonDestructiveCatalogSync preserves existing prices, logos, and custom Shooting Service ID cleanly', () => {
  const existingCategories: ServiceCategoryConfig[] = [
    {
      id: 'cat-video-editing',
      name: 'Video Editing Services',
      description: 'My custom video description',
      imageUrl: '',
      logoUrl: 'https://example.com/my-video-logo.png',
      iconKey: 'video',
      enabled: true,
      displayOrder: 1,
    },
    {
      id: 'cat-shooting-service-vmkr',
      name: 'Shooting Service',
      description: 'Existing shooting category',
      imageUrl: '',
      logoUrl: 'https://example.com/shooting-logo.png',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 2,
    },
    {
      id: 'cat-extra-legacy',
      name: 'Legacy Offers',
      description: 'Extra legacy category',
      imageUrl: '',
      logoUrl: '',
      iconKey: 'custom',
      enabled: true,
      displayOrder: 3,
    },
  ];

  const existingServices: ServiceItem[] = [
    {
      id: 'vid-instagram-reels-editing',
      name: 'Instagram Reels Editing',
      categoryId: 'cat-video-editing',
      category: 'Video Editing Services',
      price: 499,
      description: 'Custom admin price',
      imageUrl: '',
      enabled: true,
      displayOrder: 1,
      turnaround: '24 hrs',
      deliverables: ['HD'],
    },
  ];

  const plan = buildNonDestructiveCatalogSync(existingCategories, existingServices);

  // Only the 5 main categories are enabled for Home Screen
  const enabledCats = plan.nextCategories.filter((c) => c.enabled);
  assert.equal(enabledCats.length, 5);
  assert.equal(plan.newCategoryCount, 3);
  assert.equal(plan.disabledLegacyCategoryCount, 1);

  // Preserved custom logo & description on existing Video Editing & Shooting Service
  const vidCat = plan.nextCategories.find((c) => c.id === 'cat-video-editing');
  assert.equal(vidCat?.logoUrl, 'https://example.com/my-video-logo.png');
  assert.equal(vidCat?.description, 'My custom video description');

  const shootingCat = plan.nextCategories.find((c) => c.id === 'cat-shooting-service-vmkr');
  assert.ok(shootingCat);
  assert.equal(shootingCat?.enabled, true);
  assert.equal(shootingCat?.logoUrl, 'https://example.com/shooting-logo.png');

  // Newly added Shooting sub-services automatically use the preserved custom Shooting ID
  const shootingSubServices = plan.servicesToAdd.filter(
    (s) => s.category === 'Shooting Service'
  );
  assert.equal(shootingSubServices.length, 6);
  assert.ok(
    shootingSubServices.every((s) => s.categoryId === 'cat-shooting-service-vmkr')
  );

  // Extra legacy category is disabled, NOT deleted
  const legacyCat = plan.nextCategories.find((c) => c.id === 'cat-extra-legacy');
  assert.ok(legacyCat);
  assert.equal(legacyCat?.enabled, false);

  // Existing priced service is NOT overwritten or duplicated
  assert.equal(plan.preservedServiceCount, 1);
  assert.equal(plan.servicesToAdd.length, 82);
  assert.equal(
    plan.servicesToAdd.some((s) => s.id === 'vid-instagram-reels-editing'),
    false
  );
  assert.ok(plan.servicesToAdd.every((s) => s.price === 0));
});
