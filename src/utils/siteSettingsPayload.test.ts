import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE_SETTINGS } from '../data/seedCatalog.ts';
import { buildSiteSettingsFirestorePayload } from '../services/siteSettingsPayload.ts';
import type { SiteSettings } from '../types/design.ts';

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  'brandName',
  'logoUrl',
  'splashLogoUrl',
  'splashScreenSettings',
  'ownerName',
  'ownerEmail',
  'ownerProfilePhotoUrl',
  'mediaBackups',
  'lockedPhotos',
  'whatsappNumber',
  'whatsappCommunityEnabled',
  'whatsappCommunityUrl',
  'whatsappCommunityMarqueeText',
  'instagramUrl',
  'contactEmail',
  'contactPhone',
  'contactAddress',
  'websiteDescription',
  'paymentQrUrl',
  'upiId',
  'razorpayEnabled',
  'razorpayKeyId',
  'razorpayMerchantName',
  'codEnabled',
  'addFundsEnabled',
  'addFundsMinAmount',
  'addFundsMaxAmount',
  'discountPercent',
  'discountFlat',
  'discountLabel',
  'discountStartDate',
  'discountEndDate',
  'bannerTitle',
  'bannerSubtitle',
  'bannerImageUrl',
  'homeBannerEnabled',
  'homeBannerFit',
  'homeBannerPosition',
  'homeBannerHeading',
  'homeBannerSubheading',
  'homeBannerLinkUrl',
  'sliderImages',
  'galleryImages',
  'sectionPhotos',
  'categories',
  'logoEditorSettings',
  'servicePackages',
  'videoEditingSeeded',
  'defaultPricesSeeded',
  'headerOfferButtonEnabled',
  'fontSettings',
  'aiDesignTheme',
  'previousAiDesignTheme',
  'iconBackgroundSettings',
  'menuVisibility',
]);

const REQUIRED_TOP_LEVEL_KEYS = [
  'brandName',
  'logoUrl',
  'whatsappNumber',
  'instagramUrl',
  'contactEmail',
  'contactPhone',
  'contactAddress',
  'websiteDescription',
  'paymentQrUrl',
  'upiId',
  'bannerTitle',
  'bannerSubtitle',
  'bannerImageUrl',
  'menuVisibility',
];

const ALLOWED_MENU_KEYS = new Set([
  'home',
  'allServices',
  'orders',
  'addFunds',
  'about',
  'contact',
  'whatsapp',
  'paymentInfo',
  'terms',
  'privacy',
  'refund',
  'admin',
  'socialMedia',
  'business',
  'invitation',
  'shraddhanjali',
  'festival',
  'special',
]);

const ALLOWED_CATEGORY_ICONS = new Set([
  'instagram',
  'facebook',
  'youtube',
  'whatsapp',
  'design',
  'custom',
  'video',
  'photo',
  'graphic',
]);

test('buildSiteSettingsFirestorePayload satisfies every firestore.rules isValidSiteSettings invariant on defaults', () => {
  const payload = buildSiteSettingsFirestorePayload(DEFAULT_SITE_SETTINGS);

  for (const reqKey of REQUIRED_TOP_LEVEL_KEYS) {
    assert.ok(reqKey in payload, `Missing required key ${reqKey}`);
  }
  for (const key of Object.keys(payload)) {
    assert.ok(ALLOWED_TOP_LEVEL_KEYS.has(key), `Unexpected key ${key}`);
  }

  assert.ok(payload.brandName.length >= 1 && payload.brandName.length <= 80);
  assert.ok(payload.whatsappNumber.length >= 8 && payload.whatsappNumber.length <= 20);
  assert.ok(payload.websiteDescription.length >= 1 && payload.websiteDescription.length <= 600);
  assert.ok(payload.bannerTitle.length >= 1 && payload.bannerTitle.length <= 120);
  assert.ok(payload.bannerSubtitle.length >= 1 && payload.bannerSubtitle.length <= 200);
  assert.ok(payload.categories.length >= 1 && payload.categories.length <= 10);

  const cat0 = payload.categories[0];
  assert.ok(cat0.id.length >= 1 && cat0.id.length <= 80);
  assert.ok(cat0.name.length >= 1 && cat0.name.length <= 80);
  assert.ok(cat0.description.length <= 300);
  assert.ok(ALLOWED_CATEGORY_ICONS.has(cat0.iconKey || 'design'));

  assert.ok(payload.logoEditorSettings);
  assert.equal(Object.keys(payload.logoEditorSettings).length, 7);
  assert.ok(
    payload.logoEditorSettings.defaultSizePercent >= 5 &&
      payload.logoEditorSettings.defaultSizePercent <= 80
  );

  for (const menuKey of Object.keys(payload.menuVisibility)) {
    assert.ok(ALLOWED_MENU_KEYS.has(menuKey), `Unexpected menuVisibility key ${menuKey}`);
  }

  assert.ok(payload.splashScreenSettings);
  assert.equal(typeof payload.splashScreenSettings.enabled, 'boolean');
  assert.equal(typeof payload.splashScreenSettings.logoUrl, 'string');
  assert.ok(
    payload.splashScreenSettings.durationSeconds >= 0.5 &&
      payload.splashScreenSettings.durationSeconds <= 6
  );
  assert.equal('backgroundGradient' in payload.splashScreenSettings, false);
  assert.equal('tagline' in payload.splashScreenSettings, false);
  for (const [k, v] of Object.entries(payload.splashScreenSettings)) {
    assert.notEqual(v, undefined, `splashScreenSettings.${k} must never be undefined`);
  }
});

test('buildSiteSettingsFirestorePayload heals blank/whitespace/oversized/ghost inputs so writes never fail rules', () => {
  const dirty = {
    brandName: '   ',
    whatsappNumber: '123',
    websiteDescription: '',
    bannerTitle: '   ',
    bannerSubtitle: '',
    discountPercent: 999,
    discountFlat: -50,
    ownerProfilePhotoUrl: `data:image/png;base64,${'A'.repeat(2500)}`,
    ghostAdminBackdoor: true,
    mediaBackups: Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`slot_${i}`, `https://cdn.example.com/${i}.png`])
    ),
    sliderImages: [
      {
        id: '   ',
        title: 'Hero',
        subtitle: 'Sub',
        imageUrl: 'https://cdn.example.com/slide.webp',
        linkUrl: '#services',
        enabled: true,
        displayOrder: Number.NaN,
        extraGhost: 'nope',
      },
    ],
    galleryImages: [
      {
        id: '   ',
        title: '   ',
        category: '',
        imageUrl: 'https://cdn.example.com/gal.webp',
        enabled: true,
        displayOrder: Number.NaN,
        extraGhost: 'nope',
      },
    ],
    categories: [
      {
        id: '   ',
        name: '   ',
        description: 'D'.repeat(450),
        imageUrl: '',
        logoUrl: '',
        iconKey: 'custom',
        enabled: true,
        displayOrder: 500,
      },
    ],
    menuVisibility: {
      ...DEFAULT_SITE_SETTINGS.menuVisibility,
      unknownGhostMenu: true,
    } as unknown as SiteSettings['menuVisibility'],
  } as unknown as Partial<SiteSettings>;

  const payload = buildSiteSettingsFirestorePayload(dirty);

  assert.equal(payload.brandName, DEFAULT_SITE_SETTINGS.brandName);
  assert.equal(payload.whatsappNumber, DEFAULT_SITE_SETTINGS.whatsappNumber);
  assert.equal(payload.websiteDescription, DEFAULT_SITE_SETTINGS.websiteDescription);
  assert.equal(payload.bannerTitle, DEFAULT_SITE_SETTINGS.bannerTitle);
  assert.equal(payload.bannerSubtitle, DEFAULT_SITE_SETTINGS.bannerSubtitle);
  assert.equal(payload.discountPercent, 100);
  assert.equal(payload.discountFlat, 0);
  assert.equal(payload.ownerProfilePhotoUrl, '');
  assert.equal('ghostAdminBackdoor' in payload, false);
  assert.ok(Object.keys(payload.mediaBackups).length <= 30);

  assert.equal(payload.sliderImages[0].id, 'slide_1');
  assert.equal(payload.sliderImages[0].displayOrder, 1);
  assert.equal('extraGhost' in payload.sliderImages[0], false);

  assert.equal(payload.galleryImages[0].id, 'gal_1');
  assert.equal(payload.galleryImages[0].title, 'Studio Design');
  assert.equal('extraGhost' in payload.galleryImages[0], false);

  assert.equal(payload.categories[0].id, 'cat-1');
  assert.equal(payload.categories[0].name, 'Category 1');
  assert.equal(payload.categories[0].description.length, 300);
  assert.equal(payload.categories[0].displayOrder, 100);

  assert.equal('unknownGhostMenu' in payload.menuVisibility, false);
  assert.equal(payload.codEnabled, true);

  const codOffPayload = buildSiteSettingsFirestorePayload({
    codEnabled: false,
    headerOfferButtonEnabled: false,
    whatsappCommunityEnabled: false,
    whatsappCommunityMarqueeText: '  Custom Festive Ticker  ',
  });
  assert.equal(codOffPayload.codEnabled, false);
  assert.equal(codOffPayload.headerOfferButtonEnabled, false);
  assert.equal(codOffPayload.whatsappCommunityEnabled, false);
  assert.equal(codOffPayload.whatsappCommunityMarqueeText, 'Custom Festive Ticker');

  const packagesPayload = buildSiteSettingsFirestorePayload({
    servicePackages: {
      'reel-editing': [
        {
          id: 'qty-5k',
          name: '5k Reel Views : Good Quality',
          price: 5.16,
          discountEnabled: true,
          discountPercent: 4,
          enabled: true,
          displayOrder: 0,
        },
      ],
    },
  });
  assert.equal(packagesPayload.servicePackages?.['reel-editing']?.[0]?.price, 5.16);
  assert.equal(packagesPayload.servicePackages?.['reel-editing']?.[0]?.discountPercent, 4);

  const splashDirtyPayload = buildSiteSettingsFirestorePayload({
    splashScreenSettings: {
      enabled: false,
      logoUrl: 'https://cdn.example.com/splash.png?v=123',
      durationSeconds: 99,
      backgroundColor: '   ',
      backgroundGradient: '   ',
      logoSize: 'xl',
      glowEffect: false,
      showBrandName: true,
      tagline: '   ',
    },
  });
  assert.equal(splashDirtyPayload.splashScreenSettings?.enabled, false);
  assert.equal(
    splashDirtyPayload.splashScreenSettings?.logoUrl,
    'https://cdn.example.com/splash.png?v=123'
  );
  assert.equal(splashDirtyPayload.splashScreenSettings?.durationSeconds, 6);
  assert.equal(splashDirtyPayload.splashScreenSettings?.backgroundColor, '#0B0F19');
  assert.equal(splashDirtyPayload.splashScreenSettings?.logoSize, 'xl');
  assert.equal(splashDirtyPayload.splashScreenSettings?.glowEffect, false);
  assert.equal(splashDirtyPayload.splashScreenSettings?.showBrandName, true);
  assert.equal(
    'backgroundGradient' in (splashDirtyPayload.splashScreenSettings || {}),
    false
  );
  assert.equal('tagline' in (splashDirtyPayload.splashScreenSettings || {}), false);
});
