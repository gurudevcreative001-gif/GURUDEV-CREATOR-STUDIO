import test from 'node:test';
import assert from 'node:assert/strict';
import type { ServiceCategoryConfig, ServiceItem } from '../types/design.ts';
import {
  applyLogoCropAndRefit,
  buildDynamicLogoTargets,
  buildServiceLogoFirestorePayload,
  clampLogoCrop,
  DEFAULT_SERVICE_LOGO_ADJUSTMENT,
  filterLogoTargets,
  fitDimensionsToAspectRatio,
  normalizeLogoRotation,
  normalizeServiceLogoAdjustment,
  normalizeServiceLogoRecord,
  nudgeLogoPosition,
  resizeLogoAdjustment,
  stepLogoRotation,
  stepLogoZoom,
  updateLogoDimension,
  validateServiceLogoFile,
} from './serviceLogoUtils.ts';

test('fitDimensionsToAspectRatio preserves wide and tall aspect ratios', () => {
  const wide = fitDimensionsToAspectRatio(80, 1000, 500);
  assert.equal(wide.widthPercent, 80);
  assert.equal(wide.heightPercent, 40);

  const tall = fitDimensionsToAspectRatio(80, 400, 800);
  assert.equal(tall.widthPercent, 40);
  assert.equal(tall.heightPercent, 80);
});

test('resizeLogoAdjustment increases and decreases size while maintaining aspect ratio', () => {
  const base = normalizeServiceLogoAdjustment({
    widthPercent: 80,
    heightPercent: 40,
    naturalWidth: 1000,
    naturalHeight: 500,
    aspectLocked: true,
  });

  const bigger = resizeLogoAdjustment(base, 20);
  assert.equal(bigger.widthPercent, 100);
  assert.equal(bigger.heightPercent, 50);

  const smaller = resizeLogoAdjustment(base, -20);
  assert.equal(smaller.widthPercent, 60);
  assert.equal(smaller.heightPercent, 30);
});

test('updateLogoDimension respects aspectLocked and unlocked width/height adjustments', () => {
  const locked = normalizeServiceLogoAdjustment({
    widthPercent: 80,
    heightPercent: 40,
    naturalWidth: 1200,
    naturalHeight: 600,
    aspectLocked: true,
  });
  const afterW = updateLogoDimension(locked, 'width', 100);
  assert.equal(afterW.widthPercent, 100);
  assert.equal(afterW.heightPercent, 50);

  const unlocked = { ...locked, aspectLocked: false };
  const afterUnlockedW = updateLogoDimension(unlocked, 'width', 110);
  assert.equal(afterUnlockedW.widthPercent, 110);
  assert.equal(afterUnlockedW.heightPercent, 40);
});

test('applyLogoCropAndRefit clamps normalized crop and recalculates aspect-locked height', () => {
  const base = normalizeServiceLogoAdjustment({
    widthPercent: 80,
    heightPercent: 80,
    naturalWidth: 1000,
    naturalHeight: 1000,
    aspectLocked: true,
  });

  const cropped = applyLogoCropAndRefit(base, { x: 0.1, y: 0.2, width: 0.8, height: 0.4 });
  assert.deepEqual(cropped.crop, { x: 0.1, y: 0.2, width: 0.8, height: 0.4 });
  assert.equal(cropped.widthPercent, 80);
  assert.equal(cropped.heightPercent, 40);

  const clamped = clampLogoCrop({ x: 0.9, y: 0.95, width: 0.5, height: 0.5 });
  assert.equal(clamped.x, 0.5);
  assert.equal(clamped.y, 0.5);
});

test('drag position, zoom, and rotation clamp cleanly within bounds', () => {
  const start = { ...DEFAULT_SERVICE_LOGO_ADJUSTMENT };
  const dragged = nudgeLogoPosition(start, 45, -75);
  assert.equal(dragged.offsetX, 45);
  assert.equal(dragged.offsetY, -60);

  const zoomedIn = stepLogoZoom(dragged, 2.5);
  assert.equal(zoomedIn.zoom, 3);
  const zoomedOut = stepLogoZoom(start, -1.5);
  assert.equal(zoomedOut.zoom, 0.4);

  assert.equal(normalizeLogoRotation(270), -90);
  assert.equal(normalizeLogoRotation(-270), 90);
  const rotated = stepLogoRotation(start, 90);
  assert.equal(rotated.rotation, 90);
});

test('validateServiceLogoFile allows PNG, JPG, JPEG, WEBP and rejects unsupported formats', () => {
  assert.equal(
    validateServiceLogoFile(new File(['png'], 'transparent.png', { type: 'image/png' })),
    null
  );
  assert.equal(
    validateServiceLogoFile(new File(['jpg'], 'photo.jpg', { type: 'image/jpeg' })),
    null
  );
  assert.equal(
    validateServiceLogoFile(new File(['webp'], 'badge.webp', { type: 'image/webp' })),
    null
  );
  assert.notEqual(
    validateServiceLogoFile(new File(['svg'], 'bad.svg', { type: 'image/svg+xml' })),
    null
  );
  assert.notEqual(
    validateServiceLogoFile(new File([], 'empty.png', { type: 'image/png' })),
    null
  );
});

test('dynamic targets include ANY existing, newly added, or future Gujarati/English service without hardcoding', () => {
  const futureServices: ServiceItem[] = [
    {
      id: 'srv-future-guj-99',
      name: 'લગ્ન કંકોત્રી ડિઝાઇન',
      category: 'ડિઝાઇન સર્વિસ',
      categoryId: 'cat-custom-guj',
      price: 500,
      description: 'Custom Gujarati wedding card',
      imageUrl: '',
      enabled: true,
      displayOrder: 1,
      turnaround: '24 hrs',
      deliverables: [],
    },
    {
      id: 'srv-future-eng-100',
      name: 'AI Thumbnail Pack',
      category: 'YouTube Services',
      categoryId: 'cat-youtube',
      price: 350,
      description: 'Custom thumbnail',
      imageUrl: '',
      enabled: true,
      displayOrder: 2,
      turnaround: '12 hrs',
      deliverables: [],
    },
  ];
  const categories: ServiceCategoryConfig[] = [
    {
      id: 'cat-custom-guj',
      name: 'ગુજરાતી ડિઝાઇન',
      description: 'Gujarati designs',
      imageUrl: '',
      enabled: true,
      displayOrder: 1,
    },
  ];

  const allTargets = buildDynamicLogoTargets(futureServices, categories);
  assert.equal(allTargets.length, 3);
  assert.equal(filterLogoTargets(allTargets, 'કંકોત્રી').length, 1);
  assert.equal(filterLogoTargets(allTargets, 'ગુજરાતી', 'category').length, 1);
  assert.equal(filterLogoTargets(allTargets, 'srv-future-eng-100', 'service').length, 1);
});

test('normalizeServiceLogoRecord and payload enforce exact Firestore rule constraints', () => {
  const rec = normalizeServiceLogoRecord({
    targetId: 'srv-future-guj-99',
    targetType: 'service',
    serviceName: 'લગ્ન કંકોત્રી લોગો',
    logoUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/logo.png',
    widthPercent: 120,
    heightPercent: 60,
    zoom: 1.5,
    offsetX: -12,
    offsetY: 8,
    rotation: 45,
    aspectLocked: true,
    naturalWidth: 800,
    naturalHeight: 400,
    crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
  });
  assert.ok(rec);
  const payload = buildServiceLogoFirestorePayload(rec);
  assert.equal(payload.targetId, 'srv-future-guj-99');
  assert.equal(payload.targetType, 'service');
  assert.equal(payload.serviceName, 'લગ્ન કંકોત્રી લોગો');
  assert.equal(payload.rotation, 45);
});
