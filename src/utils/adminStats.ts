import type {
  OrderRecord,
  OrderStatus,
  OrderTrackingRecord,
  PaymentVerificationStatus,
  ServiceCategoryConfig,
  ServiceItem,
} from '../types/design';
import {
  DEFAULT_PLATFORM_CATEGORIES,
  normalizeCategoryConfigList,
  resolveServiceCategoryId,
} from './categoryUtils';
import {
  getLiveOrderStepsState,
  isPaymentPending,
  isPaymentSettled,
  normalizeOrderStatus,
} from './orderUtils';

export interface CategoryAnalyticsItem {
  categoryId: string;
  categoryName: string;
  totalServices: number;
  activeServices: number;
  totalOrders: number;
  paidOrders: number;
  totalRevenue: number;
}

export interface AdminDashboardStats {
  totalOrders: number;
  paidOrders: number;
  totalCustomers: number;
  totalRevenue: number;
  pendingOrders: number;
  confirmedOrders: number;
  inProgressOrders: number;
  processingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  paymentPending: number;
  paymentVerified: number;
  totalServices: number;
  categoryBreakdown: CategoryAnalyticsItem[];
}

export type AdminNotificationType =
  | 'NEW ORDER RECEIVED'
  | 'NEW PAYMENT RECEIVED'
  | 'PAYMENT FAILED'
  | 'ORDER CANCELLED'
  | 'NEW CUSTOMER REQUEST';

export interface AdminNotificationItem {
  id: string;
  type: AdminNotificationType;
  orderId: string;
  title: string;
  message: string;
  createdAtMs: number;
  read: boolean;
}

export type CustomerNotificationType =
  | 'Order Pending'
  | 'Order Confirmed'
  | 'In Progress'
  | 'Processing'
  | 'Order Completed'
  | 'Payment Verified'
  | 'Order Cancelled';

export interface CustomerNotificationItem {
  id: string;
  type: CustomerNotificationType;
  orderId: string;
  serviceName: string;
  message: string;
  createdAtMs: number;
}

export function computeAdminOrderStats(
  orders: ReadonlyArray<
    Pick<OrderRecord, 'status' | 'paymentStatus'> &
      Partial<
        Pick<
          OrderRecord,
          | 'mobile'
          | 'customerName'
          | 'finalAmount'
          | 'servicePrice'
          | 'categoryId'
          | 'serviceCategory'
          | 'serviceId'
          | 'serviceName'
        >
      >
  >,
  services: ReadonlyArray<
    Pick<ServiceItem, 'id'> &
      Partial<Pick<ServiceItem, 'serviceId' | 'name' | 'categoryId' | 'category' | 'enabled' | 'isActive'>>
  >,
  categories: ServiceCategoryConfig[] = DEFAULT_PLATFORM_CATEGORIES
): AdminDashboardStats {
  let pendingOrders = 0;
  let confirmedOrders = 0;
  let inProgressOrders = 0;
  let processingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let paymentPending = 0;
  let paymentVerified = 0;
  let totalRevenue = 0;
  const uniqueCustomers = new Set<string>();

  const safeCategories = normalizeCategoryConfigList(categories, { preserveExactList: true });
  const categoryStatsMap = new Map<string, CategoryAnalyticsItem>();
  for (const cat of safeCategories) {
    categoryStatsMap.set(cat.id, {
      categoryId: cat.id,
      categoryName: cat.name,
      totalServices: 0,
      activeServices: 0,
      totalOrders: 0,
      paidOrders: 0,
      totalRevenue: 0,
    });
  }

  const serviceCatLookup = new Map<string, string>();
  for (const svc of services) {
    const cid = resolveServiceCategoryId(
      {
        id: svc.id,
        serviceId: svc.serviceId || svc.id,
        name: svc.name || '',
        categoryId: svc.categoryId,
        category: svc.category || '',
      },
      safeCategories
    );
    serviceCatLookup.set(svc.id, cid);
    if (svc.name) {
      serviceCatLookup.set(`n:${svc.name.trim().toLowerCase()}`, cid);
    }
    const bucket = categoryStatsMap.get(cid);
    if (bucket) {
      bucket.totalServices += 1;
      if (svc.enabled !== false && svc.isActive !== false) {
        bucket.activeServices += 1;
      }
    }
  }

  for (const order of orders) {
    const mobileDigits = (order.mobile || '').replace(/\D/g, '').slice(-10);
    const customerKey =
      mobileDigits.length >= 6
        ? `m:${mobileDigits}`
        : (order.customerName || '').trim().toLowerCase()
          ? `n:${(order.customerName || '').trim().toLowerCase()}`
          : '';
    if (customerKey) {
      uniqueCustomers.add(customerKey);
    }

    const pStatus: PaymentVerificationStatus =
      order.paymentStatus || 'PAYMENT VERIFICATION PENDING';
    const status = normalizeOrderStatus(order.status);

    const matchedOrderCatId =
      (order.categoryId && categoryStatsMap.has(order.categoryId) ? order.categoryId : '') ||
      (order.serviceId ? serviceCatLookup.get(order.serviceId) : '') ||
      (order.serviceName ? serviceCatLookup.get(`n:${order.serviceName.trim().toLowerCase()}`) : '') ||
      resolveServiceCategoryId(
        {
          id: order.serviceId || '',
          serviceId: order.serviceId || '',
          name: order.serviceName || '',
          categoryId: order.categoryId,
          category: order.serviceCategory || '',
        },
        safeCategories
      );
    const catBucket = categoryStatsMap.get(matchedOrderCatId);

    if (status === 'Cancelled') {
      cancelledOrders += 1;
      continue;
    }

    const amountCandidate =
      typeof order.finalAmount === 'number' && Number.isFinite(order.finalAmount)
        ? order.finalAmount
        : typeof order.servicePrice === 'number' && Number.isFinite(order.servicePrice)
          ? order.servicePrice
          : 0;
    const roundedAmount = Math.max(0, Math.round(amountCandidate));
    totalRevenue += roundedAmount;

    if (catBucket) {
      catBucket.totalOrders += 1;
      catBucket.totalRevenue += roundedAmount;
      if (isPaymentSettled(pStatus)) {
        catBucket.paidOrders += 1;
      }
    }

    if (status === 'Pending') {
      pendingOrders += 1;
    } else if (status === 'Confirmed') {
      confirmedOrders += 1;
    } else if (status === 'In Progress') {
      inProgressOrders += 1;
    } else if (status === 'Processing') {
      processingOrders += 1;
    } else if (status === 'Completed') {
      completedOrders += 1;
    }

    if (isPaymentPending(pStatus)) {
      paymentPending += 1;
    } else if (isPaymentSettled(pStatus)) {
      paymentVerified += 1;
    }
  }

  return {
    totalOrders: orders.length,
    paidOrders: paymentVerified,
    totalCustomers: uniqueCustomers.size,
    totalRevenue,
    pendingOrders,
    confirmedOrders,
    inProgressOrders,
    processingOrders,
    completedOrders,
    cancelledOrders,
    paymentPending,
    paymentVerified,
    totalServices: services.length,
    categoryBreakdown: Array.from(categoryStatsMap.values()),
  };
}

export interface OrderAnalyticsDayPoint {
  dateKey: string;
  label: string;
  ordersCount: number;
  revenue: number;
}

export function extractTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.getTime();
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (value && typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      if (Number.isFinite(ms)) return ms;
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      return Math.round(maybeTs.seconds * 1000);
    }
  }
  return null;
}

function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeOrderAnalyticsSeries(
  orders: ReadonlyArray<
    Partial<Pick<OrderRecord, 'createdAt' | 'status' | 'finalAmount' | 'servicePrice'>>
  >,
  days = 7,
  nowMs = Date.now()
): OrderAnalyticsDayPoint[] {
  const safeDays = Math.max(1, Math.min(30, Math.floor(days)));
  const dayMs = 24 * 60 * 60 * 1000;
  const anchor = new Date(nowMs);
  anchor.setHours(12, 0, 0, 0);

  const buckets: OrderAnalyticsDayPoint[] = [];
  const bucketMap = new Map<string, OrderAnalyticsDayPoint>();

  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const d = new Date(anchor.getTime() - i * dayMs);
    const dateKey = toLocalDateKey(d.getTime());
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const point: OrderAnalyticsDayPoint = {
      dateKey,
      label,
      ordersCount: 0,
      revenue: 0,
    };
    buckets.push(point);
    bucketMap.set(dateKey, point);
  }

  for (const order of orders) {
    const ms = extractTimestampMs(order.createdAt);
    if (ms === null) continue;
    const key = toLocalDateKey(ms);
    const bucket = bucketMap.get(key);
    if (!bucket) continue;

    bucket.ordersCount += 1;
    const status = normalizeOrderStatus(order.status || 'Pending');
    if (status !== 'Cancelled') {
      const amount =
        typeof order.finalAmount === 'number' && Number.isFinite(order.finalAmount)
          ? order.finalAmount
          : typeof order.servicePrice === 'number' && Number.isFinite(order.servicePrice)
            ? order.servicePrice
            : 0;
      bucket.revenue += Math.max(0, Math.round(amount));
    }
  }

  return buckets;
}

export function detectAdminOrderEvents(
  prevOrders: ReadonlyArray<OrderRecord>,
  nextOrders: ReadonlyArray<OrderRecord>,
  nowMs = Date.now()
): AdminNotificationItem[] {
  const prevMap = new Map<string, OrderRecord>();
  for (const o of prevOrders) {
    prevMap.set(o.orderId, o);
  }

  const events: AdminNotificationItem[] = [];

  for (const next of nextOrders) {
    const prev = prevMap.get(next.orderId);
    const nextPaymentStatus = next.paymentStatus || 'PAYMENT VERIFICATION PENDING';
    const nextStatus = normalizeOrderStatus(next.status);

    if (!prev) {
      events.push({
        id: `adm_${next.orderId}_new_${nowMs}`,
        type: 'NEW ORDER RECEIVED',
        orderId: next.orderId,
        title: 'New Order Received',
        message: `${next.customerName} ordered ${next.serviceName} (${next.orderId})`,
        createdAtMs: nowMs,
        read: false,
      });

      if (isPaymentSettled(nextPaymentStatus)) {
        events.push({
          id: `adm_${next.orderId}_pay_${nowMs}`,
          type: 'NEW PAYMENT RECEIVED',
          orderId: next.orderId,
          title: 'New Payment Received',
          message: `Payment received for ${next.orderId} (${next.serviceName})`,
          createdAtMs: nowMs,
          read: false,
        });
      }

      if (next.specialInstructions && next.specialInstructions.trim().length > 0) {
        events.push({
          id: `adm_${next.orderId}_req_${nowMs}`,
          type: 'NEW CUSTOMER REQUEST',
          orderId: next.orderId,
          title: 'New Customer Request',
          message: `${next.customerName} included custom instructions on ${next.orderId}`,
          createdAtMs: nowMs,
          read: false,
        });
      }
      continue;
    }

    const prevPaymentStatus = prev.paymentStatus || 'PAYMENT VERIFICATION PENDING';
    const prevStatus = normalizeOrderStatus(prev.status);

    if (!isPaymentSettled(prevPaymentStatus) && isPaymentSettled(nextPaymentStatus)) {
      events.push({
        id: `adm_${next.orderId}_pver_${nowMs}`,
        type: 'NEW PAYMENT RECEIVED',
        orderId: next.orderId,
        title: 'New Payment Received',
        message: `Payment marked paid/verified for ${next.orderId} (${next.customerName})`,
        createdAtMs: nowMs,
        read: false,
      });
    }

    if (prevPaymentStatus !== 'PAYMENT REJECTED' && nextPaymentStatus === 'PAYMENT REJECTED') {
      events.push({
        id: `adm_${next.orderId}_pfail_${nowMs}`,
        type: 'PAYMENT FAILED',
        orderId: next.orderId,
        title: 'Payment Failed / Rejected',
        message: `Payment marked rejected for ${next.orderId} (${next.customerName})`,
        createdAtMs: nowMs,
        read: false,
      });
    }

    if (prevStatus !== 'Cancelled' && nextStatus === 'Cancelled') {
      events.push({
        id: `adm_${next.orderId}_cancel_${nowMs}`,
        type: 'ORDER CANCELLED',
        orderId: next.orderId,
        title: 'Order Cancelled',
        message: `Order ${next.orderId} (${next.serviceName}) was cancelled`,
        createdAtMs: nowMs,
        read: false,
      });
    }
  }

  return events;
}

export function mapTrackingToCustomerNotificationType(
  rawStatus: OrderStatus | string,
  paymentStatus?: PaymentVerificationStatus
): CustomerNotificationType | null {
  const status = normalizeOrderStatus(rawStatus);
  if (status === 'Cancelled') return 'Order Cancelled';
  if (status === 'Completed') return 'Order Completed';
  if (status === 'Processing') return 'Processing';
  if (status === 'In Progress') return 'In Progress';
  if (isPaymentSettled(paymentStatus)) return 'Payment Verified';
  if (status === 'Confirmed') return 'Order Confirmed';
  if (status === 'Pending') return 'Order Pending';
  return null;
}

export function detectCustomerOrderEvents(
  prevOrders: ReadonlyArray<OrderTrackingRecord>,
  nextOrders: ReadonlyArray<OrderTrackingRecord>,
  nowMs = Date.now()
): CustomerNotificationItem[] {
  const prevMap = new Map<string, OrderTrackingRecord>();
  for (const o of prevOrders) {
    prevMap.set(o.orderId, o);
  }

  const events: CustomerNotificationItem[] = [];
  for (const next of nextOrders) {
    const prev = prevMap.get(next.orderId);
    const nextStatus = normalizeOrderStatus(next.status);
    const nextLabel = mapTrackingToCustomerNotificationType(nextStatus, next.paymentStatus);

    if (!prev) {
      const progress = getLiveOrderStepsState(nextStatus, next.paymentStatus);
      events.push({
        id: `cust_${next.orderId}_init_${nowMs}`,
        type: nextLabel || 'Order Pending',
        orderId: next.orderId,
        serviceName: next.serviceName,
        message: `${next.serviceName} (${next.orderId}) is currently: ${progress.friendlyLabel}`,
        createdAtMs: nowMs,
      });
      continue;
    }

    const prevStatus = normalizeOrderStatus(prev.status);
    const prevPayment = prev.paymentStatus || 'PAYMENT VERIFICATION PENDING';
    const nextPayment = next.paymentStatus || 'PAYMENT VERIFICATION PENDING';
    if (prevStatus !== nextStatus || prevPayment !== nextPayment) {
      const progress = getLiveOrderStepsState(nextStatus, next.paymentStatus);
      const eventType: CustomerNotificationType =
        nextLabel ||
        (progress.isCancelled ? 'Order Cancelled' : 'Order Pending');
      events.push({
        id: `cust_${next.orderId}_${nextStatus}_${nowMs}`,
        type: eventType,
        orderId: next.orderId,
        serviceName: next.serviceName,
        message: `${next.serviceName} (${next.orderId}) updated to: ${progress.friendlyLabel}`,
        createdAtMs: nowMs,
      });
    }
  }

  return events;
}

export function mergeUniqueCustomerAlerts(
  existingAlerts: ReadonlyArray<CustomerNotificationItem>,
  incomingAlerts: ReadonlyArray<CustomerNotificationItem>,
  limit = 5
): CustomerNotificationItem[] {
  const seenIds = new Set<string>();
  const merged: CustomerNotificationItem[] = [];
  for (const alert of [...incomingAlerts, ...existingAlerts]) {
    if (!alert?.id || seenIds.has(alert.id)) continue;
    seenIds.add(alert.id);
    merged.push(alert);
    if (merged.length >= limit) break;
  }
  return merged;
}
