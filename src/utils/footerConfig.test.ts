import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOOTER_BRAND_COPY,
  FOOTER_IMPORTANT_LINKS,
  FOOTER_POLICY_LINKS,
  FOOTER_SHOP_LINKS,
  FOOTER_SOCIAL_LINKS,
  createInitialFooterAccordionState,
  toggleFooterAccordionSection,
} from './footerConfig';

test('FOOTER_BRAND_COPY and FOOTER_SOCIAL_LINKS match exact required URLs and copy', () => {
  assert.equal(FOOTER_BRAND_COPY.name, 'gurudev_designs');
  assert.equal(FOOTER_BRAND_COPY.tagline, 'Your Creative Design Partner');
  assert.equal(FOOTER_BRAND_COPY.description, 'Creative Designs | Video Editing | Quality Work');
  assert.equal(FOOTER_BRAND_COPY.copyright, '© 2026 gurudev_designs. All Rights Reserved.');

  assert.deepEqual(
    FOOTER_SOCIAL_LINKS.map((s) => s.url),
    [
      'https://www.instagram.com/gurudev_designs?hvrq=MWptcWhvaTNiOGpnMA==',
      'https://www.youtube.com/@gurudevstudio.official',
      'https://wa.me/916353894486',
    ]
  );
});

test('Footer navigation sections cover all required links and valid routes', () => {
  assert.deepEqual(
    FOOTER_SHOP_LINKS.map((l) => l.label),
    ['New Arrivals', 'Special Offers', 'All Services', 'Create Order']
  );
  assert.deepEqual(
    FOOTER_IMPORTANT_LINKS.map((l) => l.label),
    ['Home', 'Categories', 'My Orders', 'Live Order Tracking', 'About Us']
  );
  assert.deepEqual(
    FOOTER_POLICY_LINKS.map((l) => l.label),
    [
      'Privacy Policy',
      'Terms & Conditions',
      'Refund & Cancellation Policy',
      'Shipping / Delivery Policy',
    ]
  );
});

test('Mobile footer accordion starts collapsed and toggles independently per section', () => {
  const initial = createInitialFooterAccordionState();
  assert.deepEqual(initial, {
    shop: false,
    important: false,
    policies: false,
    contact: false,
  });

  const openedShop = toggleFooterAccordionSection(initial, 'shop');
  assert.equal(openedShop.shop, true);
  assert.equal(openedShop.policies, false);

  const closedShop = toggleFooterAccordionSection(openedShop, 'shop');
  assert.equal(closedShop.shop, false);
});
