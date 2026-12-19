import test from 'node:test';
import assert from 'node:assert/strict';
import type { PromotionalOffer } from '../types/design.ts';
import {
  applyPromoOfferToPayable,
  filterCustomerVisiblePromoOffers,
  findActiveOfferByPromoCode,
  formatPromoDiscountBadge,
  getPromoOfferScheduleStatus,
  normalizePromoOffer,
  sanitizePromoCode,
  validatePromoOfferDraft,
} from './promoOfferUtils.ts';

test('normalizePromoOffer sanitizes fields and preserves discount metrics without overwriting older IDs', () => {
  const offerA = normalizePromoOffer({
    id: 'offer_festive_2026',
    title: 'Diwali Mega Sale',
    description: 'Flat 25% off on all Instagram & YouTube banners',
    discountPercent: 25,
    discountAmount: 100,
    promoCode: ' diwali 25! ',
    startDate: '2026-10-01',
    expiryDate: '2026-10-31',
    enabled: true,
  });

  assert.equal(offerA.id, 'offer_festive_2026');
  assert.equal(offerA.discountPercent, 25);
  assert.equal(offerA.discountAmount, 100);
  assert.equal(offerA.promoCode, 'DIWALI25');
  assert.equal(offerA.enabled, true);
});

test('filterCustomerVisiblePromoOffers hides inactive, expired, and future-scheduled offers while retaining multiple active offers', () => {
  const offers: PromotionalOffer[] = [
    normalizePromoOffer({
      id: 'offer_1',
      title: 'Active Diwali Offer',
      discountPercent: 20,
      startDate: '2026-10-10',
      expiryDate: '2026-10-25',
      enabled: true,
      createdAt: 1000,
    }),
    normalizePromoOffer({
      id: 'offer_2',
      title: 'Active Second Offer',
      discountAmount: 150,
      promoCode: 'SAVE150',
      startDate: '',
      expiryDate: '',
      enabled: true,
      createdAt: 2000,
    }),
    normalizePromoOffer({
      id: 'offer_inactive',
      title: 'Disabled Offer',
      discountPercent: 50,
      enabled: false,
      createdAt: 3000,
    }),
    normalizePromoOffer({
      id: 'offer_expired',
      title: 'Expired Offer',
      discountPercent: 30,
      startDate: '2026-09-01',
      expiryDate: '2026-10-09',
      enabled: true,
      createdAt: 4000,
    }),
    normalizePromoOffer({
      id: 'offer_future',
      title: 'Upcoming Offer',
      discountPercent: 40,
      startDate: '2026-11-01',
      expiryDate: '2026-11-15',
      enabled: true,
      createdAt: 5000,
    }),
  ];

  assert.equal(getPromoOfferScheduleStatus(offers[0], '2026-10-15'), 'active');
  assert.equal(getPromoOfferScheduleStatus(offers[2], '2026-10-15'), 'inactive');
  assert.equal(getPromoOfferScheduleStatus(offers[3], '2026-10-15'), 'expired');
  assert.equal(getPromoOfferScheduleStatus(offers[4], '2026-10-15'), 'scheduled');

  const visible = filterCustomerVisiblePromoOffers(offers, '2026-10-15');
  assert.deepEqual(
    visible.map((o) => o.id),
    ['offer_2', 'offer_1']
  );
});

test('validatePromoOfferDraft validates title, percentage range, amount, and expiry >= start date', () => {
  assert.equal(validatePromoOfferDraft({ title: 'A' }).valid, false);
  assert.equal(validatePromoOfferDraft({ title: 'Offer', discountPercent: 120 }).valid, false);
  assert.equal(validatePromoOfferDraft({ title: 'Offer', discountAmount: -50 }).valid, false);
  assert.equal(
    validatePromoOfferDraft({
      title: 'Offer',
      startDate: '2026-12-10',
      expiryDate: '2026-12-01',
    }).valid,
    false
  );
  assert.equal(
    validatePromoOfferDraft({
      title: 'Festival Offer',
      discountPercent: 30,
      discountAmount: 50,
      promoCode: 'FEST30',
      startDate: '2026-12-01',
      expiryDate: '2026-12-31',
    }).valid,
    true
  );
});

test('formatPromoDiscountBadge, findActiveOfferByPromoCode, and applyPromoOfferToPayable work accurately', () => {
  assert.equal(formatPromoDiscountBadge({ discountPercent: 25, discountAmount: 0 }), '25% OFF');
  assert.equal(formatPromoDiscountBadge({ discountPercent: 0, discountAmount: 200 }), '₹200 OFF');
  assert.equal(formatPromoDiscountBadge({ discountPercent: 10, discountAmount: 50 }), '10% + ₹50 OFF');
  assert.equal(formatPromoDiscountBadge({ discountPercent: 0, discountAmount: 0 }), 'SPECIAL OFFER');
  assert.equal(sanitizePromoCode('  navratri-20 '), 'NAVRATRI-20');

  const activeOffer = normalizePromoOffer({
    id: 'offer_code_1',
    title: 'VIP Promo',
    discountPercent: 20,
    discountAmount: 50,
    promoCode: 'VIP20',
    startDate: '2026-10-01',
    expiryDate: '2026-10-31',
    enabled: true,
  });
  const expiredOffer = normalizePromoOffer({
    id: 'offer_code_expired',
    title: 'Old Promo',
    discountPercent: 50,
    promoCode: 'OLD50',
    expiryDate: '2026-09-30',
    enabled: true,
  });

  assert.equal(
    findActiveOfferByPromoCode([activeOffer, expiredOffer], 'vip20', '2026-10-15')?.id,
    'offer_code_1'
  );
  assert.equal(
    findActiveOfferByPromoCode([activeOffer, expiredOffer], 'OLD50', '2026-10-15'),
    null
  );

  const calc = applyPromoOfferToPayable(500, activeOffer);
  assert.equal(calc.promoDiscount, 150); // 20% of 500 (100) + 50
  assert.equal(calc.finalAmount, 350);
});
