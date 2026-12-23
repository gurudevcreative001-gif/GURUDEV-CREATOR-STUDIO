import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRazorpayOrderPayload,
  convertInrToPaise,
  detectRazorpayKeyMode,
  evaluateVerifiedRazorpayPayment,
  isValidRazorpayOrderId,
  isValidRazorpayPaymentId,
  isValidRazorpaySignatureHex,
  maskRazorpayKeyId,
  sanitizeReceiptId,
} from './razorpayUtils';

test('detectRazorpayKeyMode distinguishes live, test, unknown, and unconfigured keys', () => {
  assert.equal(detectRazorpayKeyMode('rzp_live_U4SyN8nUIP78f6'), 'live');
  assert.equal(detectRazorpayKeyMode('rzp_test_1234567890abcd'), 'test');
  assert.equal(detectRazorpayKeyMode('custom_key_123'), 'unknown');
  assert.equal(detectRazorpayKeyMode(''), 'unconfigured');
  assert.equal(detectRazorpayKeyMode(undefined), 'unconfigured');
});

test('maskRazorpayKeyId masks middle characters safely for UI status display', () => {
  assert.equal(maskRazorpayKeyId('rzp_live_U4SyN8nUIP78f6'), 'rzp_live_U4••••78f6');
  assert.equal(maskRazorpayKeyId(''), '');
});

test('convertInrToPaise enforces bounds and converts INR to integer paise', () => {
  assert.equal(convertInrToPaise(399), 39900);
  assert.equal(convertInrToPaise(1), 100);
  assert.equal(convertInrToPaise(0), null);
  assert.equal(convertInrToPaise(-50), null);
  assert.equal(convertInrToPaise(1_000_001), null);
  assert.equal(convertInrToPaise(Number.NaN), null);
});

test('sanitizeReceiptId formats valid receipt IDs and rejects short inputs', () => {
  assert.equal(sanitizeReceiptId(' gd-261219-4829 '), 'GD-261219-4829');
  assert.equal(sanitizeReceiptId('ab'), null);
});

test('Razorpay ID and signature format validators accept valid tokens and reject tampered ones', () => {
  assert.equal(isValidRazorpayOrderId('order_Q8xK9pLm123456'), true);
  assert.equal(isValidRazorpayOrderId('pay_Q8xK9pLm123456'), false);
  assert.equal(isValidRazorpayPaymentId('pay_Q8xK9pLm123456'), true);
  assert.equal(isValidRazorpayPaymentId('order_Q8xK9pLm123456'), false);
  assert.equal(isValidRazorpaySignatureHex('a'.repeat(64)), true);
  assert.equal(isValidRazorpaySignatureHex('z'.repeat(64)), false);
});

test('buildRazorpayOrderPayload creates INR payload with paise amount and promo notes', () => {
  const payload = buildRazorpayOrderPayload({
    amountInInr: 249,
    receipt: 'gd-261219-9001',
    serviceId: 'business-poster',
    serviceName: 'Business Poster',
    customerName: 'Rakesh Patel',
    promoCode: 'fest50',
  });
  assert.ok(payload);
  assert.equal(payload.amount, 24900);
  assert.equal(payload.currency, 'INR');
  assert.equal(payload.receipt, 'GD-261219-9001');
  assert.equal(payload.payment_capture, 1);
  assert.equal(payload.notes.promoCode, 'FEST50');
});

test('evaluateVerifiedRazorpayPayment enforces order match, INR currency, paise match, and captured status', () => {
  assert.deepEqual(
    evaluateVerifiedRazorpayPayment({
      paymentData: {
        order_id: 'order_ABC123456',
        currency: 'INR',
        amount: 39900,
        status: 'captured',
      },
      expectedOrderId: 'order_ABC123456',
      expectedAmountPaise: 39900,
    }),
    { ok: true, paymentStatus: 'PAYMENT VERIFIED' }
  );

  const tampered = evaluateVerifiedRazorpayPayment({
    paymentData: {
      order_id: 'order_ABC123456',
      currency: 'INR',
      amount: 100,
      status: 'captured',
    },
    expectedOrderId: 'order_ABC123456',
    expectedAmountPaise: 39900,
  });
  assert.equal(tampered.ok, false);
  assert.equal(tampered.paymentStatus, 'PAYMENT FAILED');

  const uncaptured = evaluateVerifiedRazorpayPayment({
    paymentData: {
      order_id: 'order_ABC123456',
      currency: 'INR',
      amount: 39900,
      status: 'failed',
    },
    expectedOrderId: 'order_ABC123456',
    expectedAmountPaise: 39900,
  });
  assert.equal(uncaptured.ok, false);
  assert.equal(uncaptured.paymentStatus, 'PAYMENT FAILED');
});
