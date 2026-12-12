import type {
  OfferStatus,
  ServiceDiscountType,
  ServiceItem,
  ServicePricingResult,
  SiteSettings,
} from '../types/design.ts';

export interface PricingSummary {
  totalPrice: number;
  discountAmount: number;
  finalPayable: number;
}

const VALID_DISCOUNT_TYPES: readonly ServiceDiscountType[] = [
  'none',
  'fixed',
  'percentage',
  'custom_price',
];

export function normalizeDiscountType(raw: unknown): ServiceDiscountType {
  if (typeof raw === 'string' && VALID_DISCOUNT_TYPES.includes(raw as ServiceDiscountType)) {
    return raw as ServiceDiscountType;
  }
  return 'none';
}

export function normalizeDateString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

/**
 * Returns today's YYYY-MM-DD date in IST (Asia/Kolkata) so offer start/end dates
 * evaluate consistently across browser and backend server.
 */
export function getTodayDateStringIST(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function normalizeServiceDiscountFields<
  T extends Partial<
    Pick<
      ServiceItem,
      | 'price'
      | 'discountType'
      | 'discountValue'
      | 'customOfferPrice'
      | 'offerEnabled'
      | 'offerStartDate'
      | 'offerEndDate'
    >
  >,
>(service: T): {
  price: number;
  discountType: ServiceDiscountType;
  discountValue: number;
  customOfferPrice: number | null;
  offerEnabled: boolean;
  offerStartDate: string;
  offerEndDate: string;
} {
  const price = Math.max(0, Math.min(1_000_000, Math.round(Number(service.price) || 0)));
  const discountType = normalizeDiscountType(service.discountType);
  const rawVal = Number(service.discountValue);
  const discountValue = Number.isFinite(rawVal)
    ? discountType === 'percentage'
      ? Math.max(0, Math.min(100, Math.round(rawVal)))
      : Math.max(0, Math.min(1_000_000, Math.round(rawVal)))
    : 0;
  const rawCustom =
    service.customOfferPrice === null || service.customOfferPrice === undefined
      ? null
      : Number(service.customOfferPrice);
  const customOfferPrice =
    rawCustom !== null && Number.isFinite(rawCustom)
      ? Math.max(0, Math.min(1_000_000, Math.round(rawCustom)))
      : null;

  const offerEnabled = Boolean(service.offerEnabled);
  const offerStartDate = normalizeDateString(service.offerStartDate);
  const offerEndDate = normalizeDateString(service.offerEndDate);

  return {
    price,
    discountType,
    discountValue,
    customOfferPrice,
    offerEnabled,
    offerStartDate,
    offerEndDate,
  };
}

/**
 * Evaluates a service's offer date window and enabled flag.
 */
export function resolveServiceOfferStatus(
  service: Pick<
    ServiceItem,
    'discountType' | 'offerEnabled' | 'offerStartDate' | 'offerEndDate'
  >,
  referenceDateStr = getTodayDateStringIST()
): OfferStatus {
  const discountType = normalizeDiscountType(service.discountType);
  if (!service.offerEnabled || discountType === 'none') {
    return 'inactive';
  }
  const start = normalizeDateString(service.offerStartDate);
  const end = normalizeDateString(service.offerEndDate);

  if (start && referenceDateStr < start) {
    return 'scheduled';
  }
  if (end && referenceDateStr > end) {
    return 'expired';
  }
  return 'active';
}

/**
 * Legacy-compatible storewide calculation against a raw base price.
 */
export function calculatePricingSummary(
  servicePrice: number,
  settings?: Pick<SiteSettings, 'discountPercent' | 'discountFlat'>
): PricingSummary {
  const safeBase = Math.max(0, Math.round(Number(servicePrice) || 0));
  const pct = Math.max(0, Math.min(90, Number(settings?.discountPercent) || 0));
  const flat = Math.max(0, Math.round(Number(settings?.discountFlat) || 0));

  const pctDiscount = pct > 0 ? Math.round((safeBase * pct) / 100) : 0;
  const rawDiscount = pctDiscount + flat;
  const discountAmount = Math.min(safeBase, rawDiscount);
  const finalPayable = Math.max(0, safeBase - discountAmount);

  return {
    totalPrice: safeBase,
    discountAmount,
    finalPayable,
  };
}

/**
 * SINGLE CENTRALIZED PRICING & DISCOUNT CALCULATION SYSTEM.
 * Guarantees:
 * - One source of truth for original price, discount type/value, final offer price,
 *   discount percentage, and offer status across cards, modals, dropdowns, order form,
 *   payment screen, Razorpay/QR/UPI, tracking, and admin dashboard.
 * - Zero negative prices (clamped >= 0).
 * - Zero double-discounting (active per-service offer overrides storewide discount
 *   and is always calculated directly against originalPrice).
 */
export function calculateServicePricing(
  service: Pick<
    ServiceItem,
    | 'price'
    | 'discountType'
    | 'discountValue'
    | 'customOfferPrice'
    | 'offerEnabled'
    | 'offerStartDate'
    | 'offerEndDate'
  > | null | undefined,
  settings?: Pick<SiteSettings, 'discountPercent' | 'discountFlat' | 'discountLabel'>,
  referenceDateStr = getTodayDateStringIST()
): ServicePricingResult {
  if (!service) {
    return {
      originalPrice: 0,
      discountType: 'none',
      discountValue: 0,
      discountAmount: 0,
      finalOfferPrice: 0,
      discountPercentage: 0,
      offerStatus: 'inactive',
      isOfferActive: false,
      offerSource: 'none',
      offerLabel: '',
    };
  }

  const normalized = normalizeServiceDiscountFields(service);
  const originalPrice = normalized.price;
  const serviceOfferStatus = resolveServiceOfferStatus(normalized, referenceDateStr);

  if (serviceOfferStatus === 'active') {
    let rawDiscountAmount = 0;

    if (normalized.discountType === 'fixed') {
      rawDiscountAmount = normalized.discountValue;
    } else if (normalized.discountType === 'percentage') {
      rawDiscountAmount =
        normalized.discountValue > 0
          ? Math.round((originalPrice * normalized.discountValue) / 100)
          : 0;
    } else if (normalized.discountType === 'custom_price') {
      if (normalized.customOfferPrice !== null && normalized.customOfferPrice < originalPrice) {
        rawDiscountAmount = originalPrice - normalized.customOfferPrice;
      } else {
        rawDiscountAmount = 0;
      }
    }

    const discountAmount = Math.max(0, Math.min(originalPrice, Math.round(rawDiscountAmount)));
    const finalOfferPrice = Math.max(0, originalPrice - discountAmount);
    const discountPercentage =
      originalPrice > 0 && discountAmount > 0
        ? Math.min(100, Math.round((discountAmount / originalPrice) * 100))
        : 0;

    const effectiveValue =
      normalized.discountType === 'custom_price'
        ? normalized.customOfferPrice ?? finalOfferPrice
        : normalized.discountValue;

    const offerLabel =
      discountAmount > 0
        ? normalized.discountType === 'percentage'
          ? `${discountPercentage}% OFF`
          : `₹${discountAmount.toLocaleString('en-IN')} OFF (${discountPercentage}% OFF)`
        : '';

    return {
      originalPrice,
      discountType: normalized.discountType,
      discountValue: effectiveValue,
      discountAmount,
      finalOfferPrice,
      discountPercentage,
      offerStatus: discountAmount > 0 ? 'active' : 'inactive',
      isOfferActive: discountAmount > 0,
      offerSource: discountAmount > 0 ? 'service' : 'none',
      offerLabel,
    };
  }

  // Fallback: apply storewide Studio Discount once against originalPrice when no per-service offer is active
  const storeSummary = calculatePricingSummary(originalPrice, settings);
  if (storeSummary.discountAmount > 0) {
    const discountPercentage =
      originalPrice > 0
        ? Math.min(100, Math.round((storeSummary.discountAmount / originalPrice) * 100))
        : 0;
    const labelPrefix = settings?.discountLabel?.trim();
    const offerLabel = labelPrefix
      ? `${labelPrefix} (${discountPercentage}% OFF)`
      : `${discountPercentage}% OFF`;

    return {
      originalPrice,
      discountType: 'storewide',
      discountValue: storeSummary.discountAmount,
      discountAmount: storeSummary.discountAmount,
      finalOfferPrice: storeSummary.finalPayable,
      discountPercentage,
      offerStatus: 'active',
      isOfferActive: true,
      offerSource: 'storewide',
      offerLabel,
    };
  }

  return {
    originalPrice,
    discountType: normalized.discountType,
    discountValue: normalized.discountValue,
    discountAmount: 0,
    finalOfferPrice: originalPrice,
    discountPercentage: 0,
    offerStatus: serviceOfferStatus,
    isOfferActive: false,
    offerSource: 'none',
    offerLabel: '',
  };
}

export interface ServicePricingValidationInput {
  serviceName?: string;
  price: number | string;
  offerEnabled?: boolean;
  discountType?: ServiceDiscountType;
  discountValue?: number | string;
  customOfferPrice?: number | string | null;
  offerStartDate?: string;
  offerEndDate?: string;
}

export interface ServicePricingValidationResult {
  valid: boolean;
  errors: string[];
  firstError: string | null;
}

function parseStrictFiniteNumber(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return Number.isFinite(raw) ? raw : null;
}

/**
 * Validates Admin price, discount value, custom offer price, and schedule dates
 * before saving to Firestore.
 */
export function validateServicePricingInput(
  input: ServicePricingValidationInput
): ServicePricingValidationResult {
  const errors: string[] = [];
  const labelPrefix = input.serviceName?.trim() ? `"${input.serviceName.trim()}": ` : '';

  const parsedPrice = parseStrictFiniteNumber(input.price);
  if (parsedPrice === null) {
    errors.push(`${labelPrefix}Price is required and must be a valid number.`);
  } else if (parsedPrice < 1 || parsedPrice > 1_000_000) {
    errors.push(`${labelPrefix}Price must be between ₹1 and ₹10,00,000.`);
  }

  const discountType = normalizeDiscountType(input.discountType);
  const offerEnabled = Boolean(input.offerEnabled);

  if (offerEnabled && discountType === 'none') {
    errors.push(`${labelPrefix}Select a discount type (Fixed, Percentage, or Custom Offer Price) when offer is enabled.`);
  }

  if (offerEnabled && discountType === 'fixed') {
    const val = parseStrictFiniteNumber(input.discountValue);
    if (val === null || val <= 0) {
      errors.push(`${labelPrefix}Fixed discount amount must be greater than ₹0.`);
    } else if (parsedPrice !== null && val >= parsedPrice) {
      errors.push(`${labelPrefix}Fixed discount (₹${Math.round(val)}) must be less than the original price (₹${Math.round(parsedPrice)}).`);
    }
  }

  if (offerEnabled && discountType === 'percentage') {
    const val = parseStrictFiniteNumber(input.discountValue);
    if (val === null || val < 1 || val > 100) {
      errors.push(`${labelPrefix}Percentage discount must be between 1% and 100%.`);
    }
  }

  if (offerEnabled && discountType === 'custom_price') {
    const customVal = parseStrictFiniteNumber(input.customOfferPrice);
    if (customVal === null || customVal < 1) {
      errors.push(`${labelPrefix}Custom offer price must be at least ₹1.`);
    } else if (parsedPrice !== null && customVal >= parsedPrice) {
      errors.push(`${labelPrefix}Custom offer price (₹${Math.round(customVal)}) must be lower than the original price (₹${Math.round(parsedPrice)}).`);
    }
  }

  const start = (input.offerStartDate || '').trim();
  const end = (input.offerEndDate || '').trim();
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    errors.push(`${labelPrefix}Offer Start Date must use YYYY-MM-DD format.`);
  }
  if (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    errors.push(`${labelPrefix}Offer End Date must use YYYY-MM-DD format.`);
  }
  if (start && end && end < start) {
    errors.push(`${labelPrefix}Offer End Date cannot be earlier than Offer Start Date.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    firstError: errors[0] || null,
  };
}

