import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE_SETTINGS, SEED_SERVICES } from '../data/seedCatalog.ts';
import type { ServiceItem, ServicePackage, SiteSettings } from '../types/design.ts';
import {
  buildDefaultQuantityPackagesForService,
  buildSelectPackageHash,
  buildServiceDetailHash,
  calculatePackagePricing,
  formatOrderServiceNameWithPackage,
  formatPriceExactINR,
  getEffectivePackagesForService,
  normalizeServicePackagesMap,
  parseServiceIdFromHash,
  sanitizeServicePackagesList,
} from './servicePackages.ts';

const SAMPLE_SERVICE: ServiceItem = {
  ...SEED_SERVICES[0],
  id: 'insta-reels-test',
  name: 'Instagram Reel Editing',
  price: 100,
  originalPrice: 100,
  offerEnabled: false,
  discountType: 'none',
  discountValue: 0,
  enabled: true,
};

const CLEAN_SETTINGS: SiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  discountPercent: 0,
  discountFlat: 0,
  servicePackages: {},
};

test('parseServiceIdFromHash handles both #service/ and #packages/ hashes', () => {
  assert.equal(parseServiceIdFromHash('#service/reel-edit'), 'reel-edit');
  assert.equal(parseServiceIdFromHash('#packages/reel-edit'), 'reel-edit');
  assert.equal(parseServiceIdFromHash('#home'), null);
  assert.equal(buildServiceDetailHash('reel-edit'), '#service/reel-edit');
  assert.equal(buildSelectPackageHash('reel-edit'), '#packages/reel-edit');
});

test('buildDefaultQuantityPackagesForService generates deterministic tiered options without automatic global discounts', () => {
  const tiers = buildDefaultQuantityPackagesForService(SAMPLE_SERVICE, CLEAN_SETTINGS);
  assert.equal(tiers.length, 5);
  assert.equal(tiers[0].price, 100);
  assert.equal(tiers[0].discountEnabled, false);
  assert.equal(tiers[0].discountPercent, 0);
  assert.equal(tiers[4].price, 1000);
  assert.equal(tiers[4].discountEnabled, false);
  assert.equal(tiers[4].discountPercent, 0);

  // When discount is OFF, finalOfferPrice equals originalPrice and isOfferActive is false
  const pricingUndiscounted = calculatePackagePricing(tiers[4], SAMPLE_SERVICE, CLEAN_SETTINGS);
  assert.equal(pricingUndiscounted.originalPrice, 1000);
  assert.equal(pricingUndiscounted.discountAmount, 0);
  assert.equal(pricingUndiscounted.finalOfferPrice, 1000);
  assert.equal(pricingUndiscounted.isOfferActive, false);

  // When admin sets discount (e.g. 30%), calculatePackagePricing applies it cleanly
  const discountedPkg = { ...tiers[4], discountEnabled: true, discountPercent: 30 };
  const pricingDiscounted = calculatePackagePricing(discountedPkg, SAMPLE_SERVICE, CLEAN_SETTINGS);
  assert.equal(pricingDiscounted.originalPrice, 1000);
  assert.equal(pricingDiscounted.discountAmount, 300);
  assert.equal(pricingDiscounted.finalOfferPrice, 700);
  assert.equal(pricingDiscounted.isOfferActive, true);
});

test('buildDefaultQuantityPackagesForService returns single custom quote tier when price is 0', () => {
  const quoteSvc: ServiceItem = { ...SAMPLE_SERVICE, price: 0, originalPrice: 0 };
  const tiers = buildDefaultQuantityPackagesForService(quoteSvc, CLEAN_SETTINGS);
  assert.equal(tiers.length, 1);
  assert.equal(tiers[0].price, 0);
});

test('getEffectivePackagesForService prefers Admin-saved servicePackages sorted by displayOrder', () => {
  const customList: ServicePackage[] = [
    {
      id: 'c-2',
      name: '10k Reel Views',
      price: 20,
      discountEnabled: true,
      discountPercent: 50,
      enabled: true,
      displayOrder: 2,
    },
    {
      id: 'c-1',
      name: '5k Reel Views',
      price: 10,
      discountEnabled: false,
      discountPercent: 0,
      enabled: true,
      displayOrder: 1,
    },
  ];
  const settingsWithCustom: SiteSettings = {
    ...CLEAN_SETTINGS,
    servicePackages: { [SAMPLE_SERVICE.id]: customList },
  };
  const resolved = getEffectivePackagesForService(SAMPLE_SERVICE, settingsWithCustom, true);
  assert.equal(resolved.length, 2);
  assert.equal(resolved[0].id, 'c-1');
  assert.equal(resolved[1].id, 'c-2');

  const p2 = calculatePackagePricing(resolved[1], SAMPLE_SERVICE, settingsWithCustom);
  assert.equal(p2.discountPercentage, 50);
  assert.equal(p2.finalOfferPrice, 10);
});

test('getEffectivePackagesForService respects includeDefaults=false when no custom packages exist', () => {
  assert.equal(getEffectivePackagesForService(SAMPLE_SERVICE, CLEAN_SETTINGS, false).length, 0);
  assert.equal(getEffectivePackagesForService(SAMPLE_SERVICE, CLEAN_SETTINGS, true).length, 5);
});

test('sanitizeServicePackagesList clamps invalid values and caps list safely', () => {
  const cleaned = sanitizeServicePackagesList([
    { id: 'p1', name: '  Starter  ', price: -5, discountPercent: 150, enabled: true },
    { id: 'p2', name: 'Pro', price: 499.995, discountEnabled: true, discountPercent: 25, enabled: false },
    null,
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].name, 'Starter');
  assert.equal(cleaned[0].price, 0);
  assert.equal(cleaned[0].discountPercent, 99);
  assert.equal(cleaned[1].price, 500);
  assert.equal(cleaned[1].enabled, false);
});

test('formatOrderServiceNameWithPackage avoids duplicating service name prefix', () => {
  assert.equal(
    formatOrderServiceNameWithPackage('Instagram Reel Editing', 'Instagram Reel Editing : 5 Orders'),
    'Instagram Reel Editing : 5 Orders'
  );
  assert.equal(
    formatOrderServiceNameWithPackage('Instagram Reel Editing', 'Pro Pack'),
    'Instagram Reel Editing (Pro Pack)'
  );
  assert.equal(
    formatOrderServiceNameWithPackage('Instagram Reel Editing', null),
    'Instagram Reel Editing'
  );
});

test('formatPriceExactINR formats exact INR currency with two decimals', () => {
  assert.equal(formatPriceExactINR(4.95), '₹4.95');
  assert.equal(formatPriceExactINR(190.08), '₹190.08');
  assert.equal(formatPriceExactINR(495), '₹495.00');
  assert.equal(formatPriceExactINR(0), '₹0.00');
});

test('calculatePackagePricing preserves 2-decimal precision for discounted quantity cards', () => {
  const pkgDecimal: ServicePackage = {
    id: 'qty-5k',
    name: '5k Reel Views : Good Quality🚀',
    price: 5.16,
    discountEnabled: true,
    discountPercent: 4,
    enabled: true,
    displayOrder: 0,
  };
  const pricing = calculatePackagePricing(pkgDecimal, SAMPLE_SERVICE, CLEAN_SETTINGS);
  assert.equal(pricing.originalPrice, 5.16);
  assert.equal(pricing.discountAmount, 0.21);
  assert.equal(pricing.finalOfferPrice, 4.95);
  assert.equal(pricing.discountPercentage, 4);
  assert.equal(pricing.isOfferActive, true);
  assert.equal(formatPriceExactINR(pricing.finalOfferPrice), '₹4.95');

  const pkgBulk: ServicePackage = {
    id: 'qty-300k',
    name: '300k Reel Views : Good Quality🚀',
    price: 306.58,
    discountEnabled: true,
    discountPercent: 38,
    enabled: true,
    displayOrder: 5,
  };
  const pricingBulk = calculatePackagePricing(pkgBulk, SAMPLE_SERVICE, CLEAN_SETTINGS);
  assert.equal(pricingBulk.finalOfferPrice, 190.08);
  assert.equal(formatPriceExactINR(pricingBulk.finalOfferPrice), '₹190.08');
});

test('normalizeServicePackagesMap sanitizes items, omits undefined props, and drops empty arrays', () => {
  const normalized = normalizeServicePackagesMap({
    'svc-1': [
      {
        id: 'qty-1',
        name: '  10k Reel Views  ',
        price: 9.9,
        discountEnabled: true,
        discountPercent: 4,
        enabled: true,
        displayOrder: 0,
        isDefault: true,
      },
    ],
    'svc-empty': [],
  });

  assert.equal(Object.keys(normalized).length, 1);
  assert.equal(normalized['svc-1'][0].name, '10k Reel Views');
  assert.equal(normalized['svc-1'][0].price, 9.9);
  assert.equal('description' in normalized['svc-1'][0], false);
  assert.equal('turnaround' in normalized['svc-1'][0], false);
  assert.equal('isDefault' in normalized['svc-1'][0], false);
});

test('calculatePackagePricing inherits selective service discount on default tiers and ignores storewide discounts', () => {
  const discountedService: ServiceItem = {
    ...SAMPLE_SERVICE,
    id: 'instagram-reels-editing',
    name: 'Instagram Reels Editing',
    price: 150,
    originalPrice: 150,
    offerEnabled: true,
    discountType: 'percentage',
    discountValue: 20,
  };
  const unselectedService: ServiceItem = {
    ...SAMPLE_SERVICE,
    id: 'banner-design',
    name: 'Banner Design',
    price: 150,
    originalPrice: 150,
    offerEnabled: false,
    discountType: 'none',
    discountValue: 0,
  };

  // Even if settings contains legacy storewide discountPercent: 50, unselected service keeps original price
  const pollutedSettings: SiteSettings = {
    ...CLEAN_SETTINGS,
    discountPercent: 50,
    discountFlat: 50,
  };

  const discountedTiers = buildDefaultQuantityPackagesForService(discountedService, pollutedSettings);
  const tier1Discounted = calculatePackagePricing(discountedTiers[0], discountedService, pollutedSettings);
  assert.equal(tier1Discounted.originalPrice, 150);
  assert.equal(tier1Discounted.discountPercentage, 20);
  assert.equal(tier1Discounted.discountAmount, 30);
  assert.equal(tier1Discounted.finalOfferPrice, 120);
  assert.equal(tier1Discounted.isOfferActive, true);

  const unselectedTiers = buildDefaultQuantityPackagesForService(unselectedService, pollutedSettings);
  const tier1Unselected = calculatePackagePricing(unselectedTiers[0], unselectedService, pollutedSettings);
  assert.equal(tier1Unselected.originalPrice, 150);
  assert.equal(tier1Unselected.discountPercentage, 0);
  assert.equal(tier1Unselected.discountAmount, 0);
  assert.equal(tier1Unselected.finalOfferPrice, 150);
  assert.equal(tier1Unselected.isOfferActive, false);
});

