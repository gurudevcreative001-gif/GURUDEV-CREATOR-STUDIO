import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedProxyMediaUrl } from './mediaProxy.ts';

test('isAllowedProxyMediaUrl permits Firebase Storage URLs for the studio bucket', () => {
  assert.equal(
    isAllowedProxyMediaUrl(
      'https://firebasestorage.googleapis.com/v0/b/mercurial-region-hct7q.firebasestorage.app/o/public-assets%2Fservices%2Fdemo.webp?alt=media&token=abc'
    ),
    true
  );
  assert.equal(
    isAllowedProxyMediaUrl(
      'https://storage.googleapis.com/mercurial-region-hct7q.firebasestorage.app/public-assets/services/demo.webp'
    ),
    true
  );
});

test('isAllowedProxyMediaUrl rejects SSRF attempts, non-HTTPS URLs, and other buckets', () => {
  assert.equal(isAllowedProxyMediaUrl('http://127.0.0.1:3000/secret'), false);
  assert.equal(isAllowedProxyMediaUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(
    isAllowedProxyMediaUrl(
      'https://firebasestorage.googleapis.com/v0/b/other-project.appspot.com/o/file.png'
    ),
    false
  );
  assert.equal(isAllowedProxyMediaUrl('https://evil.example.com/payload.png'), false);
});

test('isAllowedProxyMediaUrl permits configured HTTPS R2 public origin only', () => {
  const r2Origin = 'https://cdn.gurudevdesigns.com';
  assert.equal(
    isAllowedProxyMediaUrl('https://cdn.gurudevdesigns.com/services/poster.webp', [r2Origin]),
    true
  );
  assert.equal(
    isAllowedProxyMediaUrl('https://other.gurudevdesigns.com/services/poster.webp', [r2Origin]),
    false
  );
});
