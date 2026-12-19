import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePricingSummary,
  calculateServicePricing,
  normalizeServiceDiscountFields,
  resolveServiceOfferStatus,
  validateServicePricingInput,
} from './pricing';
import { SEED_SERVICES } from '../data/seedCatalog';

test('fixed amount discount calculates exact final offer price and clamps at 0', () => {
  const result = calculateServicePricing(
    {
      price: 150,
      discountType: 'fixed',
      discountValue: 80,
      offerEnabled: true,
    },
    undefined,
    '2026-11-26'
  );

  assert.equal(result.originalPrice, 150);
  assert.equal(result.discountAmount, 80);
  assert.equal(result.finalOfferPrice, 70);
  assert.equal(result.discountPercentage, 53);
  assert.equal(result.offerStatus, 'active');
  assert.equal(result.isOfferActive, true);
  assert.equal(result.offerSource, 'service');

  const overDiscount = calculateServicePricing(
    {
      price: 150,
      discountType: 'fixed',
      discountValue: 400,
      offerEnabled: true,
    },
    undefined,
    '2026-11-26'
  );
  assert.equal(overDiscount.finalOfferPrice, 0);
  assert.equal(overDiscount.discountAmount, 150);
  assert.equal(overDiscount.discountPercentage, 100);
});

test('percentage discount calculates exact final offer price cleanly', () => {
  const result = calculateServicePricing(
    {
      price: 500,
      discountType: 'percentage',
      discountValue: 20,
      offerEnabled: true,
    },
    undefined,
    '2026-11-26'
  );

  assert.equal(result.originalPrice, 500);
  assert.equal(result.discountAmount, 100);
  assert.equal(result.finalOfferPrice, 400);
  assert.equal(result.discountPercentage, 20);
  assert.equal(result.offerStatus, 'active');
  assert.equal(result.isOfferActive, true);
});

test('custom offer price calculates exact discount savings and percentage', () => {
  const result = calculateServicePricing(
    {
      price: 150,
      discountType: 'custom_price',
      customOfferPrice: 70,
      offerEnabled: true,
    },
    undefined,
    '2026-11-26'
  );

  assert.equal(result.originalPrice, 150);
  assert.equal(result.discountAmount, 80);
  assert.equal(result.finalOfferPrice, 70);
  assert.equal(result.discountPercentage, 53);
  assert.equal(result.offerStatus, 'active');

  // If custom price is higher than original price, treat as no discount
  const higherCustom = calculateServicePricing(
    {
      price: 150,
      discountType: 'custom_price',
      customOfferPrice: 200,
      offerEnabled: true,
    },
    undefined,
    '2026-11-26'
  );
  assert.equal(higherCustom.finalOfferPrice, 150);
  assert.equal(higherCustom.discountAmount, 0);
  assert.equal(higherCustom.isOfferActive, false);
});

test('offer start date and end date control scheduled, active, and expired states', () => {
  const svc = {
    price: 300,
    discountType: 'fixed' as const,
    discountValue: 100,
    offerEnabled: true,
    offerStartDate: '2026-11-20',
    offerEndDate: '2026-11-30',
  };

  assert.equal(resolveServiceOfferStatus(svc, '2026-11-19'), 'scheduled');
  assert.equal(resolveServiceOfferStatus(svc, '2026-11-20'), 'active');
  assert.equal(resolveServiceOfferStatus(svc, '2026-11-26'), 'active');
  assert.equal(resolveServiceOfferStatus(svc, '2026-11-30'), 'active');
  assert.equal(resolveServiceOfferStatus(svc, '2026-12-01'), 'expired');

  const expiredCalc = calculateServicePricing(svc, { discountPercent: 0, discountFlat: 0, discountLabel: '' }, '2026-12-01');
  assert.equal(expiredCalc.offerStatus, 'expired');
  assert.equal(expiredCalc.finalOfferPrice, 300);
  assert.equal(expiredCalc.discountAmount, 0);
});

test('never double-discounts when per-service offer and storewide discount both exist', () => {
  const result = calculateServicePricing(
    {
      price: 150,
      discountType: 'fixed',
      discountValue: 80,
      offerEnabled: true,
    },
    {
      discountPercent: 10,
      discountFlat: 20,
      discountLabel: 'Festive Sale',
    },
    '2026-11-26'
  );

  assert.equal(result.originalPrice, 150);
  assert.equal(result.finalOfferPrice, 70);
  assert.equal(result.discountAmount, 80);
  assert.equal(result.offerSource, 'service');
});

test('falls back cleanly to storewide discount once when service offer is inactive and respects start/end dates', () => {
  const result = calculateServicePricing(
    {
      price: 500,
      discountType: 'none',
      offerEnabled: false,
    },
    {
      discountPercent: 10,
      discountFlat: 50,
      discountLabel: 'Festival Offer',
      discountStartDate: '2026-11-20',
      discountEndDate: '2026-11-30',
    },
    '2026-11-26'
  );

  assert.equal(result.originalPrice, 500);
  assert.equal(result.discountAmount, 100);
  assert.equal(result.finalOfferPrice, 400);
  assert.equal(result.discountPercentage, 20);
  assert.equal(result.offerSource, 'storewide');
  assert.equal(result.isOfferActive, true);

  // Scheduled or expired storewide dates do not apply discount
  const beforeStart = calculateServicePricing(
    { price: 500, discountType: 'none', offerEnabled: false },
    {
      discountPercent: 20,
      discountFlat: 0,
      discountLabel: 'Diwali Offer',
      discountStartDate: '2026-12-01',
      discountEndDate: '2026-12-10',
    },
    '2026-11-26'
  );
  assert.equal(beforeStart.discountAmount, 0);
  assert.equal(beforeStart.finalOfferPrice, 500);
  assert.equal(beforeStart.isOfferActive, false);

  // Uncapped flat discount never makes final price negative
  const hugeFlat = calculateServicePricing(
    { price: 500, discountType: 'none', offerEnabled: false },
    {
      discountPercent: 100,
      discountFlat: 250000,
      discountLabel: 'Mega Offer',
    },
    '2026-11-26'
  );
  assert.equal(hugeFlat.discountAmount, 500);
  assert.equal(hugeFlat.finalOfferPrice, 0);
  assert.equal(hugeFlat.discountPercentage, 100);
});

test('all 53 seeded catalog services sit within ₹150–₹800 and match specified default prices', () => {
  assert.equal(SEED_SERVICES.length, 53);
  const priceById = new Map(SEED_SERVICES.map((svc) => [svc.id, svc.price]));

  for (const svc of SEED_SERVICES) {
    assert.ok(
      svc.price >= 150 && svc.price <= 800,
      `Expected ${svc.id} price ${svc.price} to be within ₹150–₹800`
    );
    const res = calculateServicePricing(svc, { discountPercent: 0, discountFlat: 0, discountLabel: '' });
    assert.equal(res.originalPrice, svc.price);
    assert.ok(res.finalOfferPrice >= 150);
    assert.ok(res.finalOfferPrice <= res.originalPrice);
  }

  assert.equal(priceById.get('instagram-reels-editing'), 150);
  assert.equal(priceById.get('whatsapp-status-story-videos'), 150);
  assert.equal(priceById.get('instagram-post'), 150);
  assert.equal(priceById.get('business-poster'), 150);
  assert.equal(priceById.get('youtube-thumbnail'), 150);
  assert.equal(priceById.get('facebook-post'), 200);
  assert.equal(priceById.get('facebook-reels-editing'), 200);
  assert.equal(priceById.get('youtube-shorts-editing'), 200);
  assert.equal(priceById.get('birthday-video-editing'), 250);
  assert.equal(priceById.get('youtube-full-videos-vlogs'), 300);
  assert.equal(priceById.get('anniversary-video-editing'), 500);
  assert.equal(priceById.get('wedding-highlights-teasers'), 800);
});

test('validateServicePricingInput treats empty discounts as 0, allows uncapped flat and 0-100%, and rejects invalid prices or reversed dates', () => {
  assert.equal(
    validateServicePricingInput({ price: '', discountType: 'none', offerEnabled: false }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({ price: 0, discountType: 'none', offerEnabled: false }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({ price: -100, discountType: 'none', offerEnabled: false }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({ price: 2_000_000, discountType: 'none', offerEnabled: false }).valid,
    false
  );
  // Empty / 0 discounts and flat discounts >= price are valid and safely clamp final price >= 0
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'fixed',
      discountValue: '',
    }).valid,
    true
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'fixed',
      discountValue: 250000,
    }).valid,
    true
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'fixed',
      discountValue: -10,
    }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'percentage',
      discountValue: 100,
    }).valid,
    true
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'percentage',
      discountValue: '',
    }).valid,
    true
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'percentage',
      discountValue: 120,
    }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'custom_price',
      customOfferPrice: 200,
    }).valid,
    true
  );
  assert.equal(
    validateServicePricingInput({
      price: 200,
      offerEnabled: true,
      discountType: 'custom_price',
      customOfferPrice: -5,
    }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({
      price: 300,
      offerEnabled: true,
      discountType: 'percentage',
      discountValue: 10,
      offerStartDate: '2026-12-10',
      offerEndDate: '2026-12-01',
    }).valid,
    false
  );
  assert.equal(
    validateServicePricingInput({
      price: 300,
      offerEnabled: true,
      discountType: 'percentage',
      discountValue: 20,
      offerStartDate: '2026-11-20',
      offerEndDate: '2026-12-20',
    }).valid,
    true
  );
  assert.equal(
    validateServicePricingInput({ price: 150, offerEnabled: false, discountType: 'none' }).valid,
    true
  );
});

test('normalizeServiceDiscountFields sanitizes invalid inputs and calculates legacy summary', () => {
  const clean = normalizeServiceDiscountFields({
    price: -50,
    discountType: 'percentage',
    discountValue: 150,
    customOfferPrice: null,
    offerEnabled: true,
    offerStartDate: 'invalid',
    offerEndDate: '2026-12-31',
  });
  assert.equal(clean.price, 0);
  assert.equal(clean.discountValue, 100);
  assert.equal(clean.offerStartDate, '');
  assert.equal(clean.offerEndDate, '2026-12-31');

  assert.deepEqual(calculatePricingSummary(250, { discountPercent: 20, discountFlat: 0 }), {
    totalPrice: 250,
    discountAmount: 50,
    finalPayable: 200,
  });
});

