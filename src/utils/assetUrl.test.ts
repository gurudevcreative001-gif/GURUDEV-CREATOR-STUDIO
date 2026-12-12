import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAssetUrl, resolveAssetUrlWithFallback } from './assetUrl';

test('resolveAssetUrl converts root-leading paths to relative paths for GitHub Pages subfolder hosting', () => {
  assert.equal(
    resolveAssetUrl('/assets/aistudio/gurudev_logo.png'),
    './assets/aistudio/gurudev_logo.png'
  );
  assert.equal(
    resolveAssetUrl('/src/assets/images/hero.jpg'),
    './src/assets/images/hero.jpg'
  );
});

test('resolveAssetUrl preserves external http and https URLs', () => {
  assert.equal(
    resolveAssetUrl('https://firebasestorage.googleapis.com/v0/b/app/image.png?v=123'),
    'https://firebasestorage.googleapis.com/v0/b/app/image.png?v=123'
  );
  assert.equal(
    resolveAssetUrl('http://example.com/logo.png'),
    'http://example.com/logo.png'
  );
});

test('resolveAssetUrl preserves valid blob: and data: URIs and rejects truncated base64 data URIs', () => {
  assert.equal(resolveAssetUrl('blob:http://localhost:3000/xyz'), 'blob:http://localhost:3000/xyz');
  assert.equal(resolveAssetUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  // Truncated 1000-char data URI (length not divisible by 4 + WebP RIFF mismatch)
  const truncatedWebp1000 = `data:image/webp;base64,UklGRsosAABXRUJQVlA4WAoAAAAgAAAA${'A'.repeat(945)}`;
  assert.equal(truncatedWebp1000.length, 1000);
  assert.equal(resolveAssetUrl(truncatedWebp1000), '');
  // Truncated WebP landing on base64 multiple-of-4 boundary still caught by RIFF size mismatch
  const truncatedWebpAligned = `data:image/webp;base64,UklGRsosAABXRUJQVlA4WAoAAAAgAAAA${'A'.repeat(944)}`;
  assert.equal(resolveAssetUrl(truncatedWebpAligned), '');
});

test('resolveAssetUrl handles empty and undefined inputs safely', () => {
  assert.equal(resolveAssetUrl(''), '');
  assert.equal(resolveAssetUrl(null), '');
  assert.equal(resolveAssetUrl(undefined), '');
});

test('resolveAssetUrlWithFallback falls back when primary URL is truncated, whitespace, or invalid', () => {
  const truncatedWebp = `data:image/webp;base64,UklGRsosAABXRUJQVlA4WAoAAAAgAAAA${'A'.repeat(945)}`;
  assert.equal(
    resolveAssetUrlWithFallback(truncatedWebp, '/assets/aistudio/qr.jpg'),
    './assets/aistudio/qr.jpg'
  );
  assert.equal(
    resolveAssetUrlWithFallback('   ', 'https://example.com/qr.png'),
    'https://example.com/qr.png'
  );
  assert.equal(
    resolveAssetUrlWithFallback('https://example.com/custom.png', '/assets/aistudio/qr.jpg'),
    'https://example.com/custom.png'
  );
  assert.equal(resolveAssetUrlWithFallback(truncatedWebp, '   '), '');
});
