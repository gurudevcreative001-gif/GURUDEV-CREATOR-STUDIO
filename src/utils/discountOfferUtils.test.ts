import test from 'node:test';
import assert from 'node:assert/strict';
import type { DiscountRule, PromotionalOffer, ServiceItem } from '../types/design.ts';
import {
  describeDiscountScope,
  filterActivePromotionalOffers,
  normalizeDiscountRule,
  normalizePromotionalOffer,
  resolveRuleScheduleStatus,
  validateDiscountRuleInput,
  validatePromotionalOfferInput,
} from './discountOfferUtils.ts';
import { calculateServicePricing } from './pricing.ts';

const baseService: ServiceItem = {
  id: 'anniversary-video-editing',
  serviceId: 'anniversary-video-editing',
  name: 'Anniversary Video Editing',
  categoryId: 'cat-video-editing',
  category: 'Video Editing Services',
  price: 500,
  description: 'Custom editing',
  imageUrl: '',
  enabled: true,
  displayOrder: 1,
  turnaround: '24 hrs',
  deliverables: ['HD MP4'],
  discountType: 'none',
  discountValue: 0,
  offerEnabled: false,
};

test('DiscountRule percentage 20% on ₹500 yields ₹400 final price', () => {
  const rules: DiscountRule[] = [
    normalizeDiscountRule({
      id: 'disc-festive-20',
      name: 'Festive 20%',
      discountType: 'percentage',
      discountValue: 20,
      scope: 'all',
      startDate: '2026-11-01',
      expiryDate: '2026-12-31',
      minOrderAmount: 0,
      enabled: true,
    }),
  ];

  const pricing = calculateServicePricing(baseService, undefined, '2026-11-26', rules);
  assert.equal(pricing.originalPrice, 500);
  assert.equal(pricing.discountAmount, 100);
  assert.equal(pricing.finalOfferPrice, 400);
  assert.equal(pricing.discountPercentage, 20);
  assert.equal(pricing.offerSource, 'discount_rule');
  assert.equal(pricing.appliedDiscountId, 'disc-festive-20');
  assert.equal(pricing.appliedDiscountName, 'Festive 20%');
});

test('DiscountRule fixed ₹100 on ₹500 yields ₹400 final price', () => {
  const rules: DiscountRule[] = [
    normalizeDiscountRule({
      id: 'disc-flat-100',
      name: 'Flat 100 Off',
      discountType: 'fixed',
      discountValue: 100,
      scope: 'category',
      categoryId: 'cat-video-editing',
      startDate: '2026-11-01',
      expiryDate: '2026-12-31',
      minOrderAmount: 200,
      enabled: true,
    }),
  ];

  const pricing = calculateServicePricing(baseService, undefined, '2026-11-26', rules);
  assert.equal(pricing.originalPrice, 500);
  assert.equal(pricing.discountAmount, 100);
  assert.equal(pricing.finalOfferPrice, 400);
  assert.equal(pricing.offerSource, 'discount_rule');
});

test('DiscountRule respects minimumOrderAmount, startDate, expiryDate, enabled flag, and scope isolation', () => {
  const rules: DiscountRule[] = [
    // Disabled rule
    normalizeDiscountRule({
      id: 'r-disabled',
      name: 'Disabled 50%',
      discountType: 'percentage',
      discountValue: 50,
      scope: 'all',
      enabled: false,
    }),
    // Expired rule
    normalizeDiscountRule({
      id: 'r-expired',
      name: 'Expired 40%',
      discountType: 'percentage',
      discountValue: 40,
      scope: 'all',
      startDate: '2026-10-01',
      expiryDate: '2026-11-20',
      enabled: true,
    }),
    // Scheduled future rule
    normalizeDiscountRule({
      id: 'r-scheduled',
      name: 'Future 30%',
      discountType: 'percentage',
      discountValue: 30,
      scope: 'all',
      startDate: '2026-12-01',
      expiryDate: '2026-12-31',
      enabled: true,
    }),
    // High min order amount (> ₹500)
    normalizeDiscountRule({
      id: 'r-high-min',
      name: 'Big Order ₹150',
      discountType: 'fixed',
      discountValue: 150,
      scope: 'all',
      minOrderAmount: 600,
      enabled: true,
    }),
    // Other category rule
    normalizeDiscountRule({
      id: 'r-other-cat',
      name: 'Instagram Only 25%',
      discountType: 'percentage',
      discountValue: 25,
      scope: 'category',
      categoryId: 'cat-instagram',
      enabled: true,
    }),
  ];

  const pricing = calculateServicePricing(baseService, undefined, '2026-11-26', rules);
  assert.equal(pricing.discountAmount, 0);
  assert.equal(pricing.finalOfferPrice, 500);
  assert.equal(pricing.isOfferActive, false);
});

test('Never double-discounts when multiple DiscountRules and storewide deals coexist', () => {
  const rules: DiscountRule[] = [
    normalizeDiscountRule({
      id: 'r-all-10',
      name: 'All 10%',
      discountType: 'percentage',
      discountValue: 10,
      scope: 'all',
      enabled: true,
    }),
    normalizeDiscountRule({
      id: 'r-cat-20',
      name: 'Category 20%',
      discountType: 'percentage',
      discountValue: 20,
      scope: 'category',
      categoryId: 'cat-video-editing',
      enabled: true,
    }),
    normalizeDiscountRule({
      id: 'r-svc-150',
      name: 'Specific Service ₹150 Off',
      discountType: 'fixed',
      discountValue: 150,
      scope: 'service',
      serviceId: 'anniversary-video-editing',
      enabled: true,
    }),
  ];

  // Specific service rule takes priority cleanly (₹500 - ₹150 = ₹350, NOT combined with 20% or 10% or storewide)
  const svcPriority = calculateServicePricing(
    baseService,
    { discountPercent: 10, discountFlat: 50, discountLabel: 'Store' },
    '2026-11-26',
    rules
  );
  assert.equal(svcPriority.discountAmount, 150);
  assert.equal(svcPriority.finalOfferPrice, 350);
  assert.equal(svcPriority.appliedDiscountId, 'r-svc-150');

  // Without service rule, category rule applies alone (₹500 - 20% = ₹400, NOT stacked with all 10% or storewide)
  const catPriority = calculateServicePricing(
    baseService,
    { discountPercent: 10, discountFlat: 50, discountLabel: 'Store' },
    '2026-11-26',
    rules.filter((r) => r.scope !== 'service')
  );
  assert.equal(catPriority.discountAmount, 100);
  assert.equal(catPriority.finalOfferPrice, 400);
  assert.equal(catPriority.appliedDiscountId, 'r-cat-20');
});

test('filterActivePromotionalOffers hides expired, scheduled, and disabled offers automatically', () => {
  const offers: PromotionalOffer[] = [
    normalizePromotionalOffer({
      id: 'offer-live',
      title: 'Diwali Mega Sale',
      description: 'Flat 20% off all designs',
      bannerUrl: 'https://example.com/banner.webp',
      startDate: '2026-11-01',
      expiryDate: '2026-11-30',
      enabled: true,
    }),
    normalizePromotionalOffer({
      id: 'offer-expired',
      title: 'Navratri Sale',
      description: 'Ended',
      startDate: '2026-10-01',
      expiryDate: '2026-10-25',
      enabled: true,
    }),
    normalizePromotionalOffer({
      id: 'offer-disabled',
      title: 'Draft Offer',
      description: 'Not live',
      enabled: false,
    }),
    normalizePromotionalOffer({
      id: 'offer-future',
      title: 'New Year Offer',
      description: 'Upcoming',
      startDate: '2026-12-25',
      expiryDate: '2027-01-05',
      enabled: true,
    }),
  ];

  const activeToday = filterActivePromotionalOffers(offers, '2026-11-26');
  assert.equal(activeToday.length, 1);
  assert.equal(activeToday[0].id, 'offer-live');

  // Automatically expires the day after expiryDate
  const afterExpiry = filterActivePromotionalOffers(offers, '2026-12-01');
  assert.equal(afterExpiry.length, 0);

  assert.equal(
    resolveRuleScheduleStatus(true, '2026-11-01', '2026-11-30', '2026-12-01'),
    'expired'
  );
});

test('validateDiscountRuleInput & validatePromotionalOfferInput enforce valid ranges and dates', () => {
  assert.equal(
    validateDiscountRuleInput({
      name: 'Diwali 20%',
      discountType: 'percentage',
      discountValue: 20,
      scope: 'all',
      startDate: '2026-11-01',
      expiryDate: '2026-11-30',
      minOrderAmount: 0,
    }).valid,
    true
  );

  assert.equal(
    validateDiscountRuleInput({
      name: 'Bad Scope',
      discountType: 'fixed',
      discountValue: 100,
      scope: 'category',
      categoryId: '',
    }).valid,
    false
  );

  assert.equal(
    validateDiscountRuleInput({
      name: 'Bad Dates',
      discountType: 'percentage',
      discountValue: 15,
      scope: 'all',
      startDate: '2026-12-10',
      expiryDate: '2026-12-01',
    }).valid,
    false
  );

  assert.equal(
    validateDiscountRuleInput({
      name: 'Over 100%',
      discountType: 'percentage',
      discountValue: 110,
      scope: 'all',
    }).valid,
    false
  );

  assert.equal(
    validatePromotionalOfferInput({
      title: 'Festive Banner',
      description: 'Save big',
      startDate: '2026-11-10',
      expiryDate: '2026-11-01',
    }).valid,
    false
  );

  assert.equal(
    describeDiscountScope(
      { scope: 'all', categoryId: '', serviceId: '' },
      [],
      []
    ),
    'All Services'
  );
});
