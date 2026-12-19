import type {
  CatalogBrowseMode,
  DiscountRule,
  ServiceCategoryConfig,
  ServiceItem,
  SiteSettings,
} from '../types/design';
import {
  filterActiveServicesForCategory,
  resolveServiceCategoryId,
} from './categoryUtils';
import { calculateServicePricing, getTodayDateStringIST } from './pricing';

function getUpdatedAtMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
      return (value as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in value && typeof (value as { seconds: number }).seconds === 'number') {
      return (value as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

/**
 * Pure catalog filter supporting single-category view as well as
 * Shop The Sale collections (All Services, New Arrivals, Special Offers).
 */
export function filterServicesForCatalogMode(
  services: ServiceItem[],
  mode: CatalogBrowseMode,
  categoryId: string,
  categories: ServiceCategoryConfig[],
  searchQuery: string,
  settings: Pick<
    SiteSettings,
    'discountPercent' | 'discountFlat' | 'discountLabel' | 'discountStartDate' | 'discountEndDate' | 'categories'
  >,
  discounts: DiscountRule[] = []
): ServiceItem[] {
  if (mode === 'category') {
    return filterActiveServicesForCategory(services, categoryId, categories, searchQuery);
  }

  const activeCategoryIds = new Set(
    categories.filter((c) => c.enabled !== false).map((c) => c.id)
  );
  const q = searchQuery.trim().toLowerCase();

  const activeServices = services.filter((s) => {
    if (!s.enabled || s.isActive === false) return false;
    const resolvedCat = resolveServiceCategoryId(s, categories);
    if (activeCategoryIds.size > 0 && !activeCategoryIds.has(resolvedCat)) {
      return false;
    }
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      (s.category || '').toLowerCase().includes(q)
    );
  });

  if (mode === 'special-offers') {
    const todayIST = getTodayDateStringIST();
    return activeServices
      .filter((s) => {
        const pricing = calculateServicePricing(s, settings, todayIST, discounts);
        return pricing.isOfferActive || pricing.discountAmount > 0;
      })
      .sort((a, b) => {
        const pA = calculateServicePricing(a, settings, todayIST, discounts).discountPercentage;
        const pB = calculateServicePricing(b, settings, todayIST, discounts).discountPercentage;
        if (pB !== pA) return pB - pA;
        return (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
      });
  }

  if (mode === 'new-arrivals') {
    return [...activeServices]
      .sort((a, b) => {
        const tA = getUpdatedAtMs(a.updatedAt);
        const tB = getUpdatedAtMs(b.updatedAt);
        if (tB !== tA) return tB - tA;
        return (b.displayOrder ?? 0) - (a.displayOrder ?? 0);
      })
      .slice(0, 18);
  }

  // 'all' mode
  return [...activeServices].sort(
    (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
  );
}
