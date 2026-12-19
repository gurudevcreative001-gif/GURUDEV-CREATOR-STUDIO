import {
  LIVE_ORDER_STEPS,
  type DesignLanguage,
  type LiveOrderStep,
  type OrderStatus,
  type PaymentMethodOption,
  type PaymentVerificationStatus,
} from '../types/design';

import {
  calculatePricingSummary,
  calculateServicePricing,
  type PricingSummary,
} from './pricing';

export { calculatePricingSummary, calculateServicePricing, type PricingSummary };

export interface DesignDetailsInput {
  customerName: string;
  mobile: string;
  serviceId: string;
  serviceName: string;
  designSize: string;
  language: DesignLanguage;
  designText: string;
  requirements: string;
  specialInstructions: string;
}

export interface OrderFormInput extends DesignDetailsInput {
  paymentMethod?: PaymentMethodOption;
  paymentReference?: string;
  paymentCompletedChecked?: boolean;
}

export interface OrderValidationErrors {
  customerName?: string;
  mobile?: string;
  serviceId?: string;
  designSize?: string;
  language?: string;
  requirements?: string;
  paymentReference?: string;
  paymentCompletedChecked?: string;
}

export interface WhatsAppOrderPayload {
  brandName: string;
  orderId: string;
  customerName: string;
  mobile: string;
  serviceName: string;
  servicePrice?: number;
  discountAmount?: number;
  finalAmount?: number;
  paymentMethod?: PaymentMethodOption;
  paymentReference?: string;
  paymentStatus?: PaymentVerificationStatus;
  designSize: string;
  language: string;
  requirements: string;
  designText: string;
  specialInstructions: string;
}

export interface LiveOrderStepState {
  label: LiveOrderStep;
  completed: boolean;
  active: boolean;
}

export interface LiveOrderProgress {
  currentStepIndex: number;
  friendlyLabel: string;
  isCancelled: boolean;
  steps: LiveOrderStepState[];
}

/**
 * Generates a unique, human-readable Order ID strictly matching ^[A-Z0-9\-]+$.
 */
export function generateOrderId(now = new Date(), randomSuffix?: number): string {
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand =
    randomSuffix !== undefined
      ? String(randomSuffix).padStart(4, '0').slice(-4)
      : String(Math.floor(1000 + Math.random() * 9000));
  return `GD-${yy}${mm}${dd}-${rand}`;
}

/**
 * Extracts the last 10 numeric digits of a mobile number for consistent matching.
 */
export function normalizeMobileLast10(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length <= 10) return digits;
  return digits.slice(-10);
}

/**
 * Validates an Indian mobile number (10 digits starting 6-9, optionally prefixed with +91, 91, or 0).
 */
export function isValidIndianWhatsAppNumber(mobile: string): boolean {
  const trimmed = mobile.trim();
  if (!trimmed || !/^[0-9+\-\s()]{10,20}$/.test(trimmed)) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return true;
  if (/^0[6-9]\d{9}$/.test(digits)) return true;
  if (/^91[6-9]\d{9}$/.test(digits)) return true;
  return false;
}

/**
 * Normalizes a valid Indian mobile number with default +91 country code.
 */
export function formatIndianWhatsAppNumber(mobile: string): string {
  const last10 = normalizeMobileLast10(mobile);
  if (!last10) return mobile.trim();
  return `+91 ${last10}`;
}

async function sha256Hex(raw: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(raw);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Computes a deterministic 64-character SHA-256 hex key from Order ID and mobile number.
 */
export async function computeTrackingKey(orderId: string, mobile: string): Promise<string> {
  const normalizedOrderId = orderId.trim().toUpperCase();
  const normalizedMobile = normalizeMobileLast10(mobile);
  return sha256Hex(`${normalizedOrderId}:${normalizedMobile}`);
}

/**
 * Validates Order ID format (e.g. GD-261127-4829).
 */
export function isValidOrderIdFormat(orderId: unknown): boolean {
  if (typeof orderId !== 'string') return false;
  const clean = orderId.trim().toUpperCase();
  return clean.length >= 6 && clean.length <= 32 && /^[A-Z0-9\-]+$/.test(clean);
}

/**
 * Computes a deterministic 64-character SHA-256 hex index key from a customer's Order ID.
 */
export async function computeOrderIdKey(orderId: string): Promise<string> {
  const normalizedOrderId = orderId.trim().toUpperCase();
  return sha256Hex(`gd-order-v1:${normalizedOrderId}`);
}

/**
 * Computes a deterministic 64-character SHA-256 hex index key from a customer's 10-digit WhatsApp mobile.
 */
export async function computePhoneKey(mobile: string): Promise<string> {
  const normalizedMobile = normalizeMobileLast10(mobile);
  return sha256Hex(`gd-phone-v1:${normalizedMobile}`);
}

/**
 * Validates Step 1 (Order Form) customer & design details before transitioning to Payment.
 */
export function validateDesignDetailsInput(input: DesignDetailsInput): OrderValidationErrors {
  const errors: OrderValidationErrors = {};
  const trimmedName = input.customerName.trim();
  const trimmedMobile = input.mobile.trim();

  if (trimmedName.length < 2 || trimmedName.length > 100) {
    errors.customerName = 'Please enter customer full name (2–100 characters).';
  }

  if (!isValidIndianWhatsAppNumber(trimmedMobile)) {
    errors.mobile = 'Please enter a valid 10-digit Indian WhatsApp number (+91).';
  }

  if (!input.serviceId.trim() || !input.serviceName.trim()) {
    errors.serviceId = 'Please select a design service.';
  }



  if (!input.requirements.trim() || input.requirements.trim().length > 3000) {
    errors.requirements = 'Please describe your design requirements.';
  }

  return errors;
}

export function isCodPaymentMethod(method: unknown): boolean {
  return method === 'COD';
}

export function isPaymentSettled(status: unknown): boolean {
  return status === 'PAYMENT VERIFIED' || status === 'Paid';
}

export function isPaymentPending(status: unknown): boolean {
  return status === 'PAYMENT VERIFICATION PENDING' || status === 'Pending' || !status;
}

export function formatPaymentMethodLabel(method?: PaymentMethodOption | string): string {
  if (method === 'COD') return 'Cash on Delivery (COD)';
  return method || 'Scan & Pay QR';
}

/**
 * Validates customer order & payment inputs against blueprint constraints.
 */
export function validateOrderInput(input: OrderFormInput): OrderValidationErrors {
  const errors = validateDesignDetailsInput(input);

  if (input.paymentMethod !== 'Razorpay' && input.paymentMethod !== 'COD') {
    const trimmedRef = (input.paymentReference || '').trim();
    if (trimmedRef.length < 4 || trimmedRef.length > 80) {
      errors.paymentReference =
        'Please enter a valid Payment Reference / UTR Number (at least 4 characters).';
    }

    if (input.paymentCompletedChecked !== true) {
      errors.paymentCompletedChecked =
        'Please confirm by checking "I have completed the payment."';
    }
  }

  return errors;
}

/**
 * Formats a masked Indian mobile string (e.g. "+91 ******3210") safe for sanitized tracking docs.
 */
export function formatMaskedIndianMobile(mobile: string): string {
  const last10 = normalizeMobileLast10(mobile);
  if (last10.length < 4) return '+91 ******';
  return `+91 ******${last10.slice(-4)}`;
}

/**
 * Normalizes canonical and legacy Firestore order statuses onto active OrderStatus values.
 */
export function normalizeOrderStatus(rawStatus: unknown): OrderStatus {
  const value = typeof rawStatus === 'string' ? rawStatus.trim() : '';
  const upper = value.toUpperCase();
  if (upper === 'CANCELLED' || value === 'Cancelled') return 'Cancelled';
  if (upper === 'COMPLETED' || upper === 'DESIGN COMPLETED' || upper === 'DELIVERED') {
    return 'Completed';
  }
  if (upper === 'PROCESSING' || upper === 'DESIGNING') return 'Processing';
  if (upper === 'IN PROGRESS' || upper === 'PAYMENT RECEIVED') return 'In Progress';
  if (upper === 'CONFIRMED') return 'Confirmed';
  return 'Pending';
}

export function getOrderProgressPercent(status: OrderStatus | string): number {
  const normalized = normalizeOrderStatus(status);
  switch (normalized) {
    case 'Pending':
      return 25;
    case 'Confirmed':
      return 35;
    case 'In Progress':
      return 50;
    case 'Processing':
      return 75;
    case 'Completed':
      return 100;
    case 'Cancelled':
      return 0;
  }
}

export function filterCustomerOrders<
  T extends {
    orderId: string;
    customerName?: string;
    serviceName?: string;
    status: OrderStatus | string;
    maskedMobile?: string;
    mobile?: string;
  },
>(
  orders: ReadonlyArray<T>,
  options: {
    statusFilter: 'All' | OrderStatus;
    searchQuery: string;
    verifiedMobile?: string;
  }
): T[] {
  const q = options.searchQuery.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const verifiedLast10 = options.verifiedMobile
    ? normalizeMobileLast10(options.verifiedMobile)
    : '';

  return orders.filter((order) => {
    const normalizedStatus = normalizeOrderStatus(order.status);
    if (options.statusFilter !== 'All' && normalizedStatus !== options.statusFilter) {
      return false;
    }

    if (!q) return true;

    const matchOrderId = order.orderId.toLowerCase().includes(q);
    const matchName = (order.customerName || '').toLowerCase().includes(q);
    const matchService = (order.serviceName || '').toLowerCase().includes(q);
    const matchRawMobile = (order.mobile || '').toLowerCase().includes(q);
    const matchMaskedMobile = (order.maskedMobile || '').toLowerCase().includes(q);
    const matchVerifiedDigits =
      qDigits.length >= 3 && verifiedLast10.length === 10 && verifiedLast10.includes(qDigits);

    return (
      matchOrderId ||
      matchName ||
      matchService ||
      matchRawMobile ||
      matchMaskedMobile ||
      matchVerifiedDigits
    );
  });
}

/**
 * Maps internal OrderStatus onto the 4 live progress steps: Pending -> In Progress -> Processing -> Completed.
 */
export function getLiveOrderStepsState(
  rawStatus: OrderStatus | string,
  _paymentStatus?: PaymentVerificationStatus
): LiveOrderProgress {
  const status = normalizeOrderStatus(rawStatus);
  if (status === 'Cancelled') {
    return {
      currentStepIndex: -1,
      friendlyLabel: 'Cancelled',
      isCancelled: true,
      steps: LIVE_ORDER_STEPS.map((label) => ({
        label,
        completed: false,
        active: false,
      })),
    };
  }

  let idx = 0;
  if (status === 'Completed') {
    idx = 3;
  } else if (status === 'Processing') {
    idx = 2;
  } else if (status === 'In Progress') {
    idx = 1;
  } else {
    idx = 0;
  }

  return {
    currentStepIndex: idx,
    friendlyLabel: status === 'Confirmed' ? 'Confirmed' : LIVE_ORDER_STEPS[idx] || 'Pending',
    isCancelled: false,
    steps: LIVE_ORDER_STEPS.map((label, stepIdx) => ({
      label,
      completed: stepIdx <= idx,
      active: stepIdx === idx,
    })),
  };
}

/**
 * Formats the complete WhatsApp order summary message including order, price, payment ref/ID, and requirements.
 */
export function formatWhatsAppMessage(payload: WhatsAppOrderPayload): string {
  const textVal = payload.designText.trim() || 'Not specified';
  const instructionsVal = payload.specialInstructions.trim() || 'None';
  const basePrice = Math.max(0, Math.round(payload.servicePrice ?? 0));
  const discount = Math.max(0, Math.round(payload.discountAmount ?? 0));
  const finalAmount = Math.max(0, Math.round(payload.finalAmount ?? basePrice));
  const paymentRef = (payload.paymentReference || '').trim() || 'Not provided';
  const paymentMethod = payload.paymentMethod || 'Scan & Pay QR';
  const paymentStatus =
    payload.paymentStatus ||
    (paymentMethod === 'COD' ? 'Pending' : 'PAYMENT VERIFICATION PENDING');
  const refLabel =
    paymentMethod === 'Razorpay' ? 'Razorpay Payment ID' : 'Payment Reference (UTR)';
  const paymentDetailLine =
    paymentMethod === 'COD'
      ? 'Payment Mode: Cash on Delivery (Pay on Delivery)'
      : `${refLabel}: ${paymentRef}`;

  const priceLine =
    finalAmount <= 0
      ? 'Price: Custom Quote (To be finalized)'
      : discount > 0
        ? `Price: ${formatPriceINR(finalAmount)} (MRP ${formatPriceINR(basePrice)}, Discount -${formatPriceINR(discount)})`
        : `Price: ${formatPriceINR(finalAmount)}`;

  return [
    'NEW DESIGN ORDER',
    `Brand: ${payload.brandName}`,
    `Order ID: ${payload.orderId}`,
    `Customer Name: ${payload.customerName.trim()}`,
    `Mobile Number: ${payload.mobile.trim()}`,
    `Selected Service: ${payload.serviceName}`,
    priceLine,
    `Payment Method: ${paymentMethod}`,
    paymentDetailLine,
    `Payment Status: ${paymentStatus}`,
    `Design Size: ${payload.designSize.trim()}`,
    `Language: ${payload.language}`,
    `Customer Requirements: ${payload.requirements.trim()}`,
    `Text for Design: ${textVal}`,
    `Special Instructions: ${instructionsVal}`,
    'ઓર્ડર કર્યા પછી ફોટા કે વિડિયો અહીં WhatsApp પર મોકલવા વિનંતી છે (Send photos/videos on WhatsApp with Order ID).',
  ].join('\n');
}

/**
 * Builds a WhatsApp click-to-chat URL safely stripping formatting characters.
 */
export function buildWhatsAppUrl(phoneNumber: string, message: string): string {
  const digitsOnly = phoneNumber.replace(/\D/g, '');
  const withCountry = digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

/**
 * Maps internal order statuses to customer-facing delivery status descriptions.
 */
export function getDeliveryStatusText(rawStatus: OrderStatus | string): string {
  const status = normalizeOrderStatus(rawStatus);
  switch (status) {
    case 'Pending':
      return 'Pending — Awaiting Studio Review';
    case 'Confirmed':
      return 'Confirmed — Cash on Delivery Order Confirmed';
    case 'In Progress':
      return 'In Progress — Designer Assigned & Working';
    case 'Processing':
      return 'Processing — Finalizing Artwork & Quality Check';
    case 'Completed':
      return 'Completed — Order Finished Successfully';
    case 'Cancelled':
      return 'Order Cancelled';
  }
}

export function formatPriceINR(price: number): string {
  return `₹${Math.round(price).toLocaleString('en-IN')}`;
}

export function validateFileSelection(
  file: File,
  maxBytes = 10 * 1024 * 1024
): string | null {
  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf';
  if (!isImage && !isPdf) {
    return `${file.name}: Only image files (JPG, PNG, WEBP) or PDF files are allowed.`;
  }
  if (file.size > maxBytes) {
    return `${file.name}: File exceeds maximum allowed size of 10 MB.`;
  }
  return null;
}

export const AUTHORIZED_TRACKING_KEYS_STORAGE_KEY = 'gd_authorized_tracking_keys_v1';
const TRACKING_KEY_HEX_PATTERN = /^[a-f0-9]{64}$/;

export function isValidSha256HexKey(value: unknown): value is string {
  return typeof value === 'string' && TRACKING_KEY_HEX_PATTERN.test(value.trim());
}

export function getStoredTrackingKeys(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(AUTHORIZED_TRACKING_KEYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const item of parsed) {
      if (isValidSha256HexKey(item)) {
        const clean = item.trim();
        if (!seen.has(clean)) {
          seen.add(clean);
          valid.push(clean);
        }
      }
    }
    return valid.slice(0, 50);
  } catch {
    return [];
  }
}

export function saveAuthorizedTrackingKey(trackingKey: string): string[] {
  const clean = trackingKey.trim();
  const existing = getStoredTrackingKeys();
  if (!isValidSha256HexKey(clean)) return existing;
  const next = [clean, ...existing.filter((k) => k !== clean)].slice(0, 50);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(AUTHORIZED_TRACKING_KEYS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeAuthorizedTrackingKey(trackingKey: string): string[] {
  const clean = trackingKey.trim();
  const next = getStoredTrackingKeys().filter((k) => k !== clean);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(AUTHORIZED_TRACKING_KEYS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

/**
 * Default state for Order Tracking cards: all details start collapsed (`detailsExpanded = false`).
 */
export function createInitialExpandedOrderMap(): Record<string, boolean> {
  return {};
}

/**
 * Checks whether an individual order card's details are expanded (defaults to false).
 */
export function isOrderDetailsExpanded(
  expandedMap: Readonly<Record<string, boolean>>,
  orderId: string
): boolean {
  return Boolean(expandedMap[orderId]);
}

/**
 * Toggles a single order card's details open/closed independently of sibling cards.
 */
export function toggleExpandedOrderMap(
  expandedMap: Readonly<Record<string, boolean>>,
  orderId: string
): Record<string, boolean> {
  return {
    ...expandedMap,
    [orderId]: !expandedMap[orderId],
  };
}

/**
 * Deduplicates order tracking records by normalized Order ID so React lists
 * never render duplicate cards or duplicate `key` props.
 */
export function deduplicateTrackingOrders<T extends { orderId?: string }>(
  orders: ReadonlyArray<T>
): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const order of orders) {
    const cleanId = typeof order.orderId === 'string' ? order.orderId.trim().toUpperCase() : '';
    if (!cleanId || seen.has(cleanId)) continue;
    seen.add(cleanId);
    unique.push(order);
  }
  return unique;
}
