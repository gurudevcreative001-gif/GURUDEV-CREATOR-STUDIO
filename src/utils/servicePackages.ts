import type { ServiceItem, ServicePackage, SiteSettings } from '../types/design.ts';
import { calculateSelectiveServicePricing } from './pricing.ts';

export interface PackagePricingResult {
  originalPrice: number;
  discountAmount: number;
  discountPercentage: number;
  finalOfferPrice: number;
  isOfferActive: boolean;
}

const DEFAULT_QUANTITY_TIERS: ReadonlyArray<{
  id: string;
  multiplier: number;
  labelSuffix: string;
  bundleDiscountPercent: number;
  description: string;
}> = [
  {
    id: 'qty-1',
    multiplier: 1,
    labelSuffix: '1 Order',
    bundleDiscountPercent: 0,
    description: 'Standard single service order',
  },
  {
    id: 'qty-2',
    multiplier: 2,
    labelSuffix: '2 Orders',
    bundleDiscountPercent: 5,
    description: 'Double pack with 5% bundle savings',
  },
  {
    id: 'qty-3',
    multiplier: 3,
    labelSuffix: '3 Orders',
    bundleDiscountPercent: 10,
    description: 'Creator pack with 10% bundle savings',
  },
  {
    id: 'qty-5',
    multiplier: 5,
    labelSuffix: '5 Orders',
    bundleDiscountPercent: 20,
    description: 'Popular studio bundle with 20% savings',
  },
  {
    id: 'qty-10',
    multiplier: 10,
    labelSuffix: '10 Orders',
    bundleDiscountPercent: 30,
    description: 'Maximum value pack with 30% savings',
  },
];

export function parseServiceIdFromHash(hash: string): string | null {
  const clean = String(hash || '').trim();
  if (clean.startsWith('#service/')) {
    const id = clean.replace('#service/', '').trim();
    return id || null;
  }
  if (clean.startsWith('#packages/')) {
    const id = clean.replace('#packages/', '').trim();
    return id || null;
  }
  return null;
}

export function buildServiceDetailHash(serviceId: string): string {
  const clean = String(serviceId || '').trim();
  return clean ? `#service/${clean}` : '#service';
}

export function buildSelectPackageHash(serviceId: string): string {
  const clean = String(serviceId || '').trim();
  return clean ? `#packages/${clean}` : '#packages';
}

export function buildDefaultQuantityPackagesForService(
  service: ServiceItem,
  _settings?: SiteSettings | null
): ServicePackage[] {
  const unitOriginalPrice = Math.max(0, Number(service.price || 0));

  if (unitOriginalPrice <= 0) {
    return [
      {
        id: 'qty-1',
        name: `${service.name} — Standard`,
        description: 'Custom quote based on your requirements',
        turnaround: service.turnaround || '24 hrs',
        price: 0,
        discountEnabled: false,
        discountPercent: 0,
        enabled: true,
        displayOrder: 0,
        isDefault: true,
      },
    ];
  }

  return DEFAULT_QUANTITY_TIERS.map((tier, idx) => {
    return {
      id: tier.id,
      name: `${service.name} : ${tier.labelSuffix}`,
      description: tier.description,
      turnaround: service.turnaround || '24 hrs',
      price: Math.round(unitOriginalPrice * tier.multiplier),
      discountEnabled: false,
      discountPercent: 0,
      enabled: true,
      displayOrder: idx,
      isDefault: true,
    };
  });
}

export function getEffectivePackagesForService(
  service: ServiceItem | null | undefined,
  settings: SiteSettings | null | undefined,
  includeDefaults = true
): ServicePackage[] {
  if (!service) return [];
  const customMap = settings?.servicePackages;
  if (customMap && Array.isArray(customMap[service.id]) && customMap[service.id].length > 0) {
    return [...customMap[service.id]].sort(
      (a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0)
    );
  }
  const legacyPackages = (service as { packages?: unknown }).packages;
  if (Array.isArray(legacyPackages) && legacyPackages.length > 0) {
    return sanitizeServicePackagesList(legacyPackages).sort(
      (a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0)
    );
  }
  if (!includeDefaults) return [];
  return buildDefaultQuantityPackagesForService(service, settings);
}

export function sanitizeServicePackagesList(list: unknown): ServicePackage[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 30)
    .map((item, idx) => {
      const rawPrice = Number(item.price);
      const rawDiscount = Number(item.discountPercent);
      const rawOrder = Number(item.displayOrder);
      const cleanDesc =
        typeof item.description === 'string' && item.description.trim()
          ? item.description.trim().slice(0, 240)
          : '';
      const cleanTurnaround =
        typeof item.turnaround === 'string' && item.turnaround.trim()
          ? item.turnaround.trim().slice(0, 60)
          : '';
      return {
        id: String(item.id || `pkg-${idx + 1}`).trim().slice(0, 80),
        name: String(item.name || `Option ${idx + 1}`).trim().slice(0, 120),
        ...(cleanDesc ? { description: cleanDesc } : {}),
        ...(cleanTurnaround ? { turnaround: cleanTurnaround } : {}),
        price:
          Number.isFinite(rawPrice) && rawPrice >= 0
            ? Math.min(1_000_000, Math.round(rawPrice * 100) / 100)
            : 0,
        discountEnabled: Boolean(item.discountEnabled),
        discountPercent: Number.isFinite(rawDiscount)
          ? Math.max(0, Math.min(99, Math.round(rawDiscount)))
          : 0,
        enabled: item.enabled !== false,
        displayOrder: Number.isFinite(rawOrder) ? rawOrder : idx,
        ...(item.isDefault === true ? { isDefault: true } : {}),
      };
    });
}

export function normalizeServicePackagesMap(
  raw: unknown
): Record<string, ServicePackage[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, ServicePackage[]> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 200);
  for (const [rawServiceId, rawList] of entries) {
    const cleanId = String(rawServiceId || '').trim().slice(0, 128);
    if (!cleanId) continue;
    const cleanedList = sanitizeServicePackagesList(rawList).map((pkg) => {
      const { isDefault: _ignored, ...rest } = pkg;
      return rest;
    });
    if (cleanedList.length > 0) {
      result[cleanId] = cleanedList;
    }
  }
  return result;
}

export function formatOrderServiceNameWithPackage(
  serviceName: string,
  packageName?: string | null
): string {
  const cleanService = String(serviceName || '').trim();
  const cleanPackage = String(packageName || '').trim();
  if (!cleanPackage) {
    return cleanService;
  }
  if (cleanPackage.toLowerCase().startsWith(cleanService.toLowerCase())) {
    return cleanPackage;
  }
  return `${cleanService} (${cleanPackage})`;
}

function roundCurrency2(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function calculatePackagePricing(
  pkg: ServicePackage,
  service?: ServiceItem | null,
  settings?: SiteSettings | null
): PackagePricingResult {
  const basePricing = service ? calculateSelectiveServicePricing(service, settings ?? undefined) : null;
  const rawPrice =
    typeof pkg.price === 'number' && Number.isFinite(pkg.price) && pkg.price >= 0
      ? pkg.price
      : (basePricing?.originalPrice ?? 0);
  const originalPrice = Math.max(0, roundCurrency2(rawPrice));

  // 1. Explicit package-level discount takes highest priority
  if (pkg.discountEnabled && typeof pkg.discountPercent === 'number' && pkg.discountPercent > 0) {
    const discountPercent = Math.min(99, Math.round(pkg.discountPercent));
    const discountAmount = roundCurrency2((originalPrice * discountPercent) / 100);
    const finalOfferPrice = Math.max(0, roundCurrency2(originalPrice - discountAmount));
    return {
      originalPrice,
      discountAmount,
      discountPercentage: discountPercent,
      finalOfferPrice,
      isOfferActive: discountPercent > 0 && discountAmount > 0,
    };
  }

  // 2. When package has no explicit per-package discount, inherit selective service-level
  // discount if packages are default quantity tiers or have no explicit per-package discounts.
  const customServicePkgs = service ? settings?.servicePackages?.[service.id] : undefined;
  const serviceHasExplicitPkgDiscounts = Array.isArray(customServicePkgs)
    ? customServicePkgs.some((p) => Boolean(p.discountEnabled) && (Number(p.discountPercent) || 0) > 0)
    : false;

  if (
    basePricing &&
    basePricing.isOfferActive &&
    basePricing.discountAmount > 0 &&
    originalPrice > 0 &&
    (pkg.isDefault === true || !serviceHasExplicitPkgDiscounts)
  ) {
    let discountAmount = 0;
    if (basePricing.discountType === 'percentage') {
      discountAmount = roundCurrency2((originalPrice * basePricing.discountValue) / 100);
    } else if (basePricing.originalPrice > 0) {
      discountAmount = roundCurrency2(
        (originalPrice / basePricing.originalPrice) * basePricing.discountAmount
      );
    } else {
      discountAmount = Math.min(originalPrice, roundCurrency2(basePricing.discountAmount));
    }
    discountAmount = Math.max(0, Math.min(originalPrice, discountAmount));
    const finalOfferPrice = Math.max(0, roundCurrency2(originalPrice - discountAmount));
    const discountPercentage =
      originalPrice > 0 && discountAmount > 0
        ? Math.min(100, Math.round((discountAmount / originalPrice) * 100))
        : 0;
    return {
      originalPrice,
      discountAmount,
      discountPercentage,
      finalOfferPrice,
      isOfferActive: discountAmount > 0,
    };
  }

  return {
    originalPrice,
    discountAmount: 0,
    discountPercentage: 0,
    finalOfferPrice: originalPrice,
    isOfferActive: false,
  };
}

export function formatPriceExactINR(amount: number): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
