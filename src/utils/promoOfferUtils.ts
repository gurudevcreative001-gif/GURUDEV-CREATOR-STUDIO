import type { OfferStatus, PromotionalOffer } from '../types/design.ts';
import { getTodayIST } from './discountOfferUtils.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';

function formatDateInIST(date: Date): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO slice
  }
  return date.toISOString().slice(0, 10);
}

function cleanDateValue(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (isoPrefix) {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed)) return formatDateInIST(new Date(parsed));
      return isoPrefix[1];
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return formatDateInIST(new Date(parsed));
    return '';
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return formatDateInIST(new Date(raw));
  }
  if (typeof raw === 'object') {
    const obj = raw as { toDate?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate() as Date;
        if (d instanceof Date && Number.isFinite(d.getTime())) {
          return formatDateInIST(d);
        }
      } catch {
        return '';
      }
    }
    const secs = Number(obj.seconds ?? obj._seconds);
    if (Number.isFinite(secs) && secs > 0) {
      return formatDateInIST(new Date(secs * 1000));
    }
  }
  return '';
}

function resolveOfferEnabledFlag(raw: Record<string, unknown>): boolean {
  if (raw.enabled === false) return false;
  if (raw.isLive === false) return false;
  if (raw.isActive === false) return false;
  if (typeof raw.status === 'string') {
    const status = raw.status.trim().toLowerCase();
    if (
      status === 'inactive' ||
      status === 'disabled' ||
      status === 'draft' ||
      status === 'paused' ||
      status === 'expired' ||
      status === 'archived' ||
      status === 'off'
    ) {
      return false;
    }
  }
  return true;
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

type LegacyPromoOfferInput = Partial<PromotionalOffer> & {
  offerTitle?: unknown;
  name?: unknown;
  offerDescription?: unknown;
  details?: unknown;
  imageUrl?: unknown;
  offerImage?: unknown;
  image?: unknown;
  discountPercentage?: unknown;
  discount?: unknown;
  flatDiscount?: unknown;
  code?: unknown;
  validFrom?: unknown;
  endDate?: unknown;
  validUntil?: unknown;
  validTill?: unknown;
  isLive?: unknown;
  isActive?: unknown;
  status?: unknown;
};

export function normalizePromoOffer(
  raw: LegacyPromoOfferInput,
  fallbackId = ''
): PromotionalOffer {
  const safeRaw = (raw && typeof raw === 'object' ? raw : {}) as LegacyPromoOfferInput;
  const id = sanitizePromoOfferId(
    typeof safeRaw.id === 'string' && safeRaw.id.trim() ? safeRaw.id : fallbackId
  );

  const rawPct = Number(
    safeRaw.discountPercent ?? safeRaw.discountPercentage ?? safeRaw.discount
  );
  const discountPercent = Number.isFinite(rawPct)
    ? Math.max(0, Math.min(100, Math.round(rawPct)))
    : 0;

  const rawAmt = Number(safeRaw.discountAmount ?? safeRaw.flatDiscount);
  const discountAmount = Number.isFinite(rawAmt)
    ? Math.max(0, Math.min(10_000_000, Math.round(rawAmt)))
    : 0;

  const rawTitle = safeRaw.title ?? safeRaw.offerTitle ?? safeRaw.name ?? '';
  const rawDescription =
    safeRaw.description ?? safeRaw.offerDescription ?? safeRaw.details ?? '';
  const rawBanner =
    safeRaw.bannerUrl ?? safeRaw.imageUrl ?? safeRaw.offerImage ?? safeRaw.image ?? '';
  const rawPromoCode = safeRaw.promoCode ?? safeRaw.code ?? '';
  const rawStart = safeRaw.startDate ?? safeRaw.validFrom ?? '';
  const rawExpiry =
    safeRaw.expiryDate ?? safeRaw.endDate ?? safeRaw.validUntil ?? safeRaw.validTill ?? '';

  return {
    id,
    title: String(rawTitle || '').trim().slice(0, 150) || 'Special Studio Offer',
    description: String(rawDescription || '').trim().slice(0, 1200),
    discountPercent,
    discountAmount,
    bannerUrl: sanitizePersistedMediaUrl(typeof rawBanner === 'string' ? rawBanner : '', 1000),
    promoCode: sanitizePromoCode(typeof rawPromoCode === 'string' ? rawPromoCode : ''),
    startDate: cleanDateValue(rawStart),
    expiryDate: cleanDateValue(rawExpiry),
    enabled: resolveOfferEnabledFlag(safeRaw as Record<string, unknown>),
    createdAt: safeRaw.createdAt,
    updatedAt: safeRaw.updatedAt,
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

export function formatOfferValidityLabel(
  offer: Pick<PromotionalOffer, 'startDate' | 'expiryDate'>
): string {
  const start = cleanDateValue(offer.startDate);
  const expiry = cleanDateValue(offer.expiryDate);
  if (start && expiry) return `${start} – ${expiry}`;
  if (expiry) return `Valid till ${expiry}`;
  if (start) return `From ${start}`;
  return 'Limited Time Offer';
}

export function findOfferById(
  offers: ReadonlyArray<PromotionalOffer>,
  offerId: string | null | undefined
): PromotionalOffer | null {
  const target = String(offerId || '').trim();
  if (!target) return null;
  return offers.find((item) => item.id === target) || null;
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

const roundCurrency2 = (value: number): number =>
  Math.round((Number(value) || 0) * 100) / 100;

export function applyPromoOfferToPayable(
  payableBeforePromo: number,
  offer: Pick<PromotionalOffer, 'discountPercent' | 'discountAmount'> | null
): {
  promoDiscount: number;
  finalAmount: number;
} {
  const safeBase = Math.max(0, roundCurrency2(Number(payableBeforePromo) || 0));
  if (!offer || safeBase <= 0) {
    return { promoDiscount: 0, finalAmount: safeBase };
  }
  const pct = Math.max(0, Math.min(100, roundCurrency2(Number(offer.discountPercent) || 0)));
  const flat = Math.max(0, roundCurrency2(Number(offer.discountAmount) || 0));
  const pctDiscount = pct > 0 ? roundCurrency2((safeBase * pct) / 100) : 0;
  const promoDiscount = Math.min(safeBase, roundCurrency2(pctDiscount + flat));
  return {
    promoDiscount,
    finalAmount: Math.max(0, roundCurrency2(safeBase - promoDiscount)),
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
