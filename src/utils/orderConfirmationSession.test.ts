import test from 'node:test';
import assert from 'node:assert/strict';
import type { ConfirmedOrderSummary } from '../types/design.ts';
import {
  clearActiveOrderConfirmation,
  getConfirmationOrderStatusDisplay,
  loadActiveOrderConfirmation,
  saveActiveOrderConfirmation,
  type SessionStorageLike,
} from './orderConfirmationSession.ts';

function createMemorySessionStorage(): SessionStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

const SAMPLE_SUMMARY: ConfirmedOrderSummary = {
  orderId: 'GD-261218-9001',
  trackingKey: 'a'.repeat(64),
  customerName: 'Aarav Patel',
  mobile: '9876543210',
  serviceName: 'Instagram Reel Edit',
  serviceCategory: 'Video Editing',
  quantity: 2,
  servicePrice: 999,
  discountAmount: 200,
  finalAmount: 799,
  paymentMethod: 'COD',
  paymentReference: '',
  paymentStatus: 'Pending',
  orderStatus: 'Pending',
  orderDateLabel: '18 Dec 2026, 10:15 pm',
  whatsappUrl: 'https://wa.me/916353894486',
};

test('saveActiveOrderConfirmation and loadActiveOrderConfirmation preserve order confirmation across refresh', () => {
  const storage = createMemorySessionStorage();
  const t0 = 1_700_000_000_000;

  saveActiveOrderConfirmation(SAMPLE_SUMMARY, 5, storage, t0);

  // Immediately after refresh (2s elapsed) -> 3s remaining
  const loadedAt2s = loadActiveOrderConfirmation(storage, t0 + 2000);
  assert.ok(loadedAt2s);
  assert.equal(loadedAt2s.summary.orderId, 'GD-261218-9001');
  assert.equal(loadedAt2s.summary.quantity, 2);
  assert.equal(loadedAt2s.remainingSeconds, 3);

  // Expired confirmation (> 5 min) is safely cleared
  assert.equal(loadActiveOrderConfirmation(storage, t0 + 6 * 60 * 1000), null);
});

test('clearActiveOrderConfirmation clears stored confirmation cleanly', () => {
  const storage = createMemorySessionStorage();
  saveActiveOrderConfirmation(SAMPLE_SUMMARY, 5, storage, 1_700_000_000_000);
  clearActiveOrderConfirmation(storage);
  assert.equal(loadActiveOrderConfirmation(storage, 1_700_000_001_000), null);
});

test('getConfirmationOrderStatusDisplay maps Pending, Processing, Completed, Cancelled accurately', () => {
  assert.equal(getConfirmationOrderStatusDisplay('Pending').label, 'Pending');
  assert.equal(getConfirmationOrderStatusDisplay('In Progress').label, 'Processing');
  assert.equal(getConfirmationOrderStatusDisplay('Processing').label, 'Processing');
  assert.equal(getConfirmationOrderStatusDisplay('Completed').label, 'Completed');
  assert.equal(getConfirmationOrderStatusDisplay('Cancelled').label, 'Cancelled');
  assert.equal(getConfirmationOrderStatusDisplay('Confirmed').label, 'Confirmed');
});
