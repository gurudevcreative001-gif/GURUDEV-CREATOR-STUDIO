import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_STAGGER_DELAY_MS,
  buildKnockoutBackgroundValue,
  buildRevealTiming,
  computeRevealStaggerDelay,
  getRevealClassName,
  normalizeRevealDuration,
  normalizeRevealThreshold,
  normalizeRevealVariant,
} from './revealConfig.ts';

test('normalizeRevealVariant returns valid variants and safely falls back to curtain', () => {
  assert.equal(normalizeRevealVariant('curtain'), 'curtain');
  assert.equal(normalizeRevealVariant('wipe'), 'wipe');
  assert.equal(normalizeRevealVariant('iris'), 'iris');
  assert.equal(normalizeRevealVariant('fade'), 'fade');
  assert.equal(normalizeRevealVariant('unknown'), 'curtain');
  assert.equal(normalizeRevealVariant(undefined), 'curtain');
});

test('computeRevealStaggerDelay caps delay at MAX_STAGGER_DELAY_MS and handles invalid inputs', () => {
  assert.equal(computeRevealStaggerDelay(0), 0);
  assert.equal(computeRevealStaggerDelay(2, 80, 400), 160);
  assert.equal(computeRevealStaggerDelay(99), MAX_STAGGER_DELAY_MS);
  assert.equal(computeRevealStaggerDelay(-3), 0);
  assert.equal(computeRevealStaggerDelay(Number.NaN), 0);
});

test('normalizeRevealDuration and normalizeRevealThreshold clamp values safely', () => {
  assert.equal(normalizeRevealDuration(undefined), 780);
  assert.equal(normalizeRevealDuration(50), 200);
  assert.equal(normalizeRevealDuration(5000), 1800);
  assert.equal(normalizeRevealDuration(650.4), 650);

  assert.equal(normalizeRevealThreshold(undefined), 0.14);
  assert.equal(normalizeRevealThreshold(-1), 0);
  assert.equal(normalizeRevealThreshold(1.5), 0.9);
  assert.equal(normalizeRevealThreshold(0.35), 0.35);
});

test('buildRevealTiming respects explicit delayMs over stagger index', () => {
  const fromIndex = buildRevealTiming({ index: 3, durationMs: 700 });
  assert.equal(fromIndex.delayMs, 225);
  assert.equal(fromIndex.durationMs, 700);

  const explicit = buildRevealTiming({ index: 3, delayMs: 90, durationMs: 600 });
  assert.equal(explicit.delayMs, 90);
  assert.equal(explicit.durationMs, 600);
});

test('getRevealClassName toggles visible modifier cleanly', () => {
  assert.equal(getRevealClassName('wipe', false), 'gd-image-reveal gd-image-reveal--wipe');
  assert.equal(
    getRevealClassName('wipe', true),
    'gd-image-reveal gd-image-reveal--wipe gd-image-reveal--visible'
  );
  assert.equal(
    getRevealClassName('iris', true),
    'gd-image-reveal gd-image-reveal--iris gd-image-reveal--visible'
  );
});

test('buildKnockoutBackgroundValue creates valid image mask layer and studio gradient fallback', () => {
  const fallback = buildKnockoutBackgroundValue('');
  assert.match(fallback, /^linear-gradient\(/);

  const withUrl = buildKnockoutBackgroundValue('/assets/studio.jpg');
  assert.match(withUrl, /url\("\/assets\/studio\.jpg"\)/);
  assert.match(withUrl, /linear-gradient\(/);
});
