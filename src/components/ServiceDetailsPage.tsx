import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Images,
  Sparkles,
} from 'lucide-react';
import type { ServiceItem, SiteSettings } from '../types/design';
import {
  normalizeCategoryConfigList,
  resolveServiceCategoryId,
} from '../utils/categoryUtils';
import { formatPriceINR } from '../utils/orderUtils';
import { calculateSelectiveServicePricing } from '../utils/pricing';
import { getServiceGalleryPhotos, stepGalleryIndex } from '../utils/serviceDetailsUtils';
import { CategoryLogo } from './CategoryLogo';
import { SafeImage } from './SafeImage';
import { ServiceIcon } from './ServiceIcon';

interface ServiceDetailsPageProps {
  service: ServiceItem | null;
  settings: SiteSettings;
  onBack: () => void;
  onBookNow: (service: ServiceItem) => void;
}

export const ServiceDetailsPage: React.FC<ServiceDetailsPageProps> = ({
  service,
  settings,
  onBack,
  onBookNow,
}) => {
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  const allPhotos = useMemo(() => getServiceGalleryPhotos(service), [service]);

  if (!service) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 pt-2 pb-24 sm:pb-12 space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-white text-[#0A0F1D] text-xs sm:text-sm font-bold shadow-[0_6px_18px_rgba(59,98,224,0.16)] border-2 border-white/90 hover:text-[#5B4CE6] cursor-pointer active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Services</span>
        </button>

        <div className="gd-service-select-card p-8 text-center space-y-3">
          <h1 className="font-display font-extrabold text-xl text-[#0A0F1D]">
            Service not found
          </h1>
          <p className="text-sm text-slate-600">
            This service may have been removed or disabled. Please choose another service.
          </p>
        </div>
      </section>
    );
  }

  const pricing = calculateSelectiveServicePricing(service, settings);
  const hasPrice = pricing.originalPrice > 0 || pricing.finalOfferPrice > 0;
  const hasDiscount = hasPrice && pricing.isOfferActive && pricing.discountAmount > 0;
  const categories = normalizeCategoryConfigList(settings.categories);
  const resolvedCatId = resolveServiceCategoryId(service, categories);
  const categoryObj = categories.find((c) => c.id === resolvedCatId);
  const displayedFeatures =
    service.features && service.features.length > 0
      ? service.features
      : service.deliverables || [];
  const activePhotoUrl = allPhotos[activePhotoIdx] || allPhotos[0] || '';

  return (
    <section
      data-testid="service-details-page"
      aria-labelledby="service-detail-page-title"
      className="max-w-3xl mx-auto px-3.5 sm:px-6 pt-1 pb-24 sm:pb-12 space-y-4"
    >
      {/* Top Back Pill */}
      <div className="flex items-center justify-start">
        <button
          type="button"
          data-testid="details-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-white text-[#0A0F1D] text-xs sm:text-sm font-bold shadow-[0_6px_18px_rgba(59,98,224,0.16)] border-2 border-white/90 hover:text-[#5B4CE6] transition-all cursor-pointer active:scale-95"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Back to Services</span>
        </button>
      </div>

      {/* Main Dedicated Service Details Card */}
      <article className="gd-service-select-card p-4 sm:p-6 space-y-4">
        {/* Category + Turnaround + Centered Service Name */}
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.06em] text-[#5B4CE6] break-words">
              {categoryObj && <CategoryLogo category={categoryObj} size="xs" />}
              <span>{categoryObj?.name || service.category}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EEF2FF] text-[11.5px] font-bold text-[#0A0F1D]">
              <Clock className="w-3.5 h-3.5 text-[#5B4CE6]" aria-hidden="true" />
              {service.turnaround || '24 hrs'}
            </span>
          </div>

          <div className="flex flex-col items-center text-center gap-2.5 pt-1">
            <ServiceIcon service={service} size="md" />
            <h1
              id="service-detail-page-title"
              className="gd-font-role-heading gd-font-role-service-name font-display font-extrabold text-[24px] text-[#0A0F1D] tracking-[-0.02em] leading-[1.25] break-words whitespace-normal"
            >
              {service.name}
            </h1>
          </div>
        </div>

        {/* Service Photos Gallery (when uploaded) or Clean Studio Banner */}
        {allPhotos.length > 0 ? (
          <div className="space-y-2.5">
            <div className="relative rounded-[20px] overflow-hidden bg-[#121B30] aspect-[16/10] shadow-inner">
              <SafeImage
                src={activePhotoUrl}
                alt={`${service.name} photo ${activePhotoIdx + 1}`}
                fallbackLabel={service.name}
                eager
                className="w-full h-full"
              />
              {allPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActivePhotoIdx((prev) => stepGalleryIndex(prev, allPhotos.length, -1))
                    }
                    aria-label="Previous photo"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 text-[#0A0F1D] shadow-md flex items-center justify-center cursor-pointer active:scale-95"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActivePhotoIdx((prev) => stepGalleryIndex(prev, allPhotos.length, 1))
                    }
                    aria-label="Next photo"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 text-[#0A0F1D] shadow-md flex items-center justify-center cursor-pointer active:scale-95"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            {allPhotos.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {allPhotos.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    aria-label={`View photo ${idx + 1}`}
                    className={`shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${
                      idx === activePhotoIdx
                        ? 'border-[#5B4CE6] scale-[1.04]'
                        : 'border-white opacity-70 hover:opacity-100'
                    }`}
                  >
                    <SafeImage src={url} alt={`Thumbnail ${idx + 1}`} className="w-full h-full" />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-[18px] bg-gradient-to-r from-[#121B30] via-[#2B4380] to-[#5B4CE6] text-white px-4 py-3.5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Images className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-100">
                Gurudev Creator Studio
              </p>
              <p className="text-[14.5px] font-bold text-white leading-snug break-words">
                Professional Studio Service
              </p>
            </div>
          </div>
        )}

        {/* Starting Price Summary */}
        <div className="rounded-2xl bg-[#F4F7FF] border border-indigo-100 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
              {hasPrice ? 'Starting Price' : 'Pricing'}
            </p>
            {hasPrice ? (
              <div className="flex items-baseline gap-2 flex-wrap mt-0.5">
                <span className="gd-font-role-price font-display tabular-nums text-[20px] font-bold tracking-[-0.01em] text-[#5B4CE6]">
                  {formatPriceINR(pricing.finalOfferPrice)}
                </span>
                {hasDiscount && (
                  <span className="gd-font-role-price font-display tabular-nums text-[12.5px] font-medium text-[#64748B] line-through">
                    {formatPriceINR(pricing.originalPrice)}
                  </span>
                )}
              </div>
            ) : (
              <p className="font-display text-[16px] font-bold text-[#5B4CE6] mt-0.5">
                Price on Request
              </p>
            )}
          </div>
          {hasDiscount && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E03131] text-white text-[11.5px] font-bold tracking-[0.01em] leading-none shadow-[0_2px_8px_rgba(224,49,49,0.28)]">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              {pricing.discountPercentage > 0
                ? `-${pricing.discountPercentage}%`
                : `-₹${pricing.discountAmount}`}
            </span>
          )}
        </div>

        {/* Description */}
        <div className="space-y-2 text-center pt-1">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#5B4CE6]">
            About This Service
          </h2>
          <p className="text-[14.5px] font-medium text-slate-700 leading-[1.55] whitespace-pre-line break-words">
            {service.description}
          </p>
        </div>

        {/* Included Features */}
        {displayedFeatures.length > 0 && (
          <div className="space-y-2.5">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#5B4CE6] text-center">
              Included Features &amp; Deliverables
            </h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {displayedFeatures.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-[14px] font-medium text-[#0A0F1D] bg-[#F6F8FF] rounded-xl px-3.5 py-2.5 border border-indigo-100/80 leading-[1.45]"
                >
                  <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="break-words">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Primary CTA -> Direct Individual Service Booking */}
        <div className="pt-1">
          <button
            type="button"
            data-testid="book-now-cta-btn"
            onClick={() => onBookNow(service)}
            className="w-full min-h-[52px] px-6 py-3.5 rounded-full bg-gradient-to-r from-[#5B4CE6] to-[#4338CA] hover:from-[#4F46E5] hover:to-[#3730A3] text-white font-display font-extrabold text-base inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(91,76,230,0.34)] transition-all active:scale-[0.985] cursor-pointer"
          >
            <span>Book Now</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </article>
    </section>
  );
};
