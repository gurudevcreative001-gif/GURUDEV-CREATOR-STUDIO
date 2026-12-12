import test from 'node:test';
import assert from 'node:assert/strict';
import { isStandaloneApp } from './pwaInstallManager';

test('isStandaloneApp returns false when running in standard browser window', () => {
  // Save original globals
  const originalMatchMedia = global.window?.matchMedia;

  // Mock standard browser (not standalone)
  (global as unknown as { window: unknown }).window = {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
    },
  };

  assert.equal(isStandaloneApp(), false);
});

test('isStandaloneApp returns true when matchMedia(display-mode: standalone) matches', () => {
  (global as unknown as { window: unknown }).window = {
    matchMedia: (query: string) => ({
      matches: query.includes('(display-mode: standalone)'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
    },
  };

  assert.equal(isStandaloneApp(), true);
});

test('isStandaloneApp recognizes iOS Safari standalone mode correctly', () => {
  // iOS user agent with navigator.standalone = true
  (global as unknown as { window: unknown }).window = {
    matchMedia: () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      standalone: true,
    },
  };

  assert.equal(isStandaloneApp(), true);

  // iOS Safari in regular browser (standalone = false)
  (global as unknown as { window: unknown }).window = {
    matchMedia: () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      standalone: false,
    },
  };

  assert.equal(isStandaloneApp(), false);
});

test('isStandaloneApp rejects navigator.standalone if device is not iOS', () => {
  // Android device where an app or extension injected a standalone property
  (global as unknown as { window: unknown }).window = {
    matchMedia: () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      standalone: true, // Non-iOS should not rely on this
    },
  };

  assert.equal(isStandaloneApp(), false);
});
