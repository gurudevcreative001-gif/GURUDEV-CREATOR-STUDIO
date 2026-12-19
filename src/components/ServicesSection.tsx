import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Eye,
  Image as ImageIcon,
  Search,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { subscribeServicesByCategory } from '../services/firebaseService';
import type {
  CatalogBrowseMode,
  ServiceCategory,
  ServiceItem,
  SiteSettings,
} from '../types/design';
import { filterServicesForCatalogMode } from '../utils/catalogBrowse';
import {
  getHomeDisplayCategories,
  normalizeCategoryConfigList,
  resolveCategoryBySelection,
  resolveServiceCategoryId,
} from '../utils/categoryUtils';
import { formatPriceINR } from '../utils/orderUtils';
import { calculateServicePricing, isStorewideOfferActive } from '../utils/pricing';
import { CategoryLogo } from './CategoryLogo';
import { ServiceIcon } from './ServiceIcon';

interface ServicesSectionProps {
  services: ServiceItem[];
  settings: SiteSettings;
  selectedCategory: ServiceCategory | 'ALL';
  browseMode?: CatalogBrowseMode;
  onBrowseModeChange?: (mode: CatalogBrowseMode) => void;
  onCategoryChange: (category: ServiceCategory) => void;
  onBack?: () => void;
  onBackToHome: () => void;
  onViewDetails: (service: ServiceItem) => void;
  onOrderService: (service: ServiceItem) => void;
}

export const ServicesSection: React.FC<ServicesSectionProps> = ({
  services,
  settings,
  selectedCategory,
  browseMode = 'category',
  onBrowseModeChange,
  onCategoryChange,
  onBack,
  onBackToHome,
  onViewDetails,
  onOrderService,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryScopedState, setCategoryScopedState] = useState<{
    categoryId: string;
    docs: ServiceItem[];
    ready: boolean;
  }>({ categoryId: '', docs: [], ready: false });

  const liveCategories = useMemo(
    () => normalizeCategoryConfigList(settings.categories).filter((c) => c.enabled !== false),
    [settings.categories]
  );

  const tabCategories = useMemo(() => {
    const homeFive = getHomeDisplayCategories(settings.categories);
    const extras = liveCategories.filter((c) => !homeFive.some((h) => h.id === c.id));
    return [...homeFive, ...extras];
  }, [liveCategories, settings.categories]);

  const activeCategoryConfig = useMemo(
    () =>
      resolveCategoryBySelection(selectedCategory, tabCategories) ||
      tabCategories[0] ||
      null,
    [selectedCategory, tabCategories]
  );

  // Live Firestore category-filtered query (`where('categoryId', '==', categoryId)`),
  // falling back cleanly to normalized storefront services if legacy docs lack `categoryId`.
  useEffect(() => {
    if (browseMode !== 'category' || !activeCategoryConfig?.id) {
      return undefined;
    }
    const targetCategoryId = activeCategoryConfig.id;
    let active = true;
    const unsubscribe = subscribeServicesByCategory(
      targetCategoryId,
      liveCategories,
      (docs) => {
        if (!active) return;
        setCategoryScopedState({ categoryId: targetCategoryId, docs, ready: true });
      },
      () => {
        if (!active) return;
        setCategoryScopedState({ categoryId: targetCategoryId, docs: [], ready: true });
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [browseMode, activeCategoryConfig?.id, liveCategories]);

  const filteredServices = useMemo(() => {
    if (browseMode === 'category' && !activeCategoryConfig) return [];
    const useCategoryQueryDocs =
      browseMode === 'category' &&
      activeCategoryConfig !== null &&
      categoryScopedState.ready &&
      categoryScopedState.categoryId === activeCategoryConfig.id &&
      categoryScopedState.docs.length > 0;
    const sourceServices = useCategoryQueryDocs ? categoryScopedState.docs : services;

    return filterServicesForCatalogMode(
      sourceServices,
      browseMode,
      activeCategoryConfig?.id || '',
      liveCategories,
      searchQuery,
      settings
    );
  }, [
    services,
    categoryScopedState,
    browseMode,
    activeCategoryConfig,
    liveCategories,
    searchQuery,
    settings,
  ]);

  const hasActiveStoreOffer = isStorewideOfferActive(settings);

  const pageHeading =
    browseMode === 'all'
      ? 'All Services'
      : browseMode === 'new-arrivals'
        ? 'New Arrivals'
        : browseMode === 'special-offers'
          ? 'Special Offers'
          : activeCategoryConfig?.name || 'Service Category';

  const pageSubtitle =
    browseMode === 'all'
      ? 'Complete catalog of graphic design and video editing services · '
      : browseMode === 'new-arrivals'
        ? 'Latest added creative design and video editing services · '
        : browseMode === 'special-offers'
          ? 'Active promotional deals and discounted studio packages · '
          : activeCategoryConfig?.description
            ? `${activeCategoryConfig.description} · `
            : '';

  return (
    <section
      id="services-catalog"
      aria-labelledby="services-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5 sm:space-y-6"
    >
      {/* Category Service Page Header with Back to Home Button */}
      <div className="gd-card rounded-3xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-[#4975B9]/30 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <div className="space-y-2">
          <button
            type="button"
            data-testid="category-back-btn"
            onClick={onBack || onBackToHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#ACC0ED]/45 border border-[#4975B9]/35 text-xs font-bold text-[#000000] hover:bg-[#4975B9] hover:text-white hover:border-[#4975B9] transition-all cursor-pointer active:scale-95"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Back to Categories</span>
          </button>

          <div className="flex items-center gap-3">
            {browseMode === 'category' && activeCategoryConfig && (
              <CategoryLogo category={activeCategoryConfig} size="md" />
            )}
            <h1
              id="services-heading"
              className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl text-[#000000] tracking-tight"
            >
              {pageHeading}
            </h1>
          </div>

          <p className="text-xs sm:text-sm text-slate-700">
            {pageSubtitle}
            Showing {filteredServices.length}{' '}
            {filteredServices.length === 1 ? 'active service' : 'active services'}
          </p>
        </div>

        {/* Search Input + Active Store Offer Badge */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
          {hasActiveStoreOffer && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#41D181]/25 border border-[#41D181] text-xs text-[#000000] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs">
              <Sparkles className="w-5 h-5 text-[#121B30] shrink-0 gd-svg-blink-glow" aria-hidden="true" />
              <span>
                {settings.discountLabel?.trim() || 'Special Studio Offer'}:{' '}
                {settings.discountPercent > 0 ? `${settings.discountPercent}% OFF` : ''}
                {settings.discountPercent > 0 && settings.discountFlat > 0 ? ' + ' : ''}
                {settings.discountFlat > 0 ? `${formatPriceINR(settings.discountFlat)} OFF` : ''}
                {settings.discountEndDate ? ` · Till ${settings.discountEndDate}` : ''}
              </span>
            </div>
          )}

          <div className="relative w-full sm:w-72">
            <Search
              className="w-5 h-5 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search in ${activeCategoryConfig?.name || 'category'}...`}
              aria-label="Search services in this category"
              className="w-full h-11 pl-11 pr-9 rounded-2xl bg-[#ACC0ED]/25 border border-[#4975B9]/40 text-sm text-[#000000] placeholder:text-slate-500 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#000000] p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

        </div>
      </div>

      {/* Category Switcher Tabs */}
      <div
        role="tablist"
        aria-label="Service categories"
        className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap"
      >
        {onBrowseModeChange && (
          <button
            type="button"
            role="tab"
            aria-selected={browseMode === 'all'}
            onClick={() => {
              setSearchQuery('');
              onBrowseModeChange('all');
            }}
            className={`shrink-0 min-h-[40px] px-3.5 py-1.5 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all active:scale-95 inline-flex items-center gap-1.5 cursor-pointer ${
              browseMode === 'all'
                ? 'bg-[#4975B9] text-white font-bold shadow-[0_4px_14px_rgba(73,117,185,0.28)]'
                : 'bg-white text-[#000000] border border-[#4975B9]/35 hover:border-[#4975B9] hover:bg-[#ACC0ED]/30 shadow-xs'
            }`}
          >
            <span>All Services</span>
          </button>
        )}
        {tabCategories.map((cat) => {
          const count = services.filter(
            (s) =>
              s.enabled &&
              s.isActive !== false &&
              resolveServiceCategoryId(s, liveCategories) === cat.id
          ).length;
          const active = browseMode === 'category' && activeCategoryConfig?.id === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSearchQuery('');
                onBrowseModeChange?.('category');
                onCategoryChange(cat.id);
              }}
              className={`shrink-0 min-h-[40px] px-3 py-1.5 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all active:scale-95 inline-flex items-center gap-1.5 cursor-pointer ${
                active
                  ? 'bg-[#4975B9] text-white font-bold shadow-[0_4px_14px_rgba(73,117,185,0.28)]'
                  : 'bg-white text-[#000000] border border-[#4975B9]/35 hover:border-[#4975B9] hover:bg-[#ACC0ED]/30 shadow-xs'
              }`}
            >
              <CategoryLogo category={cat} size="xs" />
              <span>
                {cat.name} ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Clean White Rounded Service Cards Grid */}
      {filteredServices.length === 0 ? (
        <div className="gd-card rounded-3xl p-8 text-center space-y-3 bg-white border border-[#4975B9]/30">
          <p className="text-base font-bold text-[#000000]">
            {searchQuery.trim()
              ? 'No matching services found'
              : browseMode === 'special-offers'
                ? 'No active special offers right now'
                : `No active services in ${pageHeading} yet`}
          </p>
          <p className="text-sm text-slate-700">
            {searchQuery.trim()
              ? 'Clear your search filter or browse all available services.'
              : browseMode === 'special-offers'
                ? 'Explore All Services to see our standard creative packages.'
                : 'Select another category above or return to the Home Screen.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {browseMode === 'special-offers' && onBrowseModeChange && (
              <button
                type="button"
                onClick={() => onBrowseModeChange('all')}
                className="gd-glow-btn-blue px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Browse All Services
              </button>
            )}
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="gd-glow-btn-blue px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Clear Search
              </button>
            )}
            <button
              type="button"
              onClick={onBackToHome}
              className="gd-glow-btn-royal px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
            >
              Back to Home Screen
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="services-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
        >
          {filteredServices.map((service) => {
            const pricing = calculateServicePricing(service, settings);
            const hasPrice = pricing.originalPrice > 0 || pricing.finalOfferPrice > 0;
            const resolvedCatId = resolveServiceCategoryId(service, liveCategories);
            const catObj = liveCategories.find((c) => c.id === resolvedCatId);

            return (
              <article
                key={service.id}
                data-service-id={service.id}
                data-category-id={resolvedCatId}
                className="group gd-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-4 bg-white border border-[#4975B9]/30 shadow-[0_4px_20px_rgba(18,27,48,0.08)] hover:border-[#4975B9] hover:shadow-[0_8px_24px_rgba(73,117,185,0.18)]"
              >
                <div className="space-y-3">
                  {/* Category label & active Offer Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-slate-600 min-w-0 truncate">
                      {catObj && <CategoryLogo category={catObj} size="xs" />}
                      <span className="truncate">{catObj?.name || service.category}</span>
                    </span>

                    {hasPrice && pricing.discountAmount > 0 && pricing.discountPercentage > 0 ? (
                      <span className="shrink-0 px-2.5 py-0.5 rounded-lg bg-[#41D181] text-[#000000] text-[11px] font-extrabold shadow-xs">
                        {pricing.discountPercentage}% OFF
                      </span>
                    ) : (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-slate-600 font-medium">
                        <Clock className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                        {service.turnaround}
                      </span>
                    )}
                  </div>

                  {/* Animated Service Icon + Name & Description */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <ServiceIcon service={service} size="md" />
                      <h2 className="font-display font-bold text-lg sm:text-xl text-[#000000] group-hover:text-[#4975B9] transition-colors leading-snug">
                        {service.name}
                      </h2>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed line-clamp-3">
                      {service.description}
                    </p>
                  </div>
                </div>

                {/* Price (when priced) or Turnaround & Actions */}
                <div className="space-y-3.5 pt-3 border-t border-[#4975B9]/20">
                  {hasPrice ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono-tabular text-xl font-extrabold text-[#000000] whitespace-nowrap">
                          {formatPriceINR(pricing.finalOfferPrice)}
                        </span>
                        {pricing.discountAmount > 0 && (
                          <span className="font-mono-tabular text-xs sm:text-sm text-slate-400 line-through whitespace-nowrap">
                            {formatPriceINR(pricing.originalPrice)}
                          </span>
                        )}
                      </div>

                      {pricing.discountAmount > 0 ? (
                        <span className="text-[11px] sm:text-xs font-bold text-[#121B30] bg-[#41D181]/25 px-2 py-0.5 rounded-md whitespace-nowrap">
                          Save {formatPriceINR(pricing.discountAmount)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-600 font-medium whitespace-nowrap">
                          Ready in {service.turnaround}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-700">
                      <span className="font-bold text-[#4975B9]">Custom Editing Quote</span>
                      <span className="text-[11px] text-slate-600 whitespace-nowrap">
                        Ready in {service.turnaround}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onViewDetails(service)}
                      aria-label={`View details for ${service.name}`}
                      className="gd-glow-btn-blue min-h-[44px] px-3 py-2 rounded-2xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
                      <span>View Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOrderService(service)}
                      aria-label={`Select service ${service.name}`}
                      className="gd-glow-btn-royal min-h-[44px] px-3 py-2 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBag className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
                      <span>{hasPrice ? 'Order Now' : 'Select Service'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
