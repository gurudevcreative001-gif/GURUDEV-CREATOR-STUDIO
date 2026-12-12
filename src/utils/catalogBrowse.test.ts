import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CATEGORIES, SEED_SERVICES } from '../data/seedCatalog';
import { filterServicesForCatalogMode } from './catalogBrowse';

test('filterServicesForCatalogMode returns all active services in all mode and searches cleanly', () => {
  const all = filterServicesForCatalogMode(
    SEED_SERVICES,
    'all',
    '',
    DEFAULT_CATEGORIES,
    '',
    { discountPercent: 0, discountFlat: 0, discountLabel: '' }
  );
  assert.ok(all.length >= 40);

  const searched = filterServicesForCatalogMode(
    SEED_SERVICES,
    'all',
    '',
    DEFAULT_CATEGORIES,
    'thumbnail',
    { discountPercent: 0, discountFlat: 0, discountLabel: '' }
  );
  assert.ok(searched.length > 0);
  assert.ok(
    searched.every(
      (s) =>
        s.name.toLowerCase().includes('thumbnail') ||
        s.description.toLowerCase().includes('thumbnail') ||
        (s.category || '').toLowerCase().includes('thumbnail')
    )
  );
});

test('filterServicesForCatalogMode returns newest items in new-arrivals mode and active deals in special-offers mode', () => {
  const newArrivals = filterServicesForCatalogMode(
    SEED_SERVICES,
    'new-arrivals',
    '',
    DEFAULT_CATEGORIES,
    '',
    { discountPercent: 0, discountFlat: 0, discountLabel: '' }
  );
  assert.ok(newArrivals.length > 0 && newArrivals.length <= 18);

  const storewideOffers = filterServicesForCatalogMode(
    SEED_SERVICES,
    'special-offers',
    '',
    DEFAULT_CATEGORIES,
    '',
    { discountPercent: 15, discountFlat: 0, discountLabel: 'Festive Sale' }
  );
  assert.ok(storewideOffers.length > 0);

  const customized = SEED_SERVICES.map((s, idx) =>
    idx === 0
      ? { ...s, offerEnabled: true, discountType: 'percentage' as const, discountValue: 20 }
      : s
  );
  const serviceOfferOnly = filterServicesForCatalogMode(
    customized,
    'special-offers',
    '',
    DEFAULT_CATEGORIES,
    '',
    { discountPercent: 0, discountFlat: 0, discountLabel: '' }
  );
  assert.equal(serviceOfferOnly.length, 1);
  assert.equal(serviceOfferOnly[0]?.id, customized[0]?.id);
});
