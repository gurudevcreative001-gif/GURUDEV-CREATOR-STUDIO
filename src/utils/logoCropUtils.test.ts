import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LOGO_CROP_ZOOM,
  MIN_LOGO_CROP_ZOOM,
  applyLogoCropMode,
  buildCroppedLogoFileName,
  clampLogoCropRect,
  clampLogoCropZoom,
  clampLogoPanOffset,
  computeCropExportDimensions,
  createDefaultLogoCropTransform,
  normalizeRotationDegrees,
  rotateLogoBy90,
  stepLogoCropZoom,
} from './logoCropUtils.ts';

test('zoom clamping and stepping respect min and max bounds', () => {
  assert.equal(clampLogoCropZoom(0.2), MIN_LOGO_CROP_ZOOM);
  assert.equal(clampLogoCropZoom(9), MAX_LOGO_CROP_ZOOM);
  assert.equal(clampLogoCropZoom(Number.NaN), MIN_LOGO_CROP_ZOOM);
  assert.equal(stepLogoCropZoom(1, 0.25), 1.25);
  assert.equal(stepLogoCropZoom(3.9, 0.5), MAX_LOGO_CROP_ZOOM);
  assert.equal(stepLogoCropZoom(1.1, -0.5), MIN_LOGO_CROP_ZOOM);
});

test('rotation helpers normalize angles and step by 90 degrees cleanly', () => {
  assert.equal(normalizeRotationDegrees(0), 0);
  assert.equal(normalizeRotationDegrees(270), -90);
  assert.equal(normalizeRotationDegrees(-270), 90);
  assert.equal(rotateLogoBy90(0, 1), 90);
  assert.equal(rotateLogoBy90(90, 1), 180);
  assert.equal(rotateLogoBy90(180, 1), -90);
  assert.equal(rotateLogoBy90(0, -1), -90);
});

test('square crop mode enforces 1:1 crop proportions and stays within stage bounds', () => {
  const rect = applyLogoCropMode({ x: 0.1, y: 0.1, width: 0.8, height: 0.4 }, 'square', 1);
  assert.ok(Math.abs(rect.width - rect.height) < 0.002);
  assert.ok(rect.x >= 0 && rect.y >= 0);
  assert.ok(rect.x + rect.width <= 1.001);
  assert.ok(rect.y + rect.height <= 1.001);

  const clamped = clampLogoCropRect({ x: 0.85, y: 0.9, width: 0.5, height: 0.5 }, 'square', 1);
  assert.ok(clamped.x + clamped.width <= 1.001);
  assert.ok(clamped.y + clamped.height <= 1.001);
});

test('free crop mode allows independent rectangular framing within bounds', () => {
  const freeRect = clampLogoCropRect({ x: 0.05, y: 0.2, width: 0.9, height: 0.45 }, 'free', 1);
  assert.equal(freeRect.width, 0.9);
  assert.equal(freeRect.height, 0.45);
});

test('reset default transform starts centered at 1x zoom and 0 rotation', () => {
  const def = createDefaultLogoCropTransform('square', true, 1);
  assert.equal(def.zoom, 1);
  assert.equal(def.offsetX, 0);
  assert.equal(def.offsetY, 0);
  assert.equal(def.rotation, 0);
  assert.equal(def.mode, 'square');
  assert.equal(def.circlePreview, true);
  assert.equal(clampLogoPanOffset(999, 200), 200);
  assert.equal(clampLogoPanOffset(-999, 200), -200);
});

test('export dimensions stay crisp (>= 512px) without downscaling or blurring', () => {
  const squareDims = computeCropExportDimensions(240, 240, 1200, 1200, 512, 1024);
  assert.equal(squareDims.width, 1024);
  assert.equal(squareDims.height, 1024);

  const wideDims = computeCropExportDimensions(320, 160, 800, 600, 512, 1024);
  assert.equal(wideDims.width, 800);
  assert.equal(wideDims.height, 400);

  const smallSrcDims = computeCropExportDimensions(180, 180, 300, 300, 512, 1024);
  assert.equal(smallSrcDims.width, 512);
  assert.equal(smallSrcDims.height, 512);

  assert.equal(buildCroppedLogoFileName('My Brand Logo!.webp'), 'My_Brand_Logo_cropped.png');
});
