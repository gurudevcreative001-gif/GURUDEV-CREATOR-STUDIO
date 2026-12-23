import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SITE_SETTINGS } from '../data/seedCatalog.ts';
import type { ServiceItem, SiteSettings } from '../types/design.ts';
import {
  clearDeletedUrlFromBackups,
  isMediaUrlStillReferenced,
  shouldDeleteStorageMediaUrl,
} from './adminMediaCleanup.ts';

const FIREBASE_PHOTO_A =
  'https://firebasestorage.googleapis.com/v0/b/mercurial-region-hct7q.firebasestorage.app/o/public-assets%2Fservices%2Fa.webp?alt=media';
const FIREBASE_PHOTO_B =
  'https://firebasestorage.googleapis.com/v0/b/mercurial-region-hct7q.firebasestorage.app/o/public-assets%2Fservices%2Fb.webp?alt=media';

function makeService(id: string, photos: string[]): ServiceItem {
  return {
    id,
    name: `Service ${id}`,
    categoryId: 'cat-instagram',
    category: 'Instagram Services',
    price: 200,
    description: 'Test',
    imageUrl: photos[0] || '',
    photos,
    enabled: true,
    displayOrder: 1,
    turnaround: '24 hrs',
    deliverables: ['HD PNG'],
  };
}

test('shouldDeleteStorageMediaUrl returns true only when URL is unreferenced across settings and services', () => {
  const settings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    ownerProfilePhotoUrl: '',
    galleryImages: [
      {
        id: 'gal-1',
        title: 'Keep Me',
        category: 'Poster',
        imageUrl: FIREBASE_PHOTO_B,
        enabled: true,
        displayOrder: 1,
      },
    ],
  };
  const services = [makeService('svc-1', [FIREBASE_PHOTO_B])];

  assert.equal(shouldDeleteStorageMediaUrl(FIREBASE_PHOTO_A, settings, services), true);
  assert.equal(shouldDeleteStorageMediaUrl(FIREBASE_PHOTO_B, settings, services), false);
});

test('shouldDeleteStorageMediaUrl never deletes bundled local assets or shared owner/editor photos', () => {
  const settings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    ownerProfilePhotoUrl: FIREBASE_PHOTO_A,
    logoEditorSettings: {
      enabled: true,
      defaultLogoUrl: FIREBASE_PHOTO_B,
      defaultSizePercent: 22,
      defaultPosition: 'bottom-right',
      defaultTransparentBg: true,
      allowMultipleLogos: true,
      exportQuality: 'ultra',
    },
  };

  assert.equal(
    shouldDeleteStorageMediaUrl('/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png', settings, []),
    false
  );
  assert.equal(isMediaUrlStillReferenced(FIREBASE_PHOTO_A, settings, []), true);
  assert.equal(shouldDeleteStorageMediaUrl(FIREBASE_PHOTO_A, settings, []), false);
  assert.equal(shouldDeleteStorageMediaUrl(FIREBASE_PHOTO_B, settings, []), false);
});

test('clearDeletedUrlFromBackups removes only backup slots pointing to the deleted photo', () => {
  const cleaned = clearDeletedUrlFromBackups(
    {
      aboutPhoto: FIREBASE_PHOTO_A,
      homeBanner: FIREBASE_PHOTO_B,
    },
    FIREBASE_PHOTO_A
  );
  assert.deepEqual(cleaned, { homeBanner: FIREBASE_PHOTO_B });
});

test('shouldDeleteStorageMediaUrl never deletes a photo URL while it is locked', () => {
  const settings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    logoUrl: '',
    ownerProfilePhotoUrl: '',
    sliderImages: [],
    galleryImages: [],
    lockedPhotos: {
      brandLogo: {
        locked: true,
        url: FIREBASE_PHOTO_A,
        lockedAt: '2026-12-18T10:00:00.000Z',
      },
    },
  };

  assert.equal(isMediaUrlStillReferenced(FIREBASE_PHOTO_A, settings, []), true);
  assert.equal(shouldDeleteStorageMediaUrl(FIREBASE_PHOTO_A, settings, []), false);
  assert.equal(shouldDeleteStorageMediaUrl(FIREBASE_PHOTO_B, settings, []), true);
});

