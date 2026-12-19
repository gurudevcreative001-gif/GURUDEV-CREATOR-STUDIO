import test from 'node:test';
import assert from 'node:assert/strict';
import type { ServiceItem, SiteSettings } from '../types/design.ts';
import {
  createServicePriceBaselineMap,
  detectModifiedBulkServices,
  hasServicePriceOrOfferChanged,
  hasStorewideDealChanged,
  markBulkServicesSaved,
  normalizeStorewideDealValues,
  reconcileBulkPricingSnapshots,
  serviceToBulkPriceDraft,
  settingsToStorewideDealDraft,
} from './bulkPricingChanges.ts';
import { formatFirestoreUiError } from './firestoreUiError.ts';

function makeService(overrides: Partial<ServiceItem> = {}): ServiceItem {
  return {
    id: 'instagram-post',
    serviceId: 'instagram-post',
    name: 'Instagram Post',
    serviceName: 'Instagram Post',
    categoryId: 'cat-instagram',
    category: 'Instagram Services',
    price: 150,
    originalPrice: 150,
    discountType: 'none',
    discountValue: 0,
    customOfferPrice: null,
    offerEnabled: false,
    offerStartDate: '',
    offerEndDate: '',
    description: 'Instagram post design',
    imageUrl: '',
    enabled: true,
    isActive: true,
    displayOrder: 1,
    turnaround: '24 hrs',
    deliverables: ['PNG'],
    ...overrides,
  };
}

test('detects Instagram Post price ₹150 -> ₹200 + active discount and updates snapshot cleanly after save', () => {
  const igPost = makeService({ id: 'instagram-post', name: 'Instagram Post', price: 150 });
  const ytThumb = makeService({
    id: 'youtube-thumbnail',
    name: 'YouTube Thumbnail',
    categoryId: 'cat-youtube',
    price: 200,
    displayOrder: 2,
  });
  const allServices = [igPost, ytThumb];

  const baselineById = createServicePriceBaselineMap(allServices);
  const draftsById = {
    ...baselineById,
    'instagram-post': {
      ...baselineById['instagram-post'],
      price: '200',
      offerEnabled: true,
      discountType: 'percentage' as const,
      discountValue: '20',
    },
  };

  const detected = detectModifiedBulkServices(allServices, draftsById, baselineById);
  assert.equal(detected.validationError, null);
  assert.deepEqual(detected.modifiedIds, ['instagram-post']);
  assert.equal(detected.changedServices.length, 1);
  assert.equal(detected.changedServices[0].price, 200);
  assert.equal(detected.changedServices[0].originalPrice, 200);
  assert.equal(detected.changedServices[0].offerEnabled, true);
  assert.equal(detected.changedServices[0].discountType, 'percentage');
  assert.equal(detected.changedServices[0].discountValue, 20);

  // After Firestore confirms save, snapshot updates and subsequent check finds zero changes
  const saved = markBulkServicesSaved(detected.changedServices, baselineById, draftsById);
  const afterSaveDetected = detectModifiedBulkServices(
    [
      ...detected.changedServices,
      ytThumb,
    ],
    saved.draftsById,
    saved.baselineById
  );
  assert.equal(afterSaveDetected.modifiedIds.length, 0);
  assert.equal(afterSaveDetected.changedServices.length, 0);
});

test('detects each individual offer field independently (offerEnabled, discountType, discountValue, customOfferPrice, start/end dates)', () => {
  const svc = makeService({
    price: 300,
    offerEnabled: false,
    discountType: 'none',
    discountValue: 0,
    customOfferPrice: null,
    offerStartDate: '',
    offerEndDate: '',
  });
  const base = serviceToBulkPriceDraft(svc);

  assert.equal(hasServicePriceOrOfferChanged(base, base), false);
  assert.equal(hasServicePriceOrOfferChanged({ ...base, price: '350' }, base), true);
  assert.equal(hasServicePriceOrOfferChanged({ ...base, offerEnabled: true }, base), true);
  assert.equal(hasServicePriceOrOfferChanged({ ...base, discountType: 'fixed' }, base), true);
  assert.equal(hasServicePriceOrOfferChanged({ ...base, discountValue: '50' }, base), true);
  assert.equal(hasServicePriceOrOfferChanged({ ...base, customOfferPrice: '220' }, base), true);
  assert.equal(
    hasServicePriceOrOfferChanged({ ...base, offerStartDate: '2026-12-01' }, base),
    true
  );
  assert.equal(
    hasServicePriceOrOfferChanged({ ...base, offerEndDate: '2026-12-31' }, base),
    true
  );
  // Blank price is detected as modified so validation warns instead of "No changes detected"
  assert.equal(hasServicePriceOrOfferChanged({ ...base, price: '' }, base), true);
});

test('preserves unsaved admin edits during live Firebase snapshots and keeps untouched quote services valid', () => {
  const quoteSvc = makeService({ id: 'custom-quote', name: 'Wedding Video', price: 0 });
  const igPost = makeService({ id: 'instagram-post', price: 150 });
  const initialServices = [igPost, quoteSvc];

  const initBase = createServicePriceBaselineMap(initialServices);
  const userDrafts = {
    ...initBase,
    'instagram-post': { ...initBase['instagram-post'], price: '250' },
  };

  // Simulated background snapshot updates quote service or another item
  const nextRemote = [
    igPost,
    makeService({ id: 'custom-quote', name: 'Wedding Video', price: 0, description: 'Updated' }),
  ];
  const reconciled = reconcileBulkPricingSnapshots(nextRemote, initBase, userDrafts);
  assert.equal(reconciled.draftsById['instagram-post'].price, '250');
  assert.equal(reconciled.baselineById['instagram-post'].price, '150');

  const detected = detectModifiedBulkServices(
    nextRemote,
    reconciled.draftsById,
    reconciled.baselineById
  );
  assert.equal(detected.validationError, null);
  assert.deepEqual(detected.modifiedIds, ['instagram-post']);
});

test('detects and validates storewide promotional deal changes cleanly without caps and treats blank as 0', () => {
  const settings: Pick<
    SiteSettings,
    'discountPercent' | 'discountFlat' | 'discountLabel' | 'discountStartDate' | 'discountEndDate'
  > = {
    discountPercent: 0,
    discountFlat: 0,
    discountLabel: '',
    discountStartDate: '',
    discountEndDate: '',
  };
  const base = settingsToStorewideDealDraft(settings);
  assert.equal(hasStorewideDealChanged(base, base), false);

  // Blank fields default cleanly to 0 with zero errors
  const blankNormalized = normalizeStorewideDealValues({
    discountPercent: '',
    discountFlat: '',
    discountLabel: 'Festival Offer',
    discountStartDate: '2026-11-01',
    discountEndDate: '2026-11-30',
  });
  assert.equal(blankNormalized.valid, true);
  assert.equal(blankNormalized.discountPercent, 0);
  assert.equal(blankNormalized.discountFlat, 0);
  assert.equal(blankNormalized.discountStartDate, '2026-11-01');
  assert.equal(blankNormalized.discountEndDate, '2026-11-30');

  // Uncapped flat discount (e.g., ₹2,50,000) and 100% work cleanly without ₹1,00,000 or 90% error
  const hugeEdited = {
    ...base,
    discountPercent: '100',
    discountFlat: '250000',
    discountLabel: 'Diwali Mega Deal',
  };
  assert.equal(hasStorewideDealChanged(hugeEdited, base), true);

  const normalized = normalizeStorewideDealValues(hugeEdited);
  assert.equal(normalized.valid, true);
  assert.equal(normalized.discountPercent, 100);
  assert.equal(normalized.discountFlat, 250000);
  assert.equal(normalized.discountLabel, 'Diwali Mega Deal');

  // Clearing a previously set flat discount to '' registers as changed to 0
  const prevBase = settingsToStorewideDealDraft({ discountPercent: 0, discountFlat: 500, discountLabel: '' });
  assert.equal(hasStorewideDealChanged({ ...prevBase, discountFlat: '' }, prevBase), true);
});

test('formatFirestoreUiError parses JSON Firestore permission errors cleanly for Admin UI', () => {
  const jsonErr = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'write',
      path: 'services/instagram-post',
    })
  );
  const msg = formatFirestoreUiError(jsonErr, 'Fallback');
  assert.match(msg, /permission denied/i);
  assert.match(msg, /services\/instagram-post/);
  assert.match(msg, /shubhpatel909455@gmail\.com/);
});
