import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SITE_SETTINGS } from '../data/seedCatalog.ts';
import type { SiteSettings } from '../types/design.ts';
import {
  countLockedPhotos,
  enforceLockedPhotosOnSettings,
  enforceLockedServicePhotos,
  findFirstLockedActiveSlideIndex,
  galleryLockKey,
  getLockedServicePhotoUrls,
  isPhotoLocked,
  isUrlLockedAnywhere,
  normalizeLockedPhotosMap,
  offerBannerLockKey,
  serviceLogoLockKey,
  servicePhotoLockKey,
  sliderLockKey,
  togglePhotoLockInMap,
} from './photoLockUtils.ts';

const PHOTO_A = 'https://firebasestorage.googleapis.com/v0/b/test/o/a.webp?alt=media';
const PHOTO_B = 'https://firebasestorage.googleapis.com/v0/b/test/o/b.webp?alt=media';
const PHOTO_C = 'https://firebasestorage.googleapis.com/v0/b/test/o/c.webp?alt=media';

test('togglePhotoLockInMap locks and unlocks individual photos independently', () => {
  const locked1 = togglePhotoLockInMap({}, 'brandLogo', PHOTO_A, true, '2026-12-18T10:00:00.000Z');
  assert.equal(isPhotoLocked(locked1, 'brandLogo'), true);
  assert.equal(isPhotoLocked(locked1, 'homeBanner'), false);
  assert.equal(countLockedPhotos(locked1), 1);
  assert.equal(isUrlLockedAnywhere(locked1, PHOTO_A), true);

  const locked2 = togglePhotoLockInMap(locked1, 'homeBanner', PHOTO_B, true, '2026-12-18T10:01:00.000Z');
  assert.equal(countLockedPhotos(locked2), 2);
  assert.equal(isPhotoLocked(locked2, 'brandLogo'), true);
  assert.equal(isPhotoLocked(locked2, 'homeBanner'), true);

  const unlocked1 = togglePhotoLockInMap(locked2, 'brandLogo', PHOTO_A, false);
  assert.equal(isPhotoLocked(unlocked1, 'brandLogo'), false);
  assert.equal(isPhotoLocked(unlocked1, 'homeBanner'), true);
  assert.equal(countLockedPhotos(unlocked1), 1);
});

test('togglePhotoLockInMap rejects locking an empty photo URL', () => {
  assert.throws(() => togglePhotoLockInMap({}, 'brandLogo', '', true), /empty photo slot/i);
});

test('enforceLockedPhotosOnSettings protects locked slots, category logos, slider, and gallery photos from overwrites or deletion', () => {
  const locks = {
    brandLogo: { locked: true as const, url: PHOTO_A, lockedAt: '2026-12-18T10:00:00.000Z' },
    homeBanner: { locked: true as const, url: PHOTO_B, lockedAt: '2026-12-18T10:00:00.000Z' },
    paymentQr: { locked: true as const, url: PHOTO_C, lockedAt: '2026-12-18T10:00:00.000Z' },
    'categoryLogo:cat-instagram': { locked: true as const, url: PHOTO_A, lockedAt: '2026-12-18T10:00:00.000Z' },
    [sliderLockKey('slide-1')]: { locked: true as const, url: PHOTO_B, lockedAt: '2026-12-18T10:00:00.000Z' },
    [galleryLockKey('gal-1')]: { locked: true as const, url: PHOTO_C, lockedAt: '2026-12-18T10:00:00.000Z' },
  };

  const existing: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    logoUrl: PHOTO_A,
    bannerImageUrl: PHOTO_B,
    homeBannerEnabled: true,
    paymentQrUrl: PHOTO_C,
    lockedPhotos: locks,
    sliderImages: [
      {
        id: 'slide-1',
        title: 'Locked Slide',
        subtitle: 'Stay',
        imageUrl: PHOTO_B,
        enabled: true,
        displayOrder: 1,
      },
    ],
    galleryImages: [
      {
        id: 'gal-1',
        title: 'Locked Gallery',
        category: 'Poster',
        imageUrl: PHOTO_C,
        enabled: true,
        displayOrder: 1,
      },
    ],
  };

  // Simulate another admin update attempting to overwrite/remove everything
  const staleIncoming: SiteSettings = {
    ...existing,
    logoUrl: 'https://evil.example/new-logo.png',
    bannerImageUrl: '',
    homeBannerEnabled: false,
    paymentQrUrl: 'https://evil.example/qr.png',
    categories: (existing.categories || []).map((c) =>
      c.id === 'cat-instagram' ? { ...c, logoUrl: '' } : c
    ),
    sliderImages: [],
    galleryImages: [],
  };

  const enforced = enforceLockedPhotosOnSettings(existing, staleIncoming, locks);
  assert.equal(enforced.logoUrl, PHOTO_A);
  assert.equal(enforced.bannerImageUrl, PHOTO_B);
  assert.equal(enforced.homeBannerEnabled, true);
  assert.equal(enforced.paymentQrUrl, PHOTO_C);
  assert.equal(
    enforced.categories?.find((c) => c.id === 'cat-instagram')?.logoUrl,
    PHOTO_A
  );
  assert.equal(enforced.sliderImages?.length, 1);
  assert.equal(enforced.sliderImages?.[0].imageUrl, PHOTO_B);
  assert.equal(enforced.sliderImages?.[0].enabled, true);
  assert.equal(enforced.galleryImages?.length, 1);
  assert.equal(enforced.galleryImages?.[0].imageUrl, PHOTO_C);
  assert.equal(enforced.galleryImages?.[0].enabled, true);
});

test('enforceLockedServicePhotos preserves locked service gallery photos even after reorder or deletion attempts', () => {
  const serviceId = 'svc-reels';
  const locks = togglePhotoLockInMap(
    {},
    servicePhotoLockKey(serviceId, PHOTO_A),
    PHOTO_A,
    true
  );

  // Removing unlocked PHOTO_B succeeds while locked PHOTO_A stays preserved
  const afterDeleteAttempt = enforceLockedServicePhotos(
    serviceId,
    [PHOTO_A, PHOTO_B],
    [PHOTO_C],
    locks
  );
  assert.equal(afterDeleteAttempt.includes(PHOTO_A), true);
  assert.equal(afterDeleteAttempt.includes(PHOTO_C), true);
  assert.equal(getLockedServicePhotoUrls(serviceId, [PHOTO_A, PHOTO_B], locks).length, 1);
});

test('findFirstLockedActiveSlideIndex pauses automatic rotation when any active slide is locked', () => {
  const slides = [
    { id: 's1', title: 'One', subtitle: '', imageUrl: PHOTO_A, enabled: true, displayOrder: 1 },
    { id: 's2', title: 'Two', subtitle: '', imageUrl: PHOTO_B, enabled: true, displayOrder: 2 },
  ];
  assert.equal(findFirstLockedActiveSlideIndex(slides, {}), -1);

  const locks = togglePhotoLockInMap({}, sliderLockKey('s2'), PHOTO_B, true);
  assert.equal(findFirstLockedActiveSlideIndex(slides, locks), 1);
});

test('normalizeLockedPhotosMap drops invalid entries and caps map cleanly', () => {
  const normalized = normalizeLockedPhotosMap({
    good: { locked: true, url: PHOTO_A, lockedAt: '2026-12-18T10:00:00.000Z' },
    unlockedFlag: { locked: false, url: PHOTO_B, lockedAt: '2026-12-18T10:00:00.000Z' },
    emptyUrl: { locked: true, url: '', lockedAt: '2026-12-18T10:00:00.000Z' },
    [serviceLogoLockKey('cat-yt')]: { locked: true, url: PHOTO_B, lockedAt: '2026-12-18T10:00:00.000Z' },
    [offerBannerLockKey('offer-1')]: { locked: true, url: PHOTO_C, lockedAt: '2026-12-18T10:00:00.000Z' },
  });
  assert.equal(Object.keys(normalized).length, 3);
  assert.equal(isPhotoLocked(normalized, 'good'), true);
  assert.equal(isPhotoLocked(normalized, 'unlockedFlag'), false);
  assert.equal(isPhotoLocked(normalized, 'emptyUrl'), false);
});

test('unlocking photos across all sections completely clears lock status and enables updates', () => {
  let locks = {};
  const sections = [
    { name: 'homeBanner', key: 'homeBanner', url: PHOTO_A },
    { name: 'brandLogo', key: 'brandLogo', url: PHOTO_A },
    { name: 'paymentQr', key: 'paymentQr', url: PHOTO_C },
    { name: 'categoryLogo', key: 'categoryLogo:cat-1', url: PHOTO_A },
    { name: 'servicePhoto', key: servicePhotoLockKey('svc-social', PHOTO_B), url: PHOTO_B },
    { name: 'serviceLogo', key: serviceLogoLockKey('target-wedding'), url: PHOTO_A },
    { name: 'offerBanner', key: offerBannerLockKey('offer-diwali'), url: PHOTO_C },
    { name: 'slider', key: sliderLockKey('slide-intro'), url: PHOTO_B },
    { name: 'gallery', key: galleryLockKey('gal-portfolio'), url: PHOTO_C },
  ];

  // Lock all sections
  for (const item of sections) {
    locks = togglePhotoLockInMap(locks, item.key, item.url, true);
    assert.equal(isPhotoLocked(locks, item.key), true, `Failed to lock ${item.name}`);
  }
  assert.equal(countLockedPhotos(locks), sections.length);

  // Unlock all sections one by one
  for (const item of sections) {
    locks = togglePhotoLockInMap(locks, item.key, item.url, false);
    assert.equal(isPhotoLocked(locks, item.key), false, `Failed to unlock ${item.name}`);
  }
  assert.equal(countLockedPhotos(locks), 0);
  assert.deepEqual(locks, {});
});

test('normalizeLockedPhotosMap filters inactive and isLocked:false entries before applying MAX_LOCKED_PHOTOS cap', () => {
  const raw: Record<string, unknown> = {};
  // Fill 160 inactive entries ahead of an active lock
  for (let i = 0; i < 160; i += 1) {
    raw[`inactive_${i}`] = { locked: false, url: PHOTO_A, lockedAt: '2026-12-18T10:00:00.000Z' };
  }
  raw.flaggedFalse = { locked: true, isLocked: false, url: PHOTO_B, lockedAt: '2026-12-18T10:00:00.000Z' };
  raw.activeOne = { locked: true, url: PHOTO_C, lockedAt: '2026-12-18T10:00:00.000Z' };

  const normalized = normalizeLockedPhotosMap(raw);
  assert.equal(Object.keys(normalized).length, 1);
  assert.equal(isPhotoLocked(normalized, 'activeOne'), true);
  assert.equal(isPhotoLocked(normalized, 'flaggedFalse'), false);
  assert.equal(isPhotoLocked(normalized, 'inactive_0'), false);
});

test('unlock state stays unlocked after simulated Firestore persistence and refresh roundtrip', () => {
  const initialServerDoc = {
    lockedPhotos: {
      homeBanner: { locked: true, url: PHOTO_A, lockedAt: '2026-12-18T10:00:00.000Z' },
      'slider:slide-1': { locked: true, url: PHOTO_B, lockedAt: '2026-12-18T10:00:00.000Z' },
      'categoryLogo:cat-1': { locked: true, url: PHOTO_C, lockedAt: '2026-12-18T10:00:00.000Z' },
    },
  };

  // Unlock homeBanner and slider:slide-1, keeping categoryLogo:cat-1 locked
  let updated = normalizeLockedPhotosMap(initialServerDoc.lockedPhotos);
  updated = togglePhotoLockInMap(updated, 'homeBanner', PHOTO_A, false);
  updated = togglePhotoLockInMap(updated, sliderLockKey('slide-1'), PHOTO_B, false);

  // Simulate Firestore full-map tx.update replacement + page refresh JSON roundtrip
  const reloadedFromFirestore = normalizeLockedPhotosMap(JSON.parse(JSON.stringify(updated)));
  assert.equal(isPhotoLocked(reloadedFromFirestore, 'homeBanner'), false);
  assert.equal(isPhotoLocked(reloadedFromFirestore, sliderLockKey('slide-1')), false);
  assert.equal(isPhotoLocked(reloadedFromFirestore, 'categoryLogo:cat-1'), true);
  assert.equal(countLockedPhotos(reloadedFromFirestore), 1);

  // Re-enforcing settings against reloaded locks must not resurrect unlocked homeBanner or slider
  const nextSettings = enforceLockedPhotosOnSettings(
    {
      ...DEFAULT_SITE_SETTINGS,
      bannerImageUrl: PHOTO_A,
      sliderImages: [
        { id: 'slide-1', title: 'S1', subtitle: '', imageUrl: PHOTO_B, enabled: true, displayOrder: 1 },
      ],
      lockedPhotos: reloadedFromFirestore,
    },
    {
      ...DEFAULT_SITE_SETTINGS,
      bannerImageUrl: '',
      sliderImages: [],
      lockedPhotos: reloadedFromFirestore,
    },
    reloadedFromFirestore
  );
  assert.equal(nextSettings.bannerImageUrl, '');
  assert.equal(nextSettings.sliderImages?.length, 0);
});

test('unlocking dynamic category logo keys works idempotently and survives payload serialization', () => {
  const catLockKey = 'categoryLogo:cat-shooting-service-vmkr';
  const catPhoto = '/media/categories/1795927329868-a740438ec922.jpg';

  const locked = togglePhotoLockInMap(
    { brandLogo: { locked: true, url: PHOTO_A, lockedAt: '2026-12-20T18:40:00.000Z' } },
    catLockKey,
    catPhoto,
    true,
    '2026-12-20T18:40:34.205Z'
  );
  assert.equal(isPhotoLocked(locked, catLockKey), true);
  assert.equal(isPhotoLocked(locked, 'brandLogo'), true);

  const unlocked = togglePhotoLockInMap(locked, catLockKey, catPhoto, false);
  assert.equal(isPhotoLocked(unlocked, catLockKey), false);
  assert.equal(isPhotoLocked(unlocked, 'brandLogo'), true);
  assert.equal(countLockedPhotos(unlocked), 1);

  // Unlocking an already-unlocked key remains a safe, non-throwing no-op
  const unlockedAgain = togglePhotoLockInMap(unlocked, catLockKey, catPhoto, false);
  assert.deepEqual(unlockedAgain, unlocked);
});

test('enforceLockedPhotosOnSettings protects locked splashLogo from overwrites and restore default attempts', () => {
  const lockedSplashUrl = 'https://firebasestorage.googleapis.com/v0/b/test/o/splash.png?alt=media';
  const locks = togglePhotoLockInMap({}, 'splashLogo', lockedSplashUrl, true);
  const existing: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    splashLogoUrl: lockedSplashUrl,
    lockedPhotos: locks,
  };
  const overwriteAttempt: SiteSettings = {
    ...existing,
    splashLogoUrl: 'https://evil.example/other.png',
  };
  const clearAttempt: SiteSettings = {
    ...existing,
    splashLogoUrl: '',
  };

  assert.equal(
    enforceLockedPhotosOnSettings(existing, overwriteAttempt, locks).splashLogoUrl,
    lockedSplashUrl
  );
  assert.equal(
    enforceLockedPhotosOnSettings(existing, clearAttempt, locks).splashLogoUrl,
    lockedSplashUrl
  );

  // Once unlocked, updates succeed cleanly
  const unlockedLocks = togglePhotoLockInMap(locks, 'splashLogo', lockedSplashUrl, false);
  assert.equal(
    enforceLockedPhotosOnSettings(existing, clearAttempt, unlockedLocks).splashLogoUrl,
    ''
  );
});


