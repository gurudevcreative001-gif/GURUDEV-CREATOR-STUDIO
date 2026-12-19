import type {
  DiscountRule,
  DiscountRuleType,
  DiscountScope,
  PromotionalOffer,
  RuleScheduleStatus,
  ServiceCategoryConfig,
  ServiceItem,
} from '../types/design.ts';

function resolveCategoryIdInline(
  service: Pick<ServiceItem, 'category' | 'categoryId'>,
  categories?: ServiceCategoryConfig[]
): string {
  const direct = String(service.categoryId || '').trim();
  if (direct) return direct;
  const catName = String(service.category || '').trim().toLowerCase();
  if (!catName || !Array.isArray(categories)) return '';
  const match = categories.find(
    (c) => c.id.toLowerCase() === catName || c.name.trim().toLowerCase() === catName
  );
  return match?.id || '';
}

function cleanDateString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

export function getTodayIST(now = new Date()): string {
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

export function resolveRuleScheduleStatus(
  enabled: boolean,
  startDate?: string,
  expiryDate?: string,
  referenceDateStr = getTodayIST()
): RuleScheduleStatus {
  if (!enabled) return 'disabled';
  const start = cleanDateString(startDate);
  const expiry = cleanDateString(expiryDate);
  if (start && referenceDateStr < start) return 'scheduled';
  if (expiry && referenceDateStr > expiry) return 'expired';
  return 'active';
}

export function normalizeDiscountRule(
  raw: Partial<DiscountRule>,
  fallbackId = ''
): DiscountRule {
  const id = String(raw.id || fallbackId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  const discountType: DiscountRuleType =
    raw.discountType === 'fixed' ? 'fixed' : 'percentage';
  const rawVal =
    raw.discountValue === null ||
    raw.discountValue === undefined ||
    (typeof raw.discountValue === 'string' && String(raw.discountValue).trim() === '')
      ? 0
      : Number(raw.discountValue);
  const discountValue = Number.isFinite(rawVal)
    ? discountType === 'percentage'
      ? Math.max(0, Math.min(100, Math.round(rawVal)))
      : Math.max(0, Math.round(rawVal))
    : 0;
  const scope: DiscountScope =
    raw.scope === 'category' || raw.scope === 'service' ? raw.scope : 'all';
  const rawMin = Number(raw.minOrderAmount);
  const minOrderAmount = Number.isFinite(rawMin)
    ? Math.max(0, Math.min(1_000_000, Math.round(rawMin)))
    : 0;

  return {
    id,
    name: String(raw.name || '').trim().slice(0, 120) || 'Studio Discount',
    discountType,
    discountValue,
    scope,
    categoryId: scope === 'category' ? String(raw.categoryId || '').trim().slice(0, 80) : '',
    categoryName:
      scope === 'category' && raw.categoryName
        ? String(raw.categoryName).trim().slice(0, 120)
        : '',
    serviceId: scope === 'service' ? String(raw.serviceId || '').trim().slice(0, 128) : '',
    serviceName:
      scope === 'service' && raw.serviceName
        ? String(raw.serviceName).trim().slice(0, 120)
        : '',
    startDate: cleanDateString(raw.startDate),
    expiryDate: cleanDateString(raw.expiryDate),
    minOrderAmount,
    enabled: raw.enabled !== false,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function normalizePromotionalOffer(
  raw: Partial<PromotionalOffer>,
  fallbackId = ''
): PromotionalOffer {
  const id = String(raw.id || fallbackId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  const rawPct = Number(raw.discountPercent);
  const discountPercent = Number.isFinite(rawPct)
    ? Math.max(0, Math.min(100, Math.round(rawPct)))
    : 0;
  const rawAmt = Number(raw.discountAmount);
  const discountAmount = Number.isFinite(rawAmt)
    ? Math.max(0, Math.min(10_000_000, Math.round(rawAmt)))
    : 0;
  const promoCode = String(raw.promoCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);

  return {
    id,
    title: String(raw.title || '').trim().slice(0, 150) || 'Special Offer',
    description: String(raw.description || '').trim().slice(0, 1200),
    discountPercent,
    discountAmount,
    bannerUrl: String(raw.bannerUrl || '').trim().slice(0, 1000),
    promoCode,
    startDate: cleanDateString(raw.startDate),
    expiryDate: cleanDateString(raw.expiryDate),
    enabled: raw.enabled !== false,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function computeSingleRuleDiscountAmount(
  originalPrice: number,
  discountType: DiscountRuleType,
  discountValue: number
): number {
  const safePrice = Math.max(0, Math.round(Number(originalPrice) || 0));
  if (safePrice <= 0) return 0;
  const safeValue = Math.max(0, Number(discountValue) || 0);
  if (safeValue <= 0) return 0;

  if (discountType === 'percentage') {
    const pct = Math.min(100, safeValue);
    return Math.min(safePrice, Math.round((safePrice * pct) / 100));
  }
  return Math.min(safePrice, Math.round(safeValue));
}

export function selectApplicableDiscountRule(params: {
  service: Pick<ServiceItem, 'id' | 'serviceId' | 'name' | 'category' | 'categoryId'> & {
    originalPrice: number;
  };
  discounts: ReadonlyArray<DiscountRule>;
  categories?: ServiceCategoryConfig[];
  referenceDateStr?: string;
}): {
  rule: DiscountRule;
  discountAmount: number;
  finalOfferPrice: number;
  discountPercentage: number;
} | null {
  const { service, discounts, categories, referenceDateStr = getTodayIST() } = params;
  if (!Array.isArray(discounts) || discounts.length === 0) return null;
  if (service.originalPrice <= 0) return null;

  const servicePrimaryId = String(service.id || service.serviceId || '').trim();
  const resolvedCategoryId = resolveCategoryIdInline(service, categories);

  const evaluateBucket = (scope: DiscountScope): DiscountRule | null => {
    const candidates = discounts.filter((rawRule) => {
      const rule = normalizeDiscountRule(rawRule, rawRule.id);
      if (rule.scope !== scope) return false;
      const status = resolveRuleScheduleStatus(
        rule.enabled,
        rule.startDate,
        rule.expiryDate,
        referenceDateStr
      );
      if (status !== 'active') return false;
      if (rule.minOrderAmount > 0 && service.originalPrice < rule.minOrderAmount) {
        return false;
      }
      if (scope === 'service') {
        return Boolean(servicePrimaryId && rule.serviceId === servicePrimaryId);
      }
      if (scope === 'category') {
        return Boolean(resolvedCategoryId && rule.categoryId === resolvedCategoryId);
      }
      return true;
    });

    if (candidates.length === 0) return null;

    let bestRule: DiscountRule | null = null;
    let bestAmount = -1;
    for (const candidate of candidates) {
      const normalized = normalizeDiscountRule(candidate, candidate.id);
      const amt = computeSingleRuleDiscountAmount(
        service.originalPrice,
        normalized.discountType,
        normalized.discountValue
      );
      if (amt > 0 && amt > bestAmount) {
        bestAmount = amt;
        bestRule = normalized;
      }
    }
    return bestRule;
  };

  const chosen =
    evaluateBucket('service') ||
    evaluateBucket('category') ||
    evaluateBucket('all');

  if (!chosen) return null;

  const discountAmount = computeSingleRuleDiscountAmount(
    service.originalPrice,
    chosen.discountType,
    chosen.discountValue
  );
  if (discountAmount <= 0) return null;

  const finalOfferPrice = Math.max(0, service.originalPrice - discountAmount);
  const discountPercentage = Math.min(
    100,
    Math.round((discountAmount / service.originalPrice) * 100)
  );

  return {
    rule: chosen,
    discountAmount,
    finalOfferPrice,
    discountPercentage,
  };
}

export function filterActivePromotionalOffers(
  offers: ReadonlyArray<PromotionalOffer>,
  referenceDateStr = getTodayIST()
): PromotionalOffer[] {
  return offers
    .map((o) => normalizePromotionalOffer(o, o.id))
    .filter(
      (offer) =>
        resolveRuleScheduleStatus(
          offer.enabled,
          offer.startDate,
          offer.expiryDate,
          referenceDateStr
        ) === 'active'
    );
}

export interface DiscountRuleValidationInput {
  name: string;
  discountType: DiscountRuleType;
  discountValue: number | string;
  scope: DiscountScope;
  categoryId?: string;
  serviceId?: string;
  startDate?: string;
  expiryDate?: string;
  minOrderAmount?: number | string;
}

export interface ValidationResult {
  valid: boolean;
  error: string | null;
}

export function validateDiscountRuleInput(
  input: DiscountRuleValidationInput
): ValidationResult {
  const name = String(input.name || '').trim();
  if (name.length < 2) {
    return { valid: false, error: 'Discount Name must be at least 2 characters.' };
  }

  const rawValStr = String(input.discountValue ?? '').trim();
  const rawVal = rawValStr === '' ? 0 : Number(rawValStr);
  if (!Number.isFinite(rawVal) || rawVal < 0) {
    return { valid: false, error: 'Discount Value cannot be negative.' };
  }
  if (input.discountType === 'percentage' && rawVal > 100) {
    return { valid: false, error: 'Percentage discount cannot exceed 100%.' };
  }

  if (input.scope === 'category' && !String(input.categoryId || '').trim()) {
    return { valid: false, error: 'Please select a Category for this category-scoped discount.' };
  }
  if (input.scope === 'service' && !String(input.serviceId || '').trim()) {
    return { valid: false, error: 'Please select a specific Service for this service discount.' };
  }

  const rawMin =
    input.minOrderAmount === '' || input.minOrderAmount === undefined
      ? 0
      : Number(input.minOrderAmount);
  if (!Number.isFinite(rawMin) || rawMin < 0 || rawMin > 1_000_000) {
    return { valid: false, error: 'Minimum Order Amount must be ₹0 or greater.' };
  }

  const start = String(input.startDate || '').trim();
  const expiry = String(input.expiryDate || '').trim();
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return { valid: false, error: 'Start Date must use YYYY-MM-DD format.' };
  }
  if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
    return { valid: false, error: 'Expiry Date must use YYYY-MM-DD format.' };
  }
  if (start && expiry && expiry < start) {
    return { valid: false, error: 'Expiry Date cannot be earlier than Start Date.' };
  }

  return { valid: true, error: null };
}

export interface PromotionalOfferValidationInput {
  title: string;
  description?: string;
  bannerUrl?: string;
  startDate?: string;
  expiryDate?: string;
}

export function validatePromotionalOfferInput(
  input: PromotionalOfferValidationInput
): ValidationResult {
  const title = String(input.title || '').trim();
  if (title.length < 2) {
    return { valid: false, error: 'Offer Title must be at least 2 characters.' };
  }
  const start = String(input.startDate || '').trim();
  const expiry = String(input.expiryDate || '').trim();
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return { valid: false, error: 'Offer Start Date must use YYYY-MM-DD format.' };
  }
  if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
    return { valid: false, error: 'Offer Expiry Date must use YYYY-MM-DD format.' };
  }
  if (start && expiry && expiry < start) {
    return { valid: false, error: 'Offer Expiry Date cannot be earlier than Offer Start Date.' };
  }
  return { valid: true, error: null };
}

export function describeDiscountScope(
  rule: Pick<DiscountRule, 'scope' | 'categoryId' | 'categoryName' | 'serviceId' | 'serviceName'>,
  categories: ServiceCategoryConfig[] = [],
  services: ServiceItem[] = []
): string {
  if (rule.scope === 'all') {
    return 'All Services';
  }
  if (rule.scope === 'category') {
    const matchedCat = categories.find((c) => c.id === rule.categoryId);
    return matchedCat?.name || rule.categoryName || rule.categoryId || 'Category';
  }
  const matchedSvc = services.find((s) => s.id === rule.serviceId);
  return matchedSvc?.name || rule.serviceName || rule.serviceId || 'Specific Service';
}
