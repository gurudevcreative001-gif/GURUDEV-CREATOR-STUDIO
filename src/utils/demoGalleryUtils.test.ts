import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDemoGalleryCategories,
  filterDemoGalleryItems,
  inferMediaTypeFromUrl,
  mergeDemoGalleryWithLegacy,
  normalizeDemoGalleryItem,
  resolveHomeDemoGalleryItems,
} from './demoGalleryUtils.ts';

test('inferMediaTypeFromUrl detects mp4 videos vs images cleanly', () => {
  assert.equal(inferMediaTypeFromUrl('/media/demo-gallery/123.mp4'), 'video');
  assert.equal(inferMediaTypeFromUrl('https://cdn.example.com/reel.MP4?v=1'), 'video');
  assert.equal(inferMediaTypeFromUrl('/media/demo-gallery/poster.png'), 'photo');
});

test('mergeDemoGalleryWithLegacy keeps /demo_gallery items and deduplicates legacy gallery photos', () => {
  const demo = [
    normalizeDemoGalleryItem({
      id: 'd1',
      mediaType: 'video',
      mediaUrl: '/media/demo-gallery/reel.mp4',
      title: 'Wedding Reel',
      category: 'Video Editing Services',
      displayOrder: 1,
    })!,
    normalizeDemoGalleryItem({
      id: 'd2',
      mediaType: 'photo',
      mediaUrl: '/media/gallery/post1.jpg',
      title: 'Instagram Post',
      category: 'Instagram Services',
      displayOrder: 2,
    })!,
  ];

  const legacy = [
    {
      id: 'g1',
      title: 'Duplicate Post',
      category: 'Instagram Services',
      imageUrl: '/media/gallery/post1.jpg',
      enabled: true,
      displayOrder: 1,
    },
    {
      id: 'g2',
      title: 'Festival Poster',
      category: 'Other Designing Services',
      imageUrl: '/media/gallery/fest.png',
      enabled: true,
      displayOrder: 2,
    },
  ];

  const merged = mergeDemoGalleryWithLegacy(demo, legacy);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].mediaType, 'video');
  assert.equal(merged[1].title, 'Instagram Post');
});

test('filterDemoGalleryItems filters All, Photos, Videos, category, and enabled', () => {
  const items = [
    normalizeDemoGalleryItem({
      id: '1',
      mediaType: 'photo',
      mediaUrl: '/p1.jpg',
      title: 'P1',
      category: 'Instagram Services',
      enabled: true,
    })!,
    normalizeDemoGalleryItem({
      id: '2',
      mediaType: 'video',
      mediaUrl: '/v1.mp4',
      title: 'V1',
      category: 'Video Editing Services',
      enabled: true,
    })!,
    normalizeDemoGalleryItem({
      id: '3',
      mediaType: 'photo',
      mediaUrl: '/p2.jpg',
      title: 'Hidden',
      category: 'Instagram Services',
      enabled: false,
    })!,
  ];

  assert.equal(filterDemoGalleryItems(items, { mediaType: 'all' }).length, 2);
  assert.equal(filterDemoGalleryItems(items, { mediaType: 'photo' }).length, 1);
  assert.equal(filterDemoGalleryItems(items, { mediaType: 'video' }).length, 1);
  assert.equal(
    filterDemoGalleryItems(items, { mediaType: 'all', category: 'Video Editing Services' }).length,
    1
  );
  assert.deepEqual(extractDemoGalleryCategories(items.slice(0, 2)), [
    'All',
    'Instagram Services',
    'Video Editing Services',
  ]);
});

test('resolveHomeDemoGalleryItems uses Admin live items first and falls back to studio samples when empty', () => {
  const sampleFallback = resolveHomeDemoGalleryItems([], []);
  assert.equal(sampleFallback.isUsingSamples, true);
  assert.equal(sampleFallback.items.length, 4);

  const liveItems = [
    normalizeDemoGalleryItem({
      id: 'live_1',
      mediaType: 'video',
      mediaUrl: 'https://cdn.example.com/reel.mp4',
      title: 'Live Admin Reel',
      category: 'Video Editing Services',
      enabled: true,
    })!,
  ];
  const resolved = resolveHomeDemoGalleryItems(liveItems, []);
  assert.equal(resolved.isUsingSamples, false);
  assert.equal(resolved.items.length, 1);
  assert.equal(resolved.items[0].title, 'Live Admin Reel');
});
