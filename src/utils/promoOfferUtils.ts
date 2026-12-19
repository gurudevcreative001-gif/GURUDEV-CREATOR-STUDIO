import type { OfferStatus, PromotionalOffer } from '../types/design.ts';
import { getTodayIST } from './discountOfferUtils.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';

function cleanDateValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

export function sanitizePromoOfferId(rawId?: string): string {
  const trimmed = String(rawId || '').trim();
  if (trimmed) {
    const cleaned = trimmed.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
    if (/^[a-zA-Z0-9_-]+$/.test(cleaned)) return cleaned;
  }
  return `offer_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizePromoCode(rawCode?: string): string {
  return String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function normalizePromoOffer(
  raw: Partial<PromotionalOffer>,
  fallbackId = ''
): PromotionalOffer {
  const id = sanitizePromoOfferId(raw.id || fallbackId);
  const rawPct = Number(raw.discountPercent);
  const discountPercent = Number.isFinite(rawPct)
    ? Math.max(0, Math.min(100, Math.round(rawPct)))
    : 0;
  const rawAmt = Number(raw.discountAmount);
  const discountAmount = Number.isFinite(rawAmt)
    ? Math.max(0, Math.min(10_000_000, Math.round(rawAmt)))
    : 0;

  return {
    id,
    title: String(raw.title || '').trim().slice(0, 150) || 'Special Studio Offer',
    description: String(raw.description || '').trim().slice(0, 1200),
    discountPercent,
    discountAmount,
    bannerUrl: sanitizePersistedMediaUrl(raw.bannerUrl, 1000),
    promoCode: sanitizePromoCode(raw.promoCode),
    startDate: cleanDateValue(raw.startDate),
    expiryDate: cleanDateValue(raw.expiryDate),
    enabled: raw.enabled !== false,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function getPromoOfferScheduleStatus(
  offer: Pick<PromotionalOffer, 'enabled' | 'startDate' | 'expiryDate'>,
  referenceDateStr = getTodayIST()
): OfferStatus {
  if (offer.enabled === false) return 'inactive';
  const start = cleanDateValue(offer.startDate);
  const expiry = cleanDateValue(offer.expiryDate);
  if (start && referenceDateStr < start) return 'scheduled';
  if (expiry && referenceDateStr > expiry) return 'expired';
  return 'active';
}

function offerTimestampScore(offer: PromotionalOffer): number {
  const candidate = offer.createdAt ?? offer.updatedAt;
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof (candidate as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return Number((candidate as { toMillis: () => number }).toMillis()) || 0;
  }
  if (typeof candidate === 'number' && Number.isFinite(candidate)) {
    return candidate;
  }
  if (typeof candidate === 'string') {
    const parsed = Date.parse(candidate);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function sortPromoOffersNewestFirst(
  offers: ReadonlyArray<PromotionalOffer>
): PromotionalOffer[] {
  return [...offers].sort((a, b) => offerTimestampScore(b) - offerTimestampScore(a));
}

export function filterCustomerVisiblePromoOffers(
  offers: ReadonlyArray<PromotionalOffer>,
  referenceDateStr = getTodayIST()
): PromotionalOffer[] {
  const normalized = offers.map((item) => normalizePromoOffer(item, item.id));
  const activeOnly = normalized.filter(
    (offer) => getPromoOfferScheduleStatus(offer, referenceDateStr) === 'active'
  );
  return sortPromoOffersNewestFirst(activeOnly);
}

export interface PromoOfferDraftInput {
  title: string;
  description?: string;
  discountPercent?: number | string;
  discountAmount?: number | string;
  bannerUrl?: string;
  promoCode?: string;
  startDate?: string;
  expiryDate?: string;
  enabled?: boolean;
}

export function validatePromoOfferDraft(input: PromoOfferDraftInput): {
  valid: boolean;
  error: string | null;
} {
  const title = String(input.title || '').trim();
  if (title.length < 2) {
    return { valid: false, error: 'Offer Title must be at least 2 characters.' };
  }
  if (title.length > 150) {
    return { valid: false, error: 'Offer Title must be 150 characters or fewer.' };
  }

  const pctStr = String(input.discountPercent ?? '').trim();
  const pct = pctStr === '' ? 0 : Number(pctStr);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    return { valid: false, error: 'Discount Percentage must be between 0% and 100%.' };
  }

  const amtStr = String(input.discountAmount ?? '').trim();
  const amt = amtStr === '' ? 0 : Number(amtStr);
  if (!Number.isFinite(amt) || amt < 0 || amt > 10_000_000) {
    return { valid: false, error: 'Discount Amount must be ₹0 or greater.' };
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
    return { valid: false, error: 'Offer Expiry Date cannot be earlier than Start Date.' };
  }

  return { valid: true, error: null };
}

export function formatPromoDiscountBadge(
  offer: Pick<PromotionalOffer, 'discountPercent' | 'discountAmount'>
): string {
  const pct = Math.max(0, Math.round(Number(offer.discountPercent) || 0));
  const amt = Math.max(0, Math.round(Number(offer.discountAmount) || 0));
  if (pct > 0 && amt > 0) {
    return `${pct}% + ₹${amt.toLocaleString('en-IN')} OFF`;
  }
  if (pct > 0) {
    return `${pct}% OFF`;
  }
  if (amt > 0) {
    return `₹${amt.toLocaleString('en-IN')} OFF`;
  }
  return 'SPECIAL OFFER';
}

export function findActiveOfferByPromoCode(
  offers: ReadonlyArray<PromotionalOffer>,
  rawCode: string,
  referenceDateStr = getTodayIST()
): PromotionalOffer | null {
  const cleanCode = sanitizePromoCode(rawCode);
  if (!cleanCode) return null;
  const active = filterCustomerVisiblePromoOffers(offers, referenceDateStr);
  return active.find((item) => sanitizePromoCode(item.promoCode) === cleanCode) || null;
}

export function applyPromoOfferToPayable(
  payableBeforePromo: number,
  offer: Pick<PromotionalOffer, 'discountPercent' | 'discountAmount'> | null
): {
  promoDiscount: number;
  finalAmount: number;
} {
  const safeBase = Math.max(0, Math.round(Number(payableBeforePromo) || 0));
  if (!offer || safeBase <= 0) {
    return { promoDiscount: 0, finalAmount: safeBase };
  }
  const pct = Math.max(0, Math.min(100, Math.round(Number(offer.discountPercent) || 0)));
  const flat = Math.max(0, Math.round(Number(offer.discountAmount) || 0));
  const pctDiscount = pct > 0 ? Math.round((safeBase * pct) / 100) : 0;
  const promoDiscount = Math.min(safeBase, pctDiscount + flat);
  return {
    promoDiscount,
    finalAmount: Math.max(0, safeBase - promoDiscount),
  };
}

export function shouldDeleteOfferBannerUrl(
  url: string,
  remainingBannerUrls: ReadonlyArray<string>
): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/icons/') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return false;
  }
  const isUploaded =
    trimmed.startsWith('/media/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://');
  if (!isUploaded) return false;
  return !remainingBannerUrls.some((item) => String(item || '').trim() === trimmed);
}
