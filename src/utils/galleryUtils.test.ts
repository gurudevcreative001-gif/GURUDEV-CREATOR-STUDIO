import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE_SETTINGS } from '../data/seedCatalog';
import type { SiteSettings, WebsiteGalleryItem } from '../types/design';
import {
  cleanGalleryItems,
  GALLERY_DELETE_CONFIRM_MESSAGE,
  isImageUrlReferencedInSettings,
  removeGalleryImageById,
} from './galleryUtils';

test('GALLERY_DELETE_CONFIRM_MESSAGE matches exact required confirmation prompt', () => {
  assert.equal(
    GALLERY_DELETE_CONFIRM_MESSAGE,
    'Are you sure you want to permanently delete this gallery image?'
  );
});

test('removeGalleryImageById deletes only the targeted gallery image and re-indexes remaining cards', () => {
  const items: WebsiteGalleryItem[] = [
    {
      id: 'gal-1',
      title: 'Diwali Poster',
      category: 'Festival',
      imageUrl: '/media/gallery/diwali.png',
      enabled: true,
      displayOrder: 1,
    },
    {
      id: 'gal-2',
      title: 'Gaming Thumbnail',
      category: 'YouTube',
      imageUrl: '/media/gallery/thumb.png',
      enabled: false,
      displayOrder: 2,
    },
    {
      id: 'gal-3',
      title: 'Wedding Card',
      category: 'Invitation',
      imageUrl: '/media/gallery/wedding.png',
      enabled: true,
      displayOrder: 3,
    },
  ];

  const next = removeGalleryImageById(items, 'gal-2');

  assert.equal(next.length, 2);
  assert.deepEqual(
    next.map((item) => ({
      id: item.id,
      title: item.title,
      imageUrl: item.imageUrl,
      enabled: item.enabled,
      displayOrder: item.displayOrder,
    })),
    [
      {
        id: 'gal-1',
        title: 'Diwali Poster',
        imageUrl: '/media/gallery/diwali.png',
        enabled: true,
        displayOrder: 1,
      },
      {
        id: 'gal-3',
        title: 'Wedding Card',
        imageUrl: '/media/gallery/wedding.png',
        enabled: true,
        displayOrder: 2,
      },
    ]
  );
});

test('removeGalleryImageById does not delete anything when target ID does not exist', () => {
  const items: WebsiteGalleryItem[] = [
    {
      id: 'gal-alpha',
      title: 'Logo Design',
      category: 'Business',
      imageUrl: '/media/gallery/logo.png',
      enabled: true,
      displayOrder: 1,
    },
  ];

  const next = removeGalleryImageById(items, 'gal-missing');
  assert.equal(next.length, 1);
  assert.equal(next[0].id, 'gal-alpha');
});

test('cleanGalleryItems deduplicates legacy duplicate IDs so sibling items stay independent', () => {
  const items: WebsiteGalleryItem[] = [
    {
      id: 'gal-dup',
      title: 'First Poster',
      category: 'Business',
      imageUrl: '/media/gallery/one.png',
      enabled: true,
      displayOrder: 1,
    },
    {
      id: 'gal-dup',
      title: 'Second Poster',
      category: 'Business',
      imageUrl: '/media/gallery/two.png',
      enabled: true,
      displayOrder: 2,
    },
  ];

  const cleaned = cleanGalleryItems(items);
  assert.equal(cleaned.length, 2);
  assert.notEqual(cleaned[0].id, cleaned[1].id);

  const afterDelete = removeGalleryImageById(cleaned, cleaned[0].id);
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].title, 'Second Poster');
});

test('isImageUrlReferencedInSettings detects whether a deleted URL is still used elsewhere', () => {
  const settings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    logoUrl: '/media/brand/logo.png',
    galleryImages: [
      {
        id: 'gal-1',
        title: 'Still In Gallery',
        category: 'Business',
        imageUrl: '/media/gallery/shared.png',
        enabled: true,
        displayOrder: 1,
      },
    ],
  };

  assert.equal(isImageUrlReferencedInSettings(settings, '/media/brand/logo.png'), true);
  assert.equal(isImageUrlReferencedInSettings(settings, '/media/gallery/shared.png'), true);
  assert.equal(isImageUrlReferencedInSettings(settings, '/media/gallery/unused.png'), false);
});
