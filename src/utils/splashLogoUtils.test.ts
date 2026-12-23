import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SPLASH_LOGO_URL,
  SPLASH_LOGO_LOCK_KEY,
  canModifySplashLogo,
  isSplashLogoLocked,
  resolveSplashLogoUrl,
} from './splashLogoUtils.ts';

const CUSTOM_SPLASH = 'https://firebasestorage.googleapis.com/v0/b/test/o/custom-splash.png?alt=media';
const BRAND_LOGO = 'https://firebasestorage.googleapis.com/v0/b/test/o/brand.png?alt=media';
const CACHED_SPLASH = 'https://firebasestorage.googleapis.com/v0/b/test/o/cached-splash.png?alt=media';

test('resolveSplashLogoUrl prioritizes locked logo, then custom splashLogoUrl, then cache before hydration, then brand logo, then default', () => {
  // Locked logo always wins
  assert.equal(
    resolveSplashLogoUrl(
      {
        splashLogoUrl: '',
        logoUrl: BRAND_LOGO,
        lockedPhotos: {
          [SPLASH_LOGO_LOCK_KEY]: {
            locked: true,
            url: CUSTOM_SPLASH,
            lockedAt: '2026-12-21T00:00:00.000Z',
          },
        },
      },
      CACHED_SPLASH
    ),
    CUSTOM_SPLASH
  );

  // Explicit custom splashLogoUrl wins over brand logo and cache
  assert.equal(
    resolveSplashLogoUrl({ splashLogoUrl: CUSTOM_SPLASH, logoUrl: BRAND_LOGO }, CACHED_SPLASH),
    CUSTOM_SPLASH
  );

  // Before Firestore hydrates (splashLogoUrl is undefined), cached PWA logo shows instantly
  assert.equal(
    resolveSplashLogoUrl({ splashLogoUrl: undefined, logoUrl: BRAND_LOGO }, CACHED_SPLASH),
    CACHED_SPLASH
  );

  // Explicit empty string (restored default) ignores stale cache and uses brand logo
  assert.equal(
    resolveSplashLogoUrl({ splashLogoUrl: '', logoUrl: BRAND_LOGO }, CACHED_SPLASH),
    BRAND_LOGO
  );

  // Dedicated splashScreenSettings.logoUrl wins over legacy splashLogoUrl and brand logo
  const DEDICATED_SPLASH = 'https://firebasestorage.googleapis.com/v0/b/test/o/dedicated-splash.png?alt=media&v=1';
  assert.equal(
    resolveSplashLogoUrl(
      {
        splashLogoUrl: CUSTOM_SPLASH,
        logoUrl: BRAND_LOGO,
        splashScreenSettings: {
          enabled: true,
          logoUrl: DEDICATED_SPLASH,
          durationSeconds: 1.5,
          backgroundColor: '#0B0F19',
          logoSize: 'lg',
          glowEffect: true,
          showBrandName: true,
        },
      },
      CACHED_SPLASH
    ),
    DEDICATED_SPLASH
  );

  // Locked logo still overrides splashScreenSettings.logoUrl
  assert.equal(
    resolveSplashLogoUrl(
      {
        splashLogoUrl: '',
        logoUrl: BRAND_LOGO,
        splashScreenSettings: {
          enabled: true,
          logoUrl: DEDICATED_SPLASH,
          durationSeconds: 1.5,
          backgroundColor: '#0B0F19',
          logoSize: 'lg',
          glowEffect: true,
          showBrandName: true,
        },
        lockedPhotos: {
          [SPLASH_LOGO_LOCK_KEY]: {
            locked: true,
            url: CUSTOM_SPLASH,
            lockedAt: '2026-12-21T00:00:00.000Z',
          },
        },
      },
      CACHED_SPLASH
    ),
    CUSTOM_SPLASH
  );

  // Legacy /icons/icon-192.png falls back to studio default
  assert.equal(
    resolveSplashLogoUrl({ splashLogoUrl: '', logoUrl: '/icons/icon-192.png' }, ''),
    DEFAULT_SPLASH_LOGO_URL
  );
});

test('isSplashLogoLocked and canModifySplashLogo reflect lock state accurately', () => {
  assert.equal(isSplashLogoLocked({}), false);
  assert.equal(canModifySplashLogo({}), true);

  const lockedMap = {
    [SPLASH_LOGO_LOCK_KEY]: {
      locked: true as const,
      url: CUSTOM_SPLASH,
      lockedAt: '2026-12-21T00:00:00.000Z',
    },
  };
  assert.equal(isSplashLogoLocked(lockedMap), true);
  assert.equal(canModifySplashLogo(lockedMap), false);
});
