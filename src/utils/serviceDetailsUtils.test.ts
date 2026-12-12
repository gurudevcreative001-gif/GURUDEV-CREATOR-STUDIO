import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getServiceCoverPhotoUrl,
  getServiceGalleryPhotos,
  MAX_SERVICE_FEATURES,
  MAX_SERVICE_PHOTOS,
  moveGalleryPhoto,
  parseServiceFeaturesInput,
  removeGalleryPhoto,
  replaceGalleryPhoto,
  sanitizeServiceFeatures,
  sanitizeServicePhotosList,
  setPrimaryGalleryPhoto,
  stepGalleryIndex,
  syncServicePhotosAndCover,
} from './serviceDetailsUtils.ts';

test('getServiceGalleryPhotos merges imageUrl and photos without duplicates and respects order', () => {
  const svc = {
    imageUrl: 'https://cdn.example.com/a.webp',
    photos: [
      'https://cdn.example.com/a.webp',
      'https://cdn.example.com/b.webp',
      'https://cdn.example.com/c.webp',
    ],
  };
  assert.deepEqual(getServiceGalleryPhotos(svc), [
    'https://cdn.example.com/a.webp',
    'https://cdn.example.com/b.webp',
    'https://cdn.example.com/c.webp',
  ]);
  assert.equal(getServiceCoverPhotoUrl(svc), 'https://cdn.example.com/a.webp');

  const legacyOnly = {
    imageUrl: 'https://cdn.example.com/legacy.webp',
    photos: [],
  };
  assert.deepEqual(getServiceGalleryPhotos(legacyOnly), [
    'https://cdn.example.com/legacy.webp',
  ]);
});

test('moveGalleryPhoto, setPrimaryGalleryPhoto, replaceGalleryPhoto, and removeGalleryPhoto update gallery order and cover safely', () => {
  const initial = [
    'https://cdn.example.com/1.webp',
    'https://cdn.example.com/2.webp',
    'https://cdn.example.com/3.webp',
  ];

  // Move index 1 left -> [2, 1, 3]
  const movedLeft = moveGalleryPhoto(initial, 1, -1);
  assert.deepEqual(movedLeft, [
    'https://cdn.example.com/2.webp',
    'https://cdn.example.com/1.webp',
    'https://cdn.example.com/3.webp',
  ]);

  // Move out of bounds is no-op
  assert.deepEqual(moveGalleryPhoto(initial, 0, -1), initial);
  assert.deepEqual(moveGalleryPhoto(initial, 2, 1), initial);

  // Set primary moves index 2 to 0 -> [3, 1, 2]
  const promoted = setPrimaryGalleryPhoto(initial, 2);
  assert.deepEqual(promoted, [
    'https://cdn.example.com/3.webp',
    'https://cdn.example.com/1.webp',
    'https://cdn.example.com/2.webp',
  ]);

  // Replace index 1
  const replaced = replaceGalleryPhoto(initial, 1, 'https://cdn.example.com/2-new.webp');
  assert.deepEqual(replaced, [
    'https://cdn.example.com/1.webp',
    'https://cdn.example.com/2-new.webp',
    'https://cdn.example.com/3.webp',
  ]);

  // Remove index 0 -> new cover becomes 2
  const removed = removeGalleryPhoto(initial, 0);
  const synced = syncServicePhotosAndCover(removed);
  assert.deepEqual(synced.photos, [
    'https://cdn.example.com/2.webp',
    'https://cdn.example.com/3.webp',
  ]);
  assert.equal(synced.imageUrl, 'https://cdn.example.com/2.webp');
});

test('sanitizeServicePhotosList enforces max 10 items and rejects oversized data URLs (>1000 chars)', () => {
  const oversizedDataUrl = `data:image/png;base64,${'A'.repeat(1200)}`;
  const validUrls = Array.from({ length: 12 }, (_, i) => `https://cdn.example.com/${i}.webp`);
  const sanitized = sanitizeServicePhotosList([oversizedDataUrl, '', ...validUrls]);

  assert.equal(sanitized.length, MAX_SERVICE_PHOTOS);
  assert.equal(sanitized.includes(oversizedDataUrl), false);
});

test('parseServiceFeaturesInput and sanitizeServiceFeatures dedupe and cap features cleanly', () => {
  const parsed = parseServiceFeaturesInput(
    'High-Res Output\n2 Free Revisions, Source File Included, high-res output'
  );
  assert.deepEqual(parsed, ['High-Res Output', '2 Free Revisions', 'Source File Included']);

  const many = Array.from({ length: 20 }, (_, i) => `Feature ${i + 1}`);
  assert.equal(sanitizeServiceFeatures(many).length, MAX_SERVICE_FEATURES);
});

test('stepGalleryIndex wraps around forwards and backwards safely', () => {
  assert.equal(stepGalleryIndex(0, 0, 1), 0);
  assert.equal(stepGalleryIndex(0, 1, -1), 0);
  assert.equal(stepGalleryIndex(0, 4, -1), 3);
  assert.equal(stepGalleryIndex(3, 4, 1), 0);
  assert.equal(stepGalleryIndex(1, 4, 1), 2);
});
