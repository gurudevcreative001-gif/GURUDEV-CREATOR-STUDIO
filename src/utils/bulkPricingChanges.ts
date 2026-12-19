import type { ServiceDiscountType, ServiceItem, SiteSettings } from '../types/design.ts';
import {
  normalizeDateString,
  normalizeDiscountType,
  normalizeServiceDiscountFields,
  validateServicePricingInput,
} from './pricing.ts';

export interface BulkPriceDraft {
  price: string;
  offerEnabled: boolean;
  discountType: ServiceDiscountType;
  discountValue: string;
  customOfferPrice: string;
  offerStartDate: string;
  offerEndDate: string;
}

export interface StorewideDealDraft {
  discountPercent: string;
  discountFlat: string;
  discountLabel: string;
  discountStartDate: string;
  discountEndDate: string;
}

function parseOptionalRoundedInt(raw: string): number | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed);
}

/**
 * Parses an optional discount field where blank / empty ("") is cleanly treated as 0.
 * Returns null only when non-empty garbage text cannot be parsed as a number.
 */
function parseDiscountIntOrZero(raw: string): number | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed);
}

export function serviceToBulkPriceDraft(
  service: Pick<
    ServiceItem,
    | 'price'
    | 'discountType'
    | 'discountValue'
    | 'customOfferPrice'
    | 'offerEnabled'
    | 'offerStartDate'
    | 'offerEndDate'
  >
): BulkPriceDraft {
  const norm = normalizeServiceDiscountFields(service);
  return {
    price: String(norm.price),
    offerEnabled: norm.offerEnabled,
    discountType: norm.discountType,
    discountValue: String(norm.discountValue),
    customOfferPrice: norm.customOfferPrice === null ? '' : String(norm.customOfferPrice),
    offerStartDate: norm.offerStartDate,
    offerEndDate: norm.offerEndDate,
  };
}

export function settingsToStorewideDealDraft(
  settings?: Pick<
    SiteSettings,
    'discountPercent' | 'discountFlat' | 'discountLabel' | 'discountStartDate' | 'discountEndDate'
  > | null
): StorewideDealDraft {
  return {
    discountPercent: String(Math.max(0, Math.min(100, Math.round(Number(settings?.discountPercent) || 0)))),
    discountFlat: String(Math.max(0, Math.round(Number(settings?.discountFlat) || 0))),
    discountLabel: String(settings?.discountLabel || '').trim(),
    discountStartDate: normalizeDateString(settings?.discountStartDate),
    discountEndDate: normalizeDateString(settings?.discountEndDate),
  };
}

export function createServicePriceBaselineMap(
  services: ReadonlyArray<ServiceItem>
): Record<string, BulkPriceDraft> {
  const map: Record<string, BulkPriceDraft> = {};
  for (const svc of services) {
    if (!svc.id) continue;
    map[svc.id] = serviceToBulkPriceDraft(svc);
  }
  return map;
}

function numericFieldChanged(draftRaw: string, baselineRaw: string): boolean {
  const draftTrim = String(draftRaw ?? '').trim();
  const baseTrim = String(baselineRaw ?? '').trim();
  if (draftTrim === baseTrim) return false;

  const draftNum = parseOptionalRoundedInt(draftTrim);
  const baseNum = parseOptionalRoundedInt(baseTrim);

  if (draftNum === null || baseNum === null) {
    return draftTrim !== baseTrim;
  }
  return draftNum !== baseNum;
}

function discountFieldChanged(draftRaw: string, baselineRaw: string): boolean {
  const draftNum = parseDiscountIntOrZero(draftRaw);
  const baseNum = parseDiscountIntOrZero(baselineRaw);
  if (draftNum === null || baseNum === null) {
    return String(draftRaw ?? '').trim() !== String(baselineRaw ?? '').trim();
  }
  return draftNum !== baseNum;
}

/**
 * Accurately compares every editable price & promotional offer field against
 * the Firebase-loaded baseline snapshot so no change is ever missed.
 */
export function hasServicePriceOrOfferChanged(
  draft: BulkPriceDraft,
  baseline: BulkPriceDraft
): boolean {
  if (numericFieldChanged(draft.price, baseline.price)) return true;
  if (Boolean(draft.offerEnabled) !== Boolean(baseline.offerEnabled)) return true;

  const draftType = normalizeDiscountType(draft.discountType);
  const baseType = normalizeDiscountType(baseline.discountType);
  if (draftType !== baseType) return true;

  if (discountFieldChanged(draft.discountValue, baseline.discountValue)) return true;
  if (numericFieldChanged(draft.customOfferPrice, baseline.customOfferPrice)) return true;

  const draftStart = String(draft.offerStartDate || '').trim();
  const baseStart = normalizeDateString(baseline.offerStartDate);
  if (draftStart !== baseStart) return true;

  const draftEnd = String(draft.offerEndDate || '').trim();
  const baseEnd = normalizeDateString(baseline.offerEndDate);
  if (draftEnd !== baseEnd) return true;

  return false;
}

export function hasStorewideDealChanged(
  draft: StorewideDealDraft,
  baseline: StorewideDealDraft
): boolean {
  if (discountFieldChanged(draft.discountPercent, baseline.discountPercent)) return true;
  if (discountFieldChanged(draft.discountFlat, baseline.discountFlat)) return true;
  if (String(draft.discountLabel || '').trim() !== String(baseline.discountLabel || '').trim()) {
    return true;
  }
  if (String(draft.discountStartDate || '').trim() !== normalizeDateString(baseline.discountStartDate)) {
    return true;
  }
  if (String(draft.discountEndDate || '').trim() !== normalizeDateString(baseline.discountEndDate)) {
    return true;
  }
  return false;
}

export function normalizeStorewideDealValues(draft: StorewideDealDraft): {
  valid: boolean;
  error: string | null;
  discountPercent: number;
  discountFlat: number;
  discountLabel: string;
  discountStartDate: string;
  discountEndDate: string;
} {
  const pct = parseDiscountIntOrZero(draft.discountPercent);
  const flat = parseDiscountIntOrZero(draft.discountFlat);

  if (pct === null || pct < 0 || pct > 100) {
    return {
      valid: false,
      error: 'Storewide Discount % must be between 0% and 100%.',
      discountPercent: 0,
      discountFlat: 0,
      discountLabel: '',
      discountStartDate: '',
      discountEndDate: '',
    };
  }
  if (flat === null || flat < 0) {
    return {
      valid: false,
      error: 'Storewide Flat Discount cannot be negative.',
      discountPercent: pct,
      discountFlat: 0,
      discountLabel: '',
      discountStartDate: '',
      discountEndDate: '',
    };
  }

  const startRaw = String(draft.discountStartDate || '').trim();
  const endRaw = String(draft.discountEndDate || '').trim();
  if (startRaw && !/^\d{4}-\d{2}-\d{2}$/.test(startRaw)) {
    return {
      valid: false,
      error: 'Offer Start Date must use YYYY-MM-DD format.',
      discountPercent: pct,
      discountFlat: flat,
      discountLabel: '',
      discountStartDate: '',
      discountEndDate: '',
    };
  }
  if (endRaw && !/^\d{4}-\d{2}-\d{2}$/.test(endRaw)) {
    return {
      valid: false,
      error: 'Offer End Date must use YYYY-MM-DD format.',
      discountPercent: pct,
      discountFlat: flat,
      discountLabel: '',
      discountStartDate: '',
      discountEndDate: '',
    };
  }
  if (startRaw && endRaw && endRaw < startRaw) {
    return {
      valid: false,
      error: 'Offer End Date cannot be earlier than Offer Start Date.',
      discountPercent: pct,
      discountFlat: flat,
      discountLabel: '',
      discountStartDate: startRaw,
      discountEndDate: endRaw,
    };
  }

  return {
    valid: true,
    error: null,
    discountPercent: pct,
    discountFlat: flat,
    discountLabel: String(draft.discountLabel || '').trim().slice(0, 80),
    discountStartDate: startRaw,
    discountEndDate: endRaw,
  };
}

/**
 * Syncs live Firebase services into baseline + draft state while preserving any
 * unsaved edits the Admin has currently made in the UI.
 */
export function reconcileBulkPricingSnapshots(
  services: ReadonlyArray<ServiceItem>,
  prevBaselineById: Record<string, BulkPriceDraft>,
  prevDraftsById: Record<string, BulkPriceDraft>
): {
  baselineById: Record<string, BulkPriceDraft>;
  draftsById: Record<string, BulkPriceDraft>;
} {
  const nextBaselineById = createServicePriceBaselineMap(services);
  const nextDraftsById: Record<string, BulkPriceDraft> = {};

  for (const svc of services) {
    if (!svc.id) continue;
    const prevBase = prevBaselineById[svc.id];
    const prevDraft = prevDraftsById[svc.id];
    const hasLocalUnsavedEdit =
      Boolean(prevDraft) &&
      hasServicePriceOrOfferChanged(prevDraft, prevBase || nextBaselineById[svc.id]);

    nextDraftsById[svc.id] = hasLocalUnsavedEdit ? prevDraft : nextBaselineById[svc.id];
  }

  return {
    baselineById: nextBaselineById,
    draftsById: nextDraftsById,
  };
}

/**
 * Updates both baseline and draft snapshots for saved services after Firestore
 * confirms the write succeeded.
 */
export function markBulkServicesSaved(
  savedServices: ReadonlyArray<ServiceItem>,
  prevBaselineById: Record<string, BulkPriceDraft>,
  prevDraftsById: Record<string, BulkPriceDraft>
): {
  baselineById: Record<string, BulkPriceDraft>;
  draftsById: Record<string, BulkPriceDraft>;
} {
  const nextBaselineById = { ...prevBaselineById };
  const nextDraftsById = { ...prevDraftsById };
  for (const svc of savedServices) {
    const savedDraft = serviceToBulkPriceDraft(svc);
    nextBaselineById[svc.id] = savedDraft;
    nextDraftsById[svc.id] = savedDraft;
  }
  return {
    baselineById: nextBaselineById,
    draftsById: nextDraftsById,
  };
}

export interface DetectedBulkPriceChanges {
  modifiedIds: string[];
  changedServices: ServiceItem[];
  validationError: string | null;
}

/**
 * Detects ALL modified services across the full catalog (never limited by active
 * search or category filter) and validates every modified entry before saving.
 */
export function detectModifiedBulkServices(
  allServices: ReadonlyArray<ServiceItem>,
  draftsById: Record<string, BulkPriceDraft>,
  baselineById: Record<string, BulkPriceDraft>
): DetectedBulkPriceChanges {
  const modifiedIds: string[] = [];
  const changedServices: ServiceItem[] = [];

  for (const svc of allServices) {
    const baseline = baselineById[svc.id] || serviceToBulkPriceDraft(svc);
    const draft = draftsById[svc.id] || baseline;
    if (!hasServicePriceOrOfferChanged(draft, baseline)) {
      continue;
    }

    modifiedIds.push(svc.id);

    const validation = validateServicePricingInput({
      serviceName: svc.name,
      price: draft.price,
      offerEnabled: draft.offerEnabled,
      discountType: draft.discountType,
      discountValue: draft.discountValue,
      customOfferPrice: draft.customOfferPrice === '' ? null : draft.customOfferPrice,
      offerStartDate: draft.offerStartDate,
      offerEndDate: draft.offerEndDate,
    });

    if (!validation.valid) {
      return {
        modifiedIds,
        changedServices: [],
        validationError: validation.firstError || `Invalid pricing on "${svc.name}".`,
      };
    }

    const nextNorm = normalizeServiceDiscountFields({
      price: Number(draft.price),
      offerEnabled: draft.offerEnabled,
      discountType: draft.discountType,
      discountValue: String(draft.discountValue ?? '').trim() === '' ? 0 : Number(draft.discountValue) || 0,
      customOfferPrice: String(draft.customOfferPrice ?? '').trim() === '' ? null : Number(draft.customOfferPrice),
      offerStartDate: draft.offerStartDate,
      offerEndDate: draft.offerEndDate,
    });

    changedServices.push({
      ...svc,
      ...nextNorm,
      originalPrice: nextNorm.price,
    });
  }

  return {
    modifiedIds,
    changedServices,
    validationError: null,
  };
}
