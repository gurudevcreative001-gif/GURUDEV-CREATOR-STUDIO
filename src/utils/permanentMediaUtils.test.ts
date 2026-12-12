import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE_SETTINGS } from '../data/seedCatalog.ts';
import {
  applySlotUrlWithBackup,
  getPersistedSlotUrl,
  restoreSlotFromBackup,
  sanitizePersistedMediaUrl,
} from './permanentMediaUtils.ts';

test('applySlotUrlWithBackup updates target slot and preserves previous image in mediaBackups', () => {
  const initial = {
    ...DEFAULT_SITE_SETTINGS,
    logoUrl: 'https://example.com/old-logo.png',
    ownerProfilePhotoUrl: 'https://example.com/owner-v1.jpg',
  };

  const { nextSettings, replacedUrl } = applySlotUrlWithBackup(
    initial,
    'ownerProfilePhoto',
    'https://example.com/owner-v2.jpg'
  );

  assert.equal(replacedUrl, 'https://example.com/owner-v1.jpg');
  assert.equal(getPersistedSlotUrl(nextSettings, 'ownerProfilePhoto'), 'https://example.com/owner-v2.jpg');
  assert.equal(nextSettings.mediaBackups?.ownerProfilePhoto, 'https://example.com/owner-v1.jpg');

  const restored = restoreSlotFromBackup(nextSettings, 'ownerProfilePhoto');
  assert.ok(restored);
  assert.equal(restored!.ownerProfilePhotoUrl, 'https://example.com/owner-v1.jpg');
  assert.equal(restored!.mediaBackups?.ownerProfilePhoto, 'https://example.com/owner-v2.jpg');
});

test('sanitizePersistedMediaUrl rejects oversized or malformed data URIs instead of truncating them', () => {
  const oversizedWebp = `data:image/webp;base64,${'A'.repeat(1200)}`;
  assert.equal(sanitizePersistedMediaUrl(oversizedWebp, 1000), '');

  const validSmallPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal(sanitizePersistedMediaUrl(validSmallPng, 1000), validSmallPng);

  assert.equal(
    sanitizePersistedMediaUrl('  /media/categories/sample.webp  ', 1000),
    '/media/categories/sample.webp'
  );
  assert.equal(
    sanitizePersistedMediaUrl('https://cdn.example.com/banner.png', 1000),
    'https://cdn.example.com/banner.png'
  );
});
