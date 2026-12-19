import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppUrl,
  calculatePricingSummary,
  computePhoneKey,
  computeOrderIdKey,
  computeTrackingKey,
  createInitialExpandedOrderMap,
  deduplicateTrackingOrders,
  filterCustomerOrders,
  formatIndianWhatsAppNumber,
  formatMaskedIndianMobile,
  formatPriceINR,
  formatWhatsAppMessage,
  generateOrderId,
  getDeliveryStatusText,
  getLiveOrderStepsState,
  getOrderProgressPercent,
  getStoredTrackingKeys,
  isOrderDetailsExpanded,
  isValidIndianWhatsAppNumber,
  isValidOrderIdFormat,
  isValidSha256HexKey,
  normalizeMobileLast10,
  normalizeOrderStatus,
  removeAuthorizedTrackingKey,
  saveAuthorizedTrackingKey,
  toggleExpandedOrderMap,
  validateDesignDetailsInput,
  validateOrderInput,
} from './orderUtils';

test('generateOrderId and isValidOrderIdFormat validate uppercase alphanumeric ID with GD prefix', () => {
  const id = generateOrderId(new Date('2026-11-25T10:00:00Z'), 4829);
  assert.equal(id, 'GD-261125-4829');
  assert.match(id, /^[A-Z0-9-]+$/);
  assert.equal(isValidOrderIdFormat(id), true);
  assert.equal(isValidOrderIdFormat('GD-261127-1001'), true);
  assert.equal(isValidOrderIdFormat('short'), false);
  assert.equal(isValidOrderIdFormat('INVALID!@#'), false);
  assert.equal(isValidOrderIdFormat(null), false);
});

test('normalizeMobileLast10, masked formatting, and Indian WhatsApp validation handle +91 formatting', () => {
  assert.equal(normalizeMobileLast10('+91 98765 43210'), '9876543210');
  assert.equal(normalizeMobileLast10('09876543210'), '9876543210');
  assert.equal(normalizeMobileLast10('9876543210'), '9876543210');

  assert.equal(isValidIndianWhatsAppNumber('+91 98765 43210'), true);
  assert.equal(isValidIndianWhatsAppNumber('9876543210'), true);
  assert.equal(isValidIndianWhatsAppNumber('09876543210'), true);
  assert.equal(isValidIndianWhatsAppNumber('1234567890'), false);
  assert.equal(isValidIndianWhatsAppNumber('+91 98765'), false);
  assert.equal(formatIndianWhatsAppNumber('9876543210'), '+91 9876543210');
  assert.equal(formatMaskedIndianMobile('+91 98765 43210'), '+91 ******3210');
});

test('computeTrackingKey and computePhoneKey produce deterministic 64-char SHA-256 hex', async () => {
  const keyA = await computeTrackingKey('GD-261125-4829', '+91 98765 43210');
  const keyB = await computeTrackingKey('gd-261125-4829', '9876543210');
  const keyDifferentMobile = await computeTrackingKey('GD-261125-4829', '9876543211');
  const keyDifferentOrder = await computeTrackingKey('GD-261125-4830', '9876543210');

  assert.equal(keyA.length, 64);
  assert.match(keyA, /^[a-f0-9]{64}$/);
  assert.equal(keyA, keyB);
  assert.notEqual(keyA, keyDifferentMobile);
  assert.notEqual(keyA, keyDifferentOrder);

  const phoneKeyA = await computePhoneKey('+91 98765 43210');
  const phoneKeyB = await computePhoneKey('9876543210');
  const phoneKeyOther = await computePhoneKey('9876543211');
  assert.equal(phoneKeyA.length, 64);
  assert.equal(phoneKeyA, phoneKeyB);
  assert.notEqual(phoneKeyA, phoneKeyOther);

  const orderIdKeyA = await computeOrderIdKey('GD-261125-4829');
  const orderIdKeyB = await computeOrderIdKey('gd-261125-4829');
  const orderIdKeyOther = await computeOrderIdKey('GD-261125-4830');
  assert.equal(orderIdKeyA.length, 64);
  assert.equal(orderIdKeyA, orderIdKeyB);
  assert.notEqual(orderIdKeyA, orderIdKeyOther);
});

test('calculatePricingSummary computes percentage and flat discounts safely', () => {
  assert.deepEqual(calculatePricingSummary(500, { discountPercent: 0, discountFlat: 0 }), {
    totalPrice: 500,
    discountAmount: 0,
    finalPayable: 500,
  });

  assert.deepEqual(calculatePricingSummary(500, { discountPercent: 10, discountFlat: 50 }), {
    totalPrice: 500,
    discountAmount: 100,
    finalPayable: 400,
  });

  assert.deepEqual(calculatePricingSummary(100, { discountPercent: 50, discountFlat: 200 }), {
    totalPrice: 100,
    discountAmount: 100,
    finalPayable: 0,
  });
});

test('validateDesignDetailsInput and validateOrderInput handle Razorpay and QR/UPI modes', () => {
  const step1Invalid = validateDesignDetailsInput({
    customerName: 'A',
    mobile: '123',
    serviceId: '',
    serviceName: '',
    designSize: '',
    language: 'Gujarati',
    designText: '',
    requirements: '   ',
    specialInstructions: '',
  });
  assert.ok(step1Invalid.customerName);
  assert.ok(step1Invalid.mobile);
  assert.ok(step1Invalid.serviceId);
  assert.ok(step1Invalid.requirements);

  // Manual QR/UPI requires UTR & checkbox
  const manualInvalid = validateOrderInput({
    customerName: 'Rakesh Patel',
    mobile: '+91 98765 43210',
    serviceId: 'instagram-post',
    serviceName: 'Instagram Post',
    designSize: '1080 x 1080 px (Square)',
    language: 'Gujarati',
    designText: 'શુભ દિવાળી',
    requirements: 'Festive gold and navy poster with shop logo',
    specialInstructions: 'Deliver PNG and PDF',
    paymentMethod: 'Scan & Pay QR',
    paymentReference: '12',
    paymentCompletedChecked: false,
  });
  assert.ok(manualInvalid.paymentReference);
  assert.ok(manualInvalid.paymentCompletedChecked);

  // Razorpay mode passes design validation without manual UTR input
  const razorpayValid = validateOrderInput({
    customerName: 'Rakesh Patel',
    mobile: '+91 98765 43210',
    serviceId: 'instagram-post',
    serviceName: 'Instagram Post',
    designSize: '1080 x 1080 px (Square)',
    language: 'Gujarati',
    designText: 'શુભ દિવાળી',
    requirements: 'Festive gold and navy poster with shop logo',
    specialInstructions: 'Deliver PNG and PDF',
    paymentMethod: 'Razorpay',
  });
  assert.deepEqual(razorpayValid, {});

  // Cash on Delivery (COD) passes validation without UTR or online payment checkbox
  const codValid = validateOrderInput({
    customerName: 'Rakesh Patel',
    mobile: '+91 98765 43210',
    serviceId: 'video-reels-edit',
    serviceName: 'Instagram Reels Editing',
    designSize: '1080 x 1920 px (Reels)',
    language: 'Gujarati',
    designText: '',
    requirements: 'Edit 30 sec reel with beat sync',
    specialInstructions: '',
    paymentMethod: 'COD',
    paymentReference: '',
    paymentCompletedChecked: false,
  });
  assert.deepEqual(codValid, {});
});

test('normalizeOrderStatus preserves legacy statuses and maps cleanly to the 4 live order progress steps', () => {
  assert.equal(normalizeOrderStatus('NEW ORDER'), 'Pending');
  assert.equal(normalizeOrderStatus('PAYMENT VERIFICATION PENDING'), 'Pending');
  assert.equal(normalizeOrderStatus('PAYMENT RECEIVED'), 'In Progress');
  assert.equal(normalizeOrderStatus('DESIGNING'), 'Processing');
  assert.equal(normalizeOrderStatus('DESIGN COMPLETED'), 'Completed');
  assert.equal(normalizeOrderStatus('DELIVERED'), 'Completed');
  assert.equal(normalizeOrderStatus('CONFIRMED'), 'Confirmed');
  assert.equal(normalizeOrderStatus('Confirmed'), 'Confirmed');
  assert.equal(normalizeOrderStatus('CANCELLED'), 'Cancelled');

  const pending = getLiveOrderStepsState('Pending', 'PAYMENT VERIFICATION PENDING');
  assert.equal(pending.currentStepIndex, 0);
  assert.equal(pending.friendlyLabel, 'Pending');
  assert.equal(pending.steps.length, 4);
  assert.equal(getOrderProgressPercent('Pending'), 25);

  const confirmed = getLiveOrderStepsState('Confirmed', 'Pending');
  assert.equal(confirmed.currentStepIndex, 0);
  assert.equal(confirmed.friendlyLabel, 'Confirmed');
  assert.equal(getOrderProgressPercent('Confirmed'), 35);

  const inProgress = getLiveOrderStepsState('In Progress', 'PAYMENT VERIFIED');
  assert.equal(inProgress.currentStepIndex, 1);
  assert.equal(inProgress.friendlyLabel, 'In Progress');
  assert.equal(getOrderProgressPercent('In Progress'), 50);

  const processing = getLiveOrderStepsState('Processing', 'PAYMENT VERIFIED');
  assert.equal(processing.currentStepIndex, 2);
  assert.equal(processing.friendlyLabel, 'Processing');
  assert.equal(getOrderProgressPercent('Processing'), 75);

  const completed = getLiveOrderStepsState('Completed', 'PAYMENT VERIFIED');
  assert.equal(completed.currentStepIndex, 3);
  assert.equal(completed.friendlyLabel, 'Completed');
  assert.equal(completed.steps.every((s) => s.completed), true);
  assert.equal(getOrderProgressPercent('Completed'), 100);

  const cancelled = getLiveOrderStepsState('Cancelled');
  assert.equal(cancelled.isCancelled, true);
  assert.equal(getOrderProgressPercent('Cancelled'), 0);
});

test('filterCustomerOrders filters by status and searches Order ID, Customer Name, and Mobile Number', () => {
  const sample = [
    { orderId: 'GD-261127-1001', customerName: 'Rakesh Patel', status: 'Pending', maskedMobile: '+91 ******3210' },
    { orderId: 'GD-261127-1002', customerName: 'Kiran Shah', status: 'Completed', maskedMobile: '+91 ******9988' },
    { orderId: 'GD-261127-1003', customerName: 'Meera Joshi', status: 'DELIVERED', maskedMobile: '+91 ******3210' },
  ];

  assert.equal(filterCustomerOrders(sample, { statusFilter: 'All', searchQuery: '' }).length, 3);
  assert.equal(filterCustomerOrders(sample, { statusFilter: 'Completed', searchQuery: '' }).length, 2);
  assert.equal(
    filterCustomerOrders(sample, { statusFilter: 'All', searchQuery: 'kiran' })[0]?.orderId,
    'GD-261127-1002'
  );
  assert.equal(
    filterCustomerOrders(sample, { statusFilter: 'All', searchQuery: '1001' })[0]?.customerName,
    'Rakesh Patel'
  );
  assert.equal(
    filterCustomerOrders(sample, {
      statusFilter: 'All',
      searchQuery: '9876543210',
      verifiedMobile: '+91 9876543210',
    }).length,
    3
  );
  assert.equal(
    filterCustomerOrders(sample, { statusFilter: 'All', searchQuery: '9988' })[0]?.orderId,
    'GD-261127-1002'
  );
});

test('formatWhatsAppMessage and buildWhatsAppUrl include order ID, price, payment details, and requirements', () => {
  const msg = formatWhatsAppMessage({
    brandName: 'gurudev_designs',
    orderId: 'GD-261125-4829',
    customerName: 'Rakesh Patel',
    mobile: '9876543210',
    serviceName: 'લગ્નની આમંત્રણ પત્રિકા',
    servicePrice: 599,
    discountAmount: 50,
    finalAmount: 549,
    paymentMethod: 'Razorpay',
    paymentReference: 'pay_RZP123456',
    paymentStatus: 'PAYMENT VERIFIED',
    designSize: 'A4 Portrait',
    language: 'Gujarati',
    requirements: 'Royal gold wedding invite',
    designText: 'શુભ વિવાહ',
    specialInstructions: 'Include Ganesh motif',
  });

  assert.ok(msg.includes('Order ID: GD-261125-4829'));
  assert.ok(msg.includes('Customer Name: Rakesh Patel'));
  assert.ok(msg.includes('Price: ₹549'));
  assert.ok(msg.includes('Razorpay Payment ID: pay_RZP123456'));
  assert.ok(msg.includes('Payment Status: PAYMENT VERIFIED'));

  const url = buildWhatsAppUrl('98765 43210', msg);
  assert.ok(url.startsWith('https://wa.me/919876543210?text='));

  const codMsg = formatWhatsAppMessage({
    brandName: 'Gurudev Studio',
    orderId: 'GD-261125-9001',
    customerName: 'Asha Patel',
    mobile: '9876543210',
    serviceName: 'Wedding Shooting & Highlight',
    servicePrice: 2500,
    discountAmount: 0,
    finalAmount: 2500,
    paymentMethod: 'COD',
    paymentReference: '',
    paymentStatus: 'Pending',
    designSize: 'Custom',
    language: 'Gujarati',
    requirements: 'Full day wedding shoot coverage',
    designText: '',
    specialInstructions: '',
  });
  assert.ok(codMsg.includes('Payment Method: COD'));
  assert.ok(codMsg.includes('Payment Mode: Cash on Delivery (Pay on Delivery)'));
  assert.ok(codMsg.includes('Payment Status: Pending'));
  assert.equal(codMsg.includes('UTR'), false);
});

test('getDeliveryStatusText and formatPriceINR handle states cleanly', () => {
  assert.equal(
    getDeliveryStatusText('Pending'),
    'Pending — Awaiting Studio Review'
  );
  assert.equal(
    getDeliveryStatusText('Confirmed'),
    'Confirmed — Cash on Delivery Order Confirmed'
  );
  assert.equal(getDeliveryStatusText('In Progress'), 'In Progress — Designer Assigned & Working');
  assert.equal(getDeliveryStatusText('Processing'), 'Processing — Finalizing Artwork & Quality Check');
  assert.equal(getDeliveryStatusText('Completed'), 'Completed — Order Finished Successfully');
  assert.equal(formatPriceINR(499), '₹499');
});

test('saveAuthorizedTrackingKey, getStoredTrackingKeys, and removeAuthorizedTrackingKey persist validated keys cleanly', () => {
  const store = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = mockWindow;

  try {
    const key1 = 'a'.repeat(64);
    const key2 = 'b'.repeat(64);
    assert.equal(isValidSha256HexKey(key1), true);
    assert.equal(isValidSha256HexKey('invalid-key'), false);

    assert.deepEqual(getStoredTrackingKeys(), []);
    saveAuthorizedTrackingKey('invalid-key');
    assert.deepEqual(getStoredTrackingKeys(), []);

    saveAuthorizedTrackingKey(key1);
    saveAuthorizedTrackingKey(key2);
    saveAuthorizedTrackingKey(key1);
    assert.deepEqual(getStoredTrackingKeys(), [key1, key2]);

    removeAuthorizedTrackingKey(key2);
    assert.deepEqual(getStoredTrackingKeys(), [key1]);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('Order details default to collapsed (false) and toggle independently per Order Card', () => {
  const initial = createInitialExpandedOrderMap();
  assert.deepEqual(initial, {});
  assert.equal(isOrderDetailsExpanded(initial, 'GD-261128-1001'), false);
  assert.equal(isOrderDetailsExpanded(initial, 'GD-261128-1002'), false);

  const afterOpenFirst = toggleExpandedOrderMap(initial, 'GD-261128-1001');
  assert.equal(isOrderDetailsExpanded(afterOpenFirst, 'GD-261128-1001'), true);
  assert.equal(isOrderDetailsExpanded(afterOpenFirst, 'GD-261128-1002'), false);

  const afterOpenSecond = toggleExpandedOrderMap(afterOpenFirst, 'GD-261128-1002');
  assert.equal(isOrderDetailsExpanded(afterOpenSecond, 'GD-261128-1001'), true);
  assert.equal(isOrderDetailsExpanded(afterOpenSecond, 'GD-261128-1002'), true);

  const afterCloseFirst = toggleExpandedOrderMap(afterOpenSecond, 'GD-261128-1001');
  assert.equal(isOrderDetailsExpanded(afterCloseFirst, 'GD-261128-1001'), false);
  assert.equal(isOrderDetailsExpanded(afterCloseFirst, 'GD-261128-1002'), true);
});

test('deduplicateTrackingOrders removes duplicate Order IDs and blank IDs for unique React keys', () => {
  const deduped = deduplicateTrackingOrders([
    { orderId: 'GD-261128-1001', customerName: 'First' },
    { orderId: 'gd-261128-1001', customerName: 'Duplicate Case' },
    { orderId: '', customerName: 'Missing ID' },
    { customerName: 'Undefined ID' },
    { orderId: 'GD-261128-1002', customerName: 'Second' },
  ]);
  assert.deepEqual(deduped, [
    { orderId: 'GD-261128-1001', customerName: 'First' },
    { orderId: 'GD-261128-1002', customerName: 'Second' },
  ]);
});


