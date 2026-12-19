import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAdminOrderStats,
  computeOrderAnalyticsSeries,
  mergeUniqueCustomerAlerts,
} from './adminStats';

test('computeAdminOrderStats computes real-time revenue, paid orders, unique customers, and status counts', () => {
  const stats = computeAdminOrderStats(
    [
      {
        status: 'Pending',
        paymentStatus: 'PAYMENT VERIFICATION PENDING',
        mobile: '+91 98765 43210',
        customerName: 'Rakesh Patel',
        finalAmount: 299,
      },
      {
        status: 'In Progress',
        paymentStatus: 'PAYMENT VERIFIED',
        mobile: '9876543210',
        customerName: 'Rakesh Patel',
        finalAmount: 500,
      },
      {
        status: 'Completed',
        paymentStatus: 'PAYMENT VERIFIED',
        mobile: '+91 99999 88888',
        customerName: 'Meera Shah',
        servicePrice: 400,
      },
      {
        status: 'Cancelled',
        paymentStatus: 'PAYMENT REJECTED',
        mobile: '+91 77777 66666',
        customerName: 'Kiran Dave',
        finalAmount: 999,
      },
    ],
    [{ id: 'svc-1' }, { id: 'svc-2' }]
  );

  assert.equal(stats.totalOrders, 4);
  assert.equal(stats.paidOrders, 2);
  assert.equal(stats.totalCustomers, 3);
  assert.equal(stats.totalRevenue, 1199); // 299 + 500 + 400 (excludes cancelled 999)
  assert.equal(stats.pendingOrders, 1);
  assert.equal(stats.inProgressOrders, 1);
  assert.equal(stats.completedOrders, 1);
  assert.equal(stats.cancelledOrders, 1);
  assert.equal(stats.totalServices, 2);
});

test('mergeUniqueCustomerAlerts deduplicates repeated alert IDs and enforces limit', () => {
  const existing = [
    {
      id: 'cust_GD-1_init_1000',
      type: 'Order Pending' as const,
      orderId: 'GD-1',
      serviceName: 'Poster',
      message: 'Pending',
      createdAtMs: 1000,
    },
  ];
  const incoming = [
    {
      id: 'cust_GD-1_init_1000',
      type: 'Order Pending' as const,
      orderId: 'GD-1',
      serviceName: 'Poster',
      message: 'Pending duplicate',
      createdAtMs: 1000,
    },
    {
      id: 'cust_GD-2_Completed_2000',
      type: 'Order Completed' as const,
      orderId: 'GD-2',
      serviceName: 'Banner',
      message: 'Done',
      createdAtMs: 2000,
    },
  ];
  const merged = mergeUniqueCustomerAlerts(existing, incoming, 5);
  assert.deepEqual(
    merged.map((a) => a.id),
    ['cust_GD-1_init_1000', 'cust_GD-2_Completed_2000']
  );
});

test('computeAdminOrderStats computes categoryBreakdown metrics accurately per category', () => {
  const stats = computeAdminOrderStats(
    [
      {
        status: 'Pending',
        paymentStatus: 'PAYMENT VERIFICATION PENDING',
        mobile: '+91 98765 43210',
        customerName: 'Asha Patel',
        categoryId: 'cat-instagram',
        serviceCategory: 'Instagram Services',
        finalAmount: 300,
      },
      {
        status: 'Completed',
        paymentStatus: 'PAYMENT VERIFIED',
        mobile: '+91 98765 43211',
        customerName: 'Ravi Shah',
        serviceId: 'svc-yt-1',
        serviceCategory: 'YouTube Services',
        finalAmount: 750,
      },
      {
        status: 'Cancelled',
        paymentStatus: 'PAYMENT REJECTED',
        mobile: '+91 98765 43212',
        customerName: 'Neha Joshi',
        categoryId: 'cat-instagram',
        serviceCategory: 'Instagram Services',
        finalAmount: 900,
      },
    ],
    [
      {
        id: 'svc-ig-1',
        name: 'Instagram Post',
        categoryId: 'cat-instagram',
        category: 'Instagram Services',
        enabled: true,
        isActive: true,
      },
      {
        id: 'svc-ig-2',
        name: 'Instagram Story',
        categoryId: 'cat-instagram',
        category: 'Instagram Services',
        enabled: false,
        isActive: false,
      },
      {
        id: 'svc-yt-1',
        name: 'YouTube Thumbnail',
        categoryId: 'cat-youtube',
        category: 'YouTube Services',
        enabled: true,
        isActive: true,
      },
    ],
    [
      {
        id: 'cat-instagram',
        name: 'Instagram Services',
        description: '',
        imageUrl: '',
        enabled: true,
        displayOrder: 1,
      },
      {
        id: 'cat-youtube',
        name: 'YouTube Services',
        description: '',
        imageUrl: '',
        enabled: true,
        displayOrder: 2,
      },
    ]
  );

  const ig = stats.categoryBreakdown.find((b) => b.categoryId === 'cat-instagram');
  const yt = stats.categoryBreakdown.find((b) => b.categoryId === 'cat-youtube');
  assert.ok(ig);
  assert.ok(yt);

  assert.equal(ig.totalServices, 2);
  assert.equal(ig.activeServices, 1);
  assert.equal(ig.totalOrders, 1);
  assert.equal(ig.paidOrders, 0);
  assert.equal(ig.totalRevenue, 300);

  assert.equal(yt.totalServices, 1);
  assert.equal(yt.activeServices, 1);
  assert.equal(yt.totalOrders, 1);
  assert.equal(yt.paidOrders, 1);
  assert.equal(yt.totalRevenue, 750);
});

test('computeOrderAnalyticsSeries aggregates live orders and revenue by day and excludes cancelled revenue', () => {
  const now = new Date('2026-11-30T15:00:00').getTime();
  const oneDayAgo = new Date('2026-11-29T11:30:00').getTime();
  const eightDaysAgo = new Date('2026-11-22T10:00:00').getTime();

  const series = computeOrderAnalyticsSeries(
    [
      { createdAt: { toMillis: () => now }, status: 'Completed', finalAmount: 450 },
      { createdAt: { seconds: Math.floor(now / 1000) }, status: 'Pending', servicePrice: 200 },
      { createdAt: new Date(oneDayAgo).toISOString(), status: 'Cancelled', finalAmount: 800 },
      { createdAt: oneDayAgo, status: 'Processing', finalAmount: 300 },
      { createdAt: eightDaysAgo, status: 'Completed', finalAmount: 999 },
    ],
    7,
    now
  );

  assert.equal(series.length, 7);
  const todayPoint = series[series.length - 1];
  const yesterdayPoint = series[series.length - 2];

  assert.equal(todayPoint.ordersCount, 2);
  assert.equal(todayPoint.revenue, 650);
  assert.equal(yesterdayPoint.ordersCount, 2);
  assert.equal(yesterdayPoint.revenue, 300);
});

test('computeAdminOrderStats counts Confirmed COD orders and Paid vs Pending COD payments accurately', () => {
  const stats = computeAdminOrderStats(
    [
      {
        status: 'Confirmed',
        paymentStatus: 'Pending',
        mobile: '+91 98765 11111',
        customerName: 'COD Pending Customer',
        finalAmount: 350,
      },
      {
        status: 'Confirmed',
        paymentStatus: 'Paid',
        mobile: '+91 98765 22222',
        customerName: 'COD Paid Customer',
        finalAmount: 450,
      },
    ],
    [{ id: 'svc-1' }]
  );

  assert.equal(stats.totalOrders, 2);
  assert.equal(stats.confirmedOrders, 2);
  assert.equal(stats.paymentPending, 1);
  assert.equal(stats.paymentVerified, 1);
  assert.equal(stats.paidOrders, 1);
  assert.equal(stats.totalRevenue, 800);
});

