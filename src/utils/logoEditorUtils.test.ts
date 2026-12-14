import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignLayerHorizontalCenter,
  alignLayerVerticalCenter,
  applyCropToLayer,
  clampCropRect,
  computePinchZoomScale,
  computePresetCoordinates,
  createLayerFromDimensions,
  DEFAULT_LOGO_EDITOR_SETTINGS,
  normalizeLogoEditorSettings,
  normalizeRotationDeg,
  nudgeLayerPosition,
  pushEditorHistory,
  reorderLogoLayers,
  resizeLayerWithAspectLock,
  stepRedoHistory,
  stepUndoHistory,
  validateEditorImageFile,
  type CanvasSnapshot,
} from './logoEditorUtils.ts';

test('normalizeLogoEditorSettings applies safe defaults and clamps bounds', () => {
  const defaults = normalizeLogoEditorSettings(undefined);
  assert.deepEqual(defaults, DEFAULT_LOGO_EDITOR_SETTINGS);

  const clamped = normalizeLogoEditorSettings({
    enabled: false,
    defaultLogoUrl: 'https://cdn.example.com/logo.png',
    defaultSizePercent: 180,
    defaultPosition: 'bottom-right',
    defaultTransparentBg: false,
    allowMultipleLogos: false,
    exportQuality: 'high',
  });
  assert.equal(clamped.enabled, false);
  assert.equal(clamped.defaultLogoUrl, 'https://cdn.example.com/logo.png');
  assert.equal(clamped.defaultSizePercent, 80);
  assert.equal(clamped.defaultPosition, 'bottom-right');
  assert.equal(clamped.defaultTransparentBg, false);
  assert.equal(clamped.allowMultipleLogos, false);
  assert.equal(clamped.exportQuality, 'high');

  const minClamped = normalizeLogoEditorSettings({
    defaultSizePercent: 1,
    defaultPosition: 'invalid-spot',
  });
  assert.equal(minClamped.defaultSizePercent, 5);
  assert.equal(minClamped.defaultPosition, 'center');
});

test('validateEditorImageFile accepts PNG, transparent PNG, JPG, JPEG, WEBP and rejects unsupported files', () => {
  assert.equal(validateEditorImageFile({ name: 'brand.png', size: 2048, type: 'image/png' }), null);
  assert.equal(validateEditorImageFile({ name: 'photo.jpg', size: 4096, type: 'image/jpeg' }), null);
  assert.equal(validateEditorImageFile({ name: 'photo.jpeg', size: 4096, type: 'image/jpg' }), null);
  assert.equal(validateEditorImageFile({ name: 'asset.webp', size: 4096, type: 'image/webp' }), null);
  assert.ok(validateEditorImageFile({ name: 'doc.pdf', size: 1024, type: 'application/pdf' }));
  assert.ok(validateEditorImageFile({ name: 'empty.png', size: 0, type: 'image/png' }));
  assert.ok(validateEditorImageFile({ name: 'huge.png', size: 25 * 1024 * 1024, type: 'image/png' }));
});

test('createLayerFromDimensions preserves aspect ratio and computes corner & center positions', () => {
  const layer = createLayerFromDimensions({
    id: 'l1',
    name: 'Studio Logo',
    src: 'blob:demo',
    naturalWidth: 800,
    naturalHeight: 400,
    canvasWidth: 1080,
    canvasHeight: 1080,
    sizePercent: 25,
    position: 'center',
  });

  assert.equal(layer.widthPx, 270);
  assert.equal(layer.heightPx, 135);
  assert.equal(layer.xPercent, 50);
  assert.equal(layer.yPercent, 50);

  const topLeft = computePresetCoordinates({
    preset: 'top-left',
    layerWidth: 270,
    layerHeight: 135,
    canvasWidth: 1080,
    canvasHeight: 1080,
  });
  const bottomRight = computePresetCoordinates({
    preset: 'bottom-right',
    layerWidth: 270,
    layerHeight: 135,
    canvasWidth: 1080,
    canvasHeight: 1080,
  });
  assert.ok(topLeft.xPercent < 30 && topLeft.yPercent < 30);
  assert.ok(bottomRight.xPercent > 70 && bottomRight.yPercent > 70);
});

test('position nudge, center alignment, and aspect-locked resize keep proportions accurate', () => {
  const base = createLayerFromDimensions({
    id: 'l1',
    name: 'Logo',
    src: 'blob:1',
    naturalWidth: 1000,
    naturalHeight: 500,
    canvasWidth: 1000,
    canvasHeight: 1000,
    sizePercent: 20,
  });

  const nudged = nudgeLayerPosition(base, -12, 8);
  assert.equal(nudged.xPercent, 38);
  assert.equal(nudged.yPercent, 58);

  const centered = alignLayerVerticalCenter(alignLayerHorizontalCenter(nudged));
  assert.equal(centered.xPercent, 50);
  assert.equal(centered.yPercent, 50);

  // Aspect-locked width resize (2:1 natural aspect)
  const scaled = resizeLayerWithAspectLock(centered, {
    widthPx: 400,
    changedAxis: 'width',
    canvasWidth: 1000,
  });
  assert.equal(scaled.widthPx, 400);
  assert.equal(scaled.heightPx, 200);

  // Unlocked custom height stretch
  const unlocked = resizeLayerWithAspectLock(
    { ...scaled, aspectLocked: false },
    { heightPx: 320, changedAxis: 'height', canvasWidth: 1000 }
  );
  assert.equal(unlocked.widthPx, 400);
  assert.equal(unlocked.heightPx, 320);
});

test('crop clamping and crop application adjust layer aspect cleanly', () => {
  const clamped = clampCropRect({ x: 0.8, y: 0.9, width: 0.6, height: 0.5 });
  assert.equal(clamped.x, 0.8);
  assert.equal(clamped.width, 0.2);
  assert.equal(clamped.y, 0.9);
  assert.equal(clamped.height, 0.1);

  const base = createLayerFromDimensions({
    id: 'crop1',
    name: 'Crop Logo',
    src: 'blob:crop',
    naturalWidth: 1000,
    naturalHeight: 1000,
    canvasWidth: 1000,
    canvasHeight: 1000,
    sizePercent: 40,
  });
  assert.equal(base.widthPx, 400);
  assert.equal(base.heightPx, 400);

  // Crop to 2:1 horizontal slice (width 1.0, height 0.5)
  const cropped = applyCropToLayer(base, { x: 0, y: 0.25, width: 1, height: 0.5 });
  assert.equal(cropped.widthPx, 400);
  assert.equal(cropped.heightPx, 200);
});

test('pinch zoom, rotation normalization, layer reordering, and undo/redo stack work cleanly', () => {
  const zoomed = computePinchZoomScale({
    initialDistance: 100,
    currentDistance: 150,
    initialZoom: 1,
  });
  assert.equal(zoomed, 1.5);
  assert.equal(
    computePinchZoomScale({ initialDistance: 100, currentDistance: 500, initialZoom: 1, maxZoom: 3 }),
    3
  );

  assert.equal(normalizeRotationDeg(270), -90);
  assert.equal(normalizeRotationDeg(-270), 90);

  const l1 = createLayerFromDimensions({
    id: 'l1',
    name: 'One',
    src: 'blob:1',
    naturalWidth: 200,
    naturalHeight: 200,
    canvasWidth: 1000,
    canvasHeight: 1000,
  });
  const l2 = createLayerFromDimensions({
    id: 'l2',
    name: 'Two',
    src: 'blob:2',
    naturalWidth: 200,
    naturalHeight: 200,
    canvasWidth: 1000,
    canvasHeight: 1000,
  });

  const reordered = reorderLogoLayers([l1, l2], 'l1', 'forward');
  assert.deepEqual(
    reordered.map((l) => l.id),
    ['l2', 'l1']
  );

  const snap0: CanvasSnapshot = {
    layers: [l1],
    activeLayerId: 'l1',
    bgMode: 'transparent',
    bgColor: '#ffffff',
    bgImageUrl: '',
    canvasWidth: 1080,
    canvasHeight: 1080,
  };
  const snap1: CanvasSnapshot = {
    ...snap0,
    layers: [l1, l2],
    activeLayerId: 'l2',
  };
  const snap2: CanvasSnapshot = {
    ...snap1,
    bgMode: 'solid',
    bgColor: '#121B30',
  };

  let state = pushEditorHistory([snap0], 0, snap1);
  state = pushEditorHistory(state.history, state.currentIndex, snap2);
  assert.equal(state.currentIndex, 2);

  const undo1 = stepUndoHistory(state.history, state.currentIndex);
  assert.equal(undo1.nextIndex, 1);
  assert.equal(undo1.snapshot?.bgMode, 'transparent');

  const undo2 = stepUndoHistory(state.history, undo1.nextIndex);
  assert.equal(undo2.nextIndex, 0);
  assert.equal(undo2.snapshot?.layers.length, 1);

  const redo1 = stepRedoHistory(state.history, undo2.nextIndex);
  assert.equal(redo1.nextIndex, 1);
  assert.equal(redo1.snapshot?.layers.length, 2);
});
