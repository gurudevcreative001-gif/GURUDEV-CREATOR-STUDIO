import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearExpiredLoadingEntries,
  createInitialLoadingSnapshot,
  pushLoadingEntry,
  removeLoadingEntry,
} from './loadingTracker.ts';

test('loadingTracker manages concurrent reference-counted entries cleanly', () => {
  let state = createInitialLoadingSnapshot();
  assert.equal(state.isLoading, false);
  assert.equal(state.count, 0);

  state = pushLoadingEntry(state, 'boot', 'Loading Gurudev Studio...', 1000);
  assert.equal(state.isLoading, true);
  assert.equal(state.count, 1);
  assert.equal(state.currentMessage, 'Loading Gurudev Studio...');

  state = pushLoadingEntry(state, 'orders', 'Syncing orders...', 1100);
  assert.equal(state.count, 2);
  assert.equal(state.currentMessage, 'Syncing orders...');

  // Removing second reverts message to first active entry
  state = removeLoadingEntry(state, 'orders');
  assert.equal(state.isLoading, true);
  assert.equal(state.count, 1);
  assert.equal(state.currentMessage, 'Loading Gurudev Studio...');

  // Removing unknown id is safe no-op
  state = removeLoadingEntry(state, 'does-not-exist');
  assert.equal(state.count, 1);

  // Removing last clears loading state
  state = removeLoadingEntry(state, 'boot');
  assert.equal(state.isLoading, false);
  assert.equal(state.count, 0);
  assert.equal(state.currentMessage, '');
});

test('clearExpiredLoadingEntries prevents stuck loaders after timeout', () => {
  let state = createInitialLoadingSnapshot();
  state = pushLoadingEntry(state, 'stale', 'Stuck request', 1000);
  state = pushLoadingEntry(state, 'fresh', 'Active upload', 25000);

  const cleaned = clearExpiredLoadingEntries(state, 20000, 30000);
  assert.equal(cleaned.count, 1);
  assert.equal(cleaned.entries[0].id, 'fresh');
  assert.equal(cleaned.currentMessage, 'Active upload');
});
