import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendTrackingHistoryEntry,
  buildDetailedUpdateFeed,
  buildHorizontalMilestones,
  buildOrderTrackingLink,
  buildTimelineSteps,
  combineLocalDateAndTimeToIso,
  computeOrderDashboardCounts,
  extractIndianMobileFromSearch,
  extractOrderIdFromSearchInput,
  formatOrderRelativeTime,
  getOrderStatusBadgeClass,
  getStageProgressPercent,
  isValidExternalHttpUrl,
  isVideoMediaUrl,
  mapOrderStatusToStage,
  mapStageToOrderStatus,
  matchesOrderSearchQuery,
  matchesPremiumStatusFilter,
  resolveOrderCardDisplayFields,
  splitDateAndTimeLabels,
} from './orderTrackingTimeline.ts';

test('extractOrderIdFromSearchInput parses raw Order IDs, hashes, and full Order Links', () => {
  assert.equal(extractOrderIdFromSearchInput('gd-261127-4829'), 'GD-261127-4829');
  assert.equal(extractOrderIdFromSearchInput('#GD-261127-4829'), 'GD-261127-4829');
  assert.equal(
    extractOrderIdFromSearchInput('https://example.com/?track=GD-261127-4829'),
    'GD-261127-4829'
  );
  assert.equal(
    extractOrderIdFromSearchInput('https://example.com/my-orders?orderId=gd-261127-9999&foo=1'),
    'GD-261127-9999'
  );
  assert.equal(
    extractOrderIdFromSearchInput('My order is GD-261218-1234 please check'),
    'GD-261218-1234'
  );
  assert.equal(extractOrderIdFromSearchInput('not-an-order-?'), '');
  assert.equal(extractOrderIdFromSearchInput(''), '');
});

test('buildOrderTrackingLink encodes orderId safely', () => {
  assert.equal(
    buildOrderTrackingLink('https://studio.example.com/', 'gd-261127-4829'),
    'https://studio.example.com/?track=GD-261127-4829'
  );
});

test('appendTrackingHistoryEntry preserves old statuses, messages, and timestamps immutably', () => {
  const first = appendTrackingHistoryEntry([], {
    stage: 'order_confirmed',
    status: 'Confirmed',
    message: 'Order received',
    timestamp: '2026-12-01T10:00:00.000Z',
  });
  assert.equal(first.length, 1);

  const second = appendTrackingHistoryEntry(first, {
    stage: 'processing_started',
    status: 'In Progress',
    message: 'Review started',
    timestamp: '2026-12-01T11:30:00.000Z',
  });
  assert.equal(second.length, 2);
  assert.equal(second[0].stage, 'order_confirmed');
  assert.equal(second[0].timestamp, '2026-12-01T10:00:00.000Z');
  assert.equal(second[0].message, 'Order received');
  assert.equal(second[1].stage, 'processing_started');
  assert.equal(second[1].timestamp, '2026-12-01T11:30:00.000Z');
  assert.equal(first.length, 1, 'original array must not be mutated');
});

test('appendTrackingHistoryEntry caps history safely at 50 while keeping the first entry', () => {
  let history = appendTrackingHistoryEntry([], {
    stage: 'order_confirmed',
    message: 'Initial',
    timestamp: '2026-12-01T00:00:00.000Z',
  });
  for (let i = 1; i <= 60; i += 1) {
    history = appendTrackingHistoryEntry(history, {
      stage: 'editing_in_progress',
      message: `Update ${i}`,
      timestamp: `2026-12-02T00:${String(i % 60).padStart(2, '0')}:00.000Z`,
    });
  }
  assert.equal(history.length, 50);
  assert.equal(history[0].message, 'Initial');
  assert.equal(history[history.length - 1].message, 'Update 60');
});

test('buildTimelineSteps computes all 6 stages accurately from history and legacy orders', () => {
  const history = appendTrackingHistoryEntry(
    appendTrackingHistoryEntry([], {
      stage: 'order_confirmed',
      message: 'Confirmed ok',
      timestamp: '2026-12-01T09:00:00.000Z',
    }),
    {
      stage: 'editing_started',
      message: 'Designer working',
      timestamp: '2026-12-01T12:00:00.000Z',
    }
  );
  const view = buildTimelineSteps({
    status: 'In Progress',
    trackingStage: 'editing_started',
    trackingHistory: history,
  });
  assert.equal(view.steps.length, 6);
  assert.equal(view.currentStage, 'editing_started');
  assert.equal(view.currentStageIndex, 2);
  assert.equal(view.progressPercent, 50);
  assert.equal(view.steps[0].completed, true);
  assert.equal(view.steps[1].completed, true);
  assert.equal(view.steps[2].completed, true);
  assert.equal(view.steps[2].active, true);
  assert.equal(view.steps[2].message, 'Designer working');
  assert.equal(view.steps[3].completed, false);
  assert.equal(view.steps[5].shortLabel, 'Delivered');

  // Cancelled order yields 0% progress and no completed dots
  const cancelled = buildTimelineSteps({ status: 'Cancelled' });
  assert.equal(cancelled.isCancelled, true);
  assert.equal(cancelled.progressPercent, 0);
  assert.equal(cancelled.steps.some((s) => s.completed), false);
});

test('stage/status mappings and progress percentages stay consistent', () => {
  assert.equal(mapOrderStatusToStage('Completed'), 'completed');
  assert.equal(mapOrderStatusToStage('Processing'), 'editing_in_progress');
  assert.equal(mapOrderStatusToStage('In Progress'), 'processing_started');
  assert.equal(mapOrderStatusToStage('Confirmed'), 'order_confirmed');
  assert.equal(mapStageToOrderStatus('delivered'), 'Completed');
  assert.equal(mapStageToOrderStatus('editing_started'), 'In Progress');
  assert.equal(getStageProgressPercent('delivered', 'Completed'), 100);
  assert.equal(getStageProgressPercent('completed', 'Cancelled'), 0);
});

test('computeOrderDashboardCounts aggregates Total, Completed, Active, and status buckets accurately', () => {
  const counts = computeOrderDashboardCounts([
    { status: 'Pending' },
    { status: 'Confirmed' },
    { status: 'In Progress' },
    { status: 'Processing' },
    { status: 'Completed' },
    { status: 'Completed' },
    { status: 'Cancelled' },
  ]);
  assert.deepEqual(counts, {
    total: 7,
    completed: 2,
    active: 4,
    pending: 1,
    confirmed: 1,
    inProgress: 1,
    processing: 1,
    cancelled: 1,
  });
});

test('buildHorizontalMilestones maps 6 stages onto the 3 Flipkart-style milestones accurately', () => {
  const confirmedOnly = buildHorizontalMilestones({
    status: 'Confirmed',
    trackingStage: 'order_confirmed',
  });
  assert.equal(confirmedOnly.lineProgressPercent, 0);
  assert.equal(confirmedOnly.milestones[0].state, 'current');
  assert.equal(confirmedOnly.milestones[1].state, 'pending');
  assert.equal(confirmedOnly.milestones[2].state, 'pending');

  const editing = buildHorizontalMilestones({
    status: 'In Progress',
    trackingStage: 'editing_started',
    trackingHistory: [
      {
        stage: 'order_confirmed',
        status: 'Confirmed',
        title: 'ઓર્ડરની ખાતરી થઈ',
        message: 'તમારો ઓર્ડર થઈ ગયો.',
        timestamp: '2026-12-10T10:00:00.000Z',
      },
      {
        stage: 'editing_started',
        status: 'In Progress',
        title: 'Editing Started',
        message: 'તમારા ઓર્ડર પર એડિટિંગનું કામ શરૂ થયું છે.',
        timestamp: '2026-12-10T14:30:00.000Z',
      },
    ],
  });
  assert.equal(editing.lineProgressPercent, 50);
  assert.equal(editing.milestones[0].state, 'completed');
  assert.equal(editing.milestones[1].state, 'current');
  assert.equal(editing.milestones[2].state, 'pending');
  assert.equal(editing.currentMessage, 'તમારા ઓર્ડર પર એડિટિંગનું કામ શરૂ થયું છે.');

  const delivered = buildHorizontalMilestones({
    status: 'Completed',
    trackingStage: 'delivered',
  });
  assert.equal(delivered.lineProgressPercent, 100);
  assert.equal(delivered.milestones[0].state, 'completed');
  assert.equal(delivered.milestones[1].state, 'completed');
  assert.equal(delivered.milestones[2].state, 'completed');

  const cancelled = buildHorizontalMilestones({ status: 'Cancelled' });
  assert.equal(cancelled.isCancelled, true);
  assert.equal(cancelled.lineProgressPercent, 0);
});

test('buildDetailedUpdateFeed preserves every history entry and falls back cleanly for legacy orders', () => {
  const history = [
    {
      stage: 'order_confirmed' as const,
      status: 'Confirmed' as const,
      title: 'ઓર્ડરની ખાતરી થઈ',
      message: 'તમારો ઓર્ડર થઈ ગયો.',
      timestamp: '2026-12-11T08:00:00.000Z',
    },
    {
      stage: 'editing_started' as const,
      status: 'In Progress' as const,
      title: 'Editing Started',
      message: 'તમારા ઓર્ડર પર એડિટિંગનું કામ શરૂ થયું છે.',
      timestamp: '2026-12-11T10:15:00.000Z',
    },
  ];
  const feed = buildDetailedUpdateFeed({
    status: 'In Progress',
    trackingStage: 'editing_started',
    trackingHistory: history,
  });
  assert.equal(feed.length, 2);
  assert.equal(feed[0].isLatest, false);
  assert.equal(feed[1].isLatest, true);
  assert.equal(feed[0].message, 'તમારો ઓર્ડર થઈ ગયો.');
  assert.equal(feed[1].message, 'તમારા ઓર્ડર પર એડિટિંગનું કામ શરૂ થયું છે.');

  const legacyFeed = buildDetailedUpdateFeed({
    status: 'Completed',
    createdAt: '2026-12-01T09:00:00.000Z',
  });
  assert.ok(legacyFeed.length >= 1);
  assert.equal(legacyFeed[legacyFeed.length - 1].isLatest, true);
});

test('splitDateAndTimeLabels and combineLocalDateAndTimeToIso handle custom date/time safely', () => {
  const iso = combineLocalDateAndTimeToIso('2026-12-18', '14:30');
  assert.ok(iso && iso.endsWith('Z'));
  assert.equal(combineLocalDateAndTimeToIso('', '14:30'), undefined);
  assert.equal(combineLocalDateAndTimeToIso('not-a-date', '99:99'), undefined);

  const parts = splitDateAndTimeLabels('2026-12-18T14:30:00.000Z');
  assert.ok(parts.dateLabel.length > 0);
  assert.ok(parts.timeLabel.length > 0);
  assert.deepEqual(splitDateAndTimeLabels(''), { dateLabel: '', timeLabel: '' });
});

test('matchesPremiumStatusFilter handles all 6 dashboard filter tabs and Confirmed COD orders', () => {
  assert.equal(matchesPremiumStatusFilter('Pending', 'All'), true);
  assert.equal(matchesPremiumStatusFilter('Pending', 'Pending'), true);
  assert.equal(matchesPremiumStatusFilter('Pending', 'Completed'), false);
  assert.equal(matchesPremiumStatusFilter('In Progress', 'In Progress'), true);
  assert.equal(matchesPremiumStatusFilter('Confirmed', 'In Progress'), true);
  assert.equal(matchesPremiumStatusFilter('Processing', 'Processing'), true);
  assert.equal(matchesPremiumStatusFilter('Completed', 'Completed'), true);
  assert.equal(matchesPremiumStatusFilter('Cancelled', 'Cancelled'), true);
});

test('resolveOrderCardDisplayFields resolves quantity, startCount, orderLink, and pricing safely', () => {
  const legacy = resolveOrderCardDisplayFields(
    {
      orderId: 'GD-261218-1001',
      status: 'In Progress',
      servicePrice: 599,
      finalAmount: 499,
      createdAt: '2026-12-18T09:15:00.000Z',
    },
    'https://studio.example.com'
  );
  assert.equal(legacy.quantity, 1);
  assert.equal(legacy.startCount, 0);
  assert.equal(legacy.totalCharge, 499);
  assert.equal(legacy.orderLink, 'https://studio.example.com/?track=GD-261218-1001');
  assert.ok(legacy.dateLabel.length > 0);
  assert.ok(legacy.timeLabel.length > 0);

  const custom = resolveOrderCardDisplayFields(
    {
      orderId: 'GD-261218-2002',
      status: 'Completed',
      servicePrice: 1200,
      quantity: 3,
      startCount: 150,
      orderLink: 'https://instagram.com/reel/abc123',
      deliveryStatus: 'Completed & Delivered cleanly',
    },
    'https://studio.example.com'
  );
  assert.equal(custom.quantity, 3);
  assert.equal(custom.startCount, 150);
  assert.equal(custom.totalCharge, 1200);
  assert.equal(custom.orderLink, 'https://instagram.com/reel/abc123');
  assert.equal(custom.customerOrderLink, 'https://instagram.com/reel/abc123');
  assert.equal(custom.trackingLink, 'https://studio.example.com/?track=GD-261218-2002');
  assert.equal(custom.statusMessage, 'Completed & Delivered cleanly');
});

test('getOrderStatusBadgeClass uses Blue Pending, Orange Active, Green Completed, and Rose Cancelled', () => {
  assert.match(getOrderStatusBadgeClass('Pending'), /blue/i);
  assert.match(getOrderStatusBadgeClass('In Progress'), /orange/i);
  assert.match(getOrderStatusBadgeClass('Processing'), /orange/i);
  assert.match(getOrderStatusBadgeClass('Confirmed'), /orange/i);
  assert.match(getOrderStatusBadgeClass('Completed'), /15803D|E7F8EE/i);
  assert.match(getOrderStatusBadgeClass('Cancelled'), /rose/i);
});

test('extractIndianMobileFromSearch and matchesOrderSearchQuery handle Order IDs, Order Links, and WhatsApp numbers', () => {
  assert.equal(extractIndianMobileFromSearch('9876543210'), '9876543210');
  assert.equal(extractIndianMobileFromSearch('+91 98765 43210'), '9876543210');
  assert.equal(extractIndianMobileFromSearch('GD-261218-1001'), '');
  assert.equal(extractIndianMobileFromSearch('https://instagram.com/p/1234567890'), '');

  const sampleOrder = {
    orderId: 'GD-261218-5501',
    orderLink: 'https://instagram.com/reel/navratri-garba',
    serviceName: 'Instagram Reel Editing',
    serviceCategory: 'Video Editing',
    customerName: 'Rohan Patel',
    maskedMobile: 'XXXXXX3210',
  };

  assert.equal(matchesOrderSearchQuery(sampleOrder, 'GD-261218-5501'), true);
  assert.equal(matchesOrderSearchQuery(sampleOrder, 'navratri-garba'), true);
  assert.equal(matchesOrderSearchQuery(sampleOrder, 'GD-999999-0000'), false);
  assert.equal(matchesOrderSearchQuery(sampleOrder, '9876543210', '9876543210'), true);
});

test('isVideoMediaUrl and isValidExternalHttpUrl classify media and external links safely', () => {
  assert.equal(isVideoMediaUrl('https://cdn.example.com/uploads/clip.mp4?token=123'), true);
  assert.equal(isVideoMediaUrl('/api/orders/media/file.MP4'), true);
  assert.equal(isVideoMediaUrl('https://cdn.example.com/uploads/banner.webp'), false);

  assert.equal(isValidExternalHttpUrl('https://instagram.com/reel/abc'), true);
  assert.equal(isValidExternalHttpUrl('http://example.com/file'), true);
  assert.equal(isValidExternalHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidExternalHttpUrl('not-a-url'), false);
});

test('formatOrderRelativeTime returns seconds, minutes, hours, and fallback dates cleanly', () => {
  const base = Date.parse('2026-12-18T12:00:00.000Z');
  assert.equal(formatOrderRelativeTime('2026-12-18T11:59:58.000Z', base), 'Just now');
  assert.equal(formatOrderRelativeTime('2026-12-18T11:59:52.000Z', base), '8 seconds ago');
  assert.equal(formatOrderRelativeTime('2026-12-18T11:57:00.000Z', base), '3 minutes ago');
  assert.equal(formatOrderRelativeTime('2026-12-18T10:00:00.000Z', base), '2 hours ago');
  assert.equal(formatOrderRelativeTime('2026-12-16T12:00:00.000Z', base), '2 days ago');
  assert.equal(formatOrderRelativeTime('', base), 'Just now');
});

