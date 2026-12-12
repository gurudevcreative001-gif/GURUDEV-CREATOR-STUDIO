import test from 'node:test';
import assert from 'node:assert/strict';
import { extractHtmlAssetSignature, shouldReloadForServerBuild } from './liveSync';

test('extractHtmlAssetSignature detects changed JS/CSS asset hashes across builds', () => {
  const v1 = `<!doctype html><html><head><script type="module" src="/assets/index-111aaa.js"></script><link rel="stylesheet" href="/assets/index-111bbb.css"></head></html>`;
  const v2 = `<!doctype html><html><head><script type="module" src="/assets/index-222ccc.js"></script><link rel="stylesheet" href="/assets/index-222ddd.css"></head></html>`;

  const sig1 = extractHtmlAssetSignature(v1);
  const sig2 = extractHtmlAssetSignature(v2);

  assert.notEqual(sig1, '');
  assert.notEqual(sig1, sig2);
});

test('shouldReloadForServerBuild returns true only when build fingerprint changes', () => {
  assert.equal(shouldReloadForServerBuild(null, 'abc'), false);
  assert.equal(shouldReloadForServerBuild('abc', null), false);
  assert.equal(shouldReloadForServerBuild('abc', 'abc'), false);
  assert.equal(shouldReloadForServerBuild('abc', 'xyz'), true);
});
