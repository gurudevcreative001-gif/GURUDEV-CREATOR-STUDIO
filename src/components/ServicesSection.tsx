import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ShoppingBag } from 'lucide-react';
import { useIconCustomization } from '../context/IconCustomizationContext';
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
import { resolveIconOverrideForService } from '../utils/iconBackgroundUtils';
import { formatPriceINR } from '../utils/orderUtils';
import { calculateSelectiveServicePricing } from '../utils/pricing';
import { inferServiceIconKey, ServiceIcon } from './ServiceIcon';

interface ServicesSectionProps {
  services: ServiceItem[];
  settings: SiteSettings;
  selectedCategory: ServiceCategory | 'ALL';
  browseMode?: CatalogBrowseMode;
  onBack?: () => void;
  onBackToHome: () => void;
  onSelectService: (service: ServiceItem) => void;
  onOrderService?: (service: ServiceItem) => void;
}

export const ServicesSection: React.FC<ServicesSectionProps> = ({
  services,
  settings,
  selectedCategory,
  browseMode = 'category',
  onBack,
  onBackToHome,
  onSelectService,
  onOrderService,
}) => {
  const iconBgSettings = useIconCustomization();
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const selectTimerRef = useRef<number | null>(null);
  const [categoryScopedState, setCategoryScopedState] = useState<{
    categoryId: string;
    docs: ServiceItem[];
    ready: boolean;
  }>({ categoryId: '', docs: [], ready: false });

  useEffect(() => {
    return () => {
      if (selectTimerRef.current !== null) {
        window.clearTimeout(selectTimerRef.current);
      }
    };
  }, []);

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
      '',
      settings
    );
  }, [
    services,
    categoryScopedState,
    browseMode,
    activeCategoryConfig,
    liveCategories,
    settings,
  ]);

  const contextLabel =
    browseMode === 'all'
      ? 'All Services'
      : browseMode === 'new-arrivals'
        ? 'New Arrivals'
        : browseMode === 'special-offers'
          ? 'Special Offers'
          : activeCategoryConfig?.name || 'Service Category';

  const handleCardSelect = (service: ServiceItem) => {
    setSelectedServiceId(service.id);
    if (selectTimerRef.current !== null) {
      window.clearTimeout(selectTimerRef.current);
    }
    // Brief visual highlight before navigating so the selected card state registers crisply
    selectTimerRef.current = window.setTimeout(() => {
      onSelectService(service);
    }, 110);
  };

  return (
    <section
      id="services-catalog"
      aria-labelledby="services-heading"
      className="max-w-3xl mx-auto px-3.5 sm:px-6 pt-1 pb-24 sm:pb-12 space-y-4"
    >
      {/* Top Bar: white rounded-pill Back to Categories button */}
      <div className="flex items-center justify-start">
        <button
          type="button"
          data-testid="category-back-btn"
          onClick={onBack || onBackToHome}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-white text-[#0A0F1D] text-xs sm:text-sm font-bold shadow-[0_6px_18px_rgba(59,98,224,0.16)] border-2 border-white/90 hover:text-[#4C63FF] hover:shadow-[0_8px_22px_rgba(76,99,255,0.2)] transition-all cursor-pointer active:scale-95"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Back to Categories</span>
        </button>
      </div>

      {/* Centered Heading */}
      <div className="text-center space-y-1.5">
        <h1
          id="services-heading"
          className="font-display font-extrabold text-[24px] sm:text-[26px] text-[#0A0F1D] tracking-[-0.02em] leading-[1.2]"
        >
          Select Service
        </h1>
        <p className="text-[13.5px] font-semibold text-[#0A0F1D]/75 leading-[1.4]">
          {contextLabel} · {filteredServices.length}{' '}
          {filteredServices.length === 1 ? 'service' : 'services'}
        </p>
      </div>

      {/* Vertically Stacked Frosted White Rounded Horizontal Service Cards */}
      {filteredServices.length === 0 ? (
        <div className="gd-service-select-card p-8 text-center space-y-3">
          <p className="font-display text-[16px] font-bold text-[#0A0F1D] leading-snug">
            {browseMode === 'special-offers'
              ? 'No active special offers right now'
              : `No active services in ${contextLabel} yet`}
          </p>
          <p className="text-[14px] font-medium text-slate-600 leading-relaxed">
            Please return to the Categories page to explore other available services.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onBack || onBackToHome}
              className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#4C63FF] text-white text-[14px] font-bold shadow-md hover:bg-[#3B52EC] transition-colors cursor-pointer"
            >
              Back to Categories
            </button>
          </div>
        </div>
      ) : (
        <div data-testid="services-grid" className="flex flex-col gap-3 sm:gap-3.5">
          {filteredServices.map((service) => {
            // Only per-service specific discounts, no global storewide discount applied to all services
            const pricing = calculateSelectiveServicePricing(service, settings);
            const hasPrice = pricing.originalPrice > 0 || pricing.finalOfferPrice > 0;
            const hasDiscount = hasPrice && pricing.isOfferActive && pricing.discountAmount > 0;
            const resolvedCatId = resolveServiceCategoryId(service, liveCategories);
            const catObj = liveCategories.find((c) => c.id === resolvedCatId);
            const isSelected = selectedServiceId === service.id;
            const descriptionText = (service.description || '').trim();
            const isOrderEnabled = service.orderEnabled !== false;
            const specialBadge = (service.specialOfferBadge || '').trim();
            const hasServiceIconOverride = Boolean(
              resolveIconOverrideForService(
                iconBgSettings,
                service.id,
                inferServiceIconKey(service)
              )
            );

            return (
              <article
                key={service.id}
                data-service-id={service.id}
                data-category-id={resolvedCatId}
                data-selected={isSelected ? 'true' : 'false'}
                className={`gd-service-select-card overflow-hidden hover:-translate-y-0.5 ${
                  isSelected ? 'gd-service-select-card-selected' : ''
                }`}
              >
                <div className="w-full min-h-[78px] sm:min-h-[82px] px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4">
                  {/* Left: Optional Customized Service Icon + Clickable Service Name + Description + Special Offer Badge */}
                  <button
                    type="button"
                    onClick={() => handleCardSelect(service)}
                    aria-pressed={isSelected}
                    aria-label={`View details for ${service.name}${hasPrice ? ` for ${formatPriceINR(pricing.finalOfferPrice)}` : ''}`}
                    className="min-w-0 flex-1 flex items-center gap-3 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4C63FF] rounded-xl"
                  >
                    {hasServiceIconOverride && <ServiceIcon service={service} size="sm" />}
                    <div className="min-w-0 flex-1 flex flex-col items-start justify-center gap-0.5">
                      <div className="w-full flex flex-wrap items-center gap-1.5 min-w-0">
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="w-4.5 h-4.5 rounded-full bg-[#4C63FF] text-white inline-flex items-center justify-center shrink-0"
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                        <h2 className="gd-font-role-service-name font-display font-bold text-[14.5px] sm:text-[16px] text-[#0A0F1D] tracking-[-0.01em] leading-[1.3] break-words whitespace-normal min-w-0">
                          {service.name}
                        </h2>
                        {specialBadge && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-extrabold leading-none whitespace-nowrap">
                            {specialBadge}
                          </span>
                        )}
                      </div>
                      {descriptionText ? (
                        <p className="gd-font-role-description w-full text-[11.5px] sm:text-[12.5px] font-medium text-slate-600 leading-[1.35] line-clamp-2 break-words">
                          {descriptionText}
                        </p>
                      ) : (
                        browseMode !== 'category' &&
                        catObj?.name && (
                          <p className="w-full text-[11.5px] sm:text-[12.5px] font-medium text-slate-500 leading-[1.3] truncate">
                            {catObj.name}
                          </p>
                        )
                      )}
                    </div>
                  </button>

                  {/* Right: Red Discount Badge + Admin-Set Price (or Price on Request) + Separate Order Button */}
                  <div className="w-full sm:w-auto shrink-0 flex items-center justify-between sm:justify-end gap-2 sm:gap-3 pt-1.5 sm:pt-0 border-t border-slate-100 sm:border-t-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      {hasPrice ? (
                        <>
                          {hasDiscount && (
                            <span
                              data-testid={`service-discount-badge-${service.id}`}
                              className="inline-flex items-center px-2 py-1 rounded-full bg-[#EF4444] text-white text-[10px] sm:text-[11px] font-extrabold tracking-[0.01em] whitespace-nowrap leading-none shadow-[0_2px_8px_rgba(239,68,68,0.3)] shrink-0"
                            >
                              {pricing.discountPercentage > 0
                                ? `-${pricing.discountPercentage}%`
                                : `-₹${pricing.discountAmount}`}
                            </span>
                          )}
                          <div className="flex flex-col items-start sm:items-end justify-center leading-tight shrink-0">
                            <span
                              data-testid={`service-price-${service.id}`}
                              className="gd-font-role-price font-display tabular-nums text-[15px] sm:text-[17px] font-extrabold tracking-[-0.015em] text-[#4C63FF] whitespace-nowrap leading-none"
                            >
                              {formatPriceINR(pricing.finalOfferPrice)}
                            </span>
                            {hasDiscount && (
                              <span className="gd-font-role-price font-display tabular-nums text-[10.5px] sm:text-[11px] font-semibold text-[#64748B] line-through whitespace-nowrap mt-0.5">
                                {formatPriceINR(pricing.originalPrice)}
                              </span>
                            )}
                          </div>
                        </>
                      ) : (
                        <span
                          data-testid={`service-price-${service.id}`}
                          className="gd-font-role-price font-display text-[12px] sm:text-[13px] font-extrabold text-[#4C63FF] bg-[#EEF2FF] border border-[#C7D2FE] px-2.5 py-1 rounded-full whitespace-nowrap shrink-0"
                        >
                          Price on Request
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`service-order-btn-${service.id}`}
                      disabled={!isOrderEnabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isOrderEnabled) return;
                        if (onOrderService) {
                          onOrderService(service);
                        } else {
                          handleCardSelect(service);
                        }
                      }}
                      className={`gd-font-role-button min-h-[38px] px-3.5 sm:px-4 rounded-full text-[12px] sm:text-[12.5px] font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                        isOrderEnabled
                          ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)] cursor-pointer active:scale-95'
                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{isOrderEnabled ? 'Order' : 'Paused'}</span>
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
