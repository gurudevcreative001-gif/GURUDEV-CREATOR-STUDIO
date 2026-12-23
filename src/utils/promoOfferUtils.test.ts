import test from 'node:test';
import assert from 'node:assert/strict';
import type { PromotionalOffer } from '../types/design.ts';
import {
  applyPromoOfferToPayable,
  filterCustomerVisiblePromoOffers,
  findActiveOfferByPromoCode,
  findOfferById,
  formatOfferValidityLabel,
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

  const noPromoDecimal = applyPromoOfferToPayable(337.5, null);
  assert.equal(noPromoDecimal.promoDiscount, 0);
  assert.equal(noPromoDecimal.finalAmount, 337.5);

  const promoDecimal = applyPromoOfferToPayable(337.5, { discountPercent: 10, discountAmount: 0 });
  assert.equal(promoDecimal.promoDiscount, 33.75);
  assert.equal(promoDecimal.finalAmount, 303.75);
});

test('normalizePromoOffer handles legacy Firestore field names, status flags, and Timestamp dates', () => {
  const legacyActive = normalizePromoOffer(
    {
      offerTitle: 'Navratri Special',
      offerDescription: 'Flat 30% off reels editing',
      discountPercentage: 30,
      imageUrl: 'https://cdn.example.com/navratri.webp',
      code: 'nav30',
      status: 'active',
      isLive: true,
      validFrom: { seconds: Math.floor(Date.parse('2026-10-10T06:00:00Z') / 1000) },
      endDate: { toDate: () => new Date('2026-10-25T10:00:00Z') },
    },
    'legacy_doc_1'
  );

  assert.equal(legacyActive.id, 'legacy_doc_1');
  assert.equal(legacyActive.title, 'Navratri Special');
  assert.equal(legacyActive.description, 'Flat 30% off reels editing');
  assert.equal(legacyActive.discountPercent, 30);
  assert.equal(legacyActive.bannerUrl, 'https://cdn.example.com/navratri.webp');
  assert.equal(legacyActive.promoCode, 'NAV30');
  assert.equal(legacyActive.enabled, true);
  assert.equal(legacyActive.startDate, '2026-10-10');
  assert.equal(legacyActive.expiryDate, '2026-10-25');
  assert.equal(getPromoOfferScheduleStatus(legacyActive, '2026-10-15'), 'active');
  assert.equal(formatOfferValidityLabel(legacyActive), '2026-10-10 – 2026-10-25');

  // Legacy disabled/inactive statuses must NOT appear as active
  const legacyInactiveStatus = normalizePromoOffer({ title: 'Off 1', status: 'inactive' }, 'off_1');
  const legacyIsLiveFalse = normalizePromoOffer({ title: 'Off 2', isLive: false }, 'off_2');
  const legacyIsActiveFalse = normalizePromoOffer({ title: 'Off 3', isActive: false }, 'off_3');
  assert.equal(legacyInactiveStatus.enabled, false);
  assert.equal(legacyIsLiveFalse.enabled, false);
  assert.equal(legacyIsActiveFalse.enabled, false);

  const visible = filterCustomerVisiblePromoOffers(
    [legacyActive, legacyInactiveStatus, legacyIsLiveFalse, legacyIsActiveFalse],
    '2026-10-15'
  );
  assert.deepEqual(
    visible.map((o) => o.id),
    ['legacy_doc_1']
  );

  assert.equal(findOfferById(visible, 'legacy_doc_1')?.title, 'Navratri Special');
  assert.equal(findOfferById(visible, 'missing'), null);
});

test('formatOfferValidityLabel handles all combinations cleanly', () => {
  assert.equal(
    formatOfferValidityLabel({ startDate: '2026-12-01', expiryDate: '2026-12-31' }),
    '2026-12-01 – 2026-12-31'
  );
  assert.equal(
    formatOfferValidityLabel({ startDate: '', expiryDate: '2026-12-31' }),
    'Valid till 2026-12-31'
  );
  assert.equal(
    formatOfferValidityLabel({ startDate: '2026-12-01', expiryDate: '' }),
    'From 2026-12-01'
  );
  assert.equal(
    formatOfferValidityLabel({ startDate: '', expiryDate: '' }),
    'Limited Time Offer'
  );
});

