import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  Images,
  ShoppingBag,
  Sparkles,
  X,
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
import { ImageReveal } from './motion/ImageReveal';
import { SafeImage } from './SafeImage';
import { ServiceIcon } from './ServiceIcon';

interface ServiceDetailModalProps {
  service: ServiceItem | null;
  settings?: SiteSettings;
  onClose: () => void;
  onOrderNow: (service: ServiceItem) => void;
}

export const ServiceDetailModal: React.FC<ServiceDetailModalProps> = ({
  service,
  settings,
  onClose,
  onOrderNow,
}) => {
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const allPhotos = useMemo(() => getServiceGalleryPhotos(service), [service]);

  useEffect(() => {
    setActivePhotoIdx(0);
  }, [service?.id]);

  useEffect(() => {
    if (allPhotos.length > 0 && activePhotoIdx >= allPhotos.length) {
      setActivePhotoIdx(0);
    }
  }, [allPhotos.length, activePhotoIdx]);

  useEffect(() => {
    if (!service) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && allPhotos.length > 1) {
        setActivePhotoIdx((prev) => stepGalleryIndex(prev, allPhotos.length, -1));
      } else if (e.key === 'ArrowRight' && allPhotos.length > 1) {
        setActivePhotoIdx((prev) => stepGalleryIndex(prev, allPhotos.length, 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [service, allPhotos.length, onClose]);

  if (!service) return null;

  const pricing = calculateSelectiveServicePricing(service, settings);
  const hasPrice = pricing.originalPrice > 0 || pricing.finalOfferPrice > 0;
  const categories = normalizeCategoryConfigList(settings?.categories);
  const resolvedCatId = resolveServiceCategoryId(service, categories);
  const categoryObj = categories.find((c) => c.id === resolvedCatId);
  const isCatEnabled = categoryObj ? categoryObj.enabled !== false : true;
  const isSvcEnabled = service.enabled !== false && service.isActive !== false;
  const isDisabled = !isCatEnabled || !isSvcEnabled;

  const activePhotoUrl = allPhotos[activePhotoIdx] || allPhotos[0] || '';
  const displayedFeatures =
    service.features && service.features.length > 0
      ? service.features
      : service.deliverables || [];

  const handlePrevPhoto = () => {
    setActivePhotoIdx((prev) => stepGalleryIndex(prev, allPhotos.length, -1));
  };

  const handleNextPhoto = () => {
    setActivePhotoIdx((prev) => stepGalleryIndex(prev, allPhotos.length, 1));
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (allPhotos.length <= 1 || e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || allPhotos.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;

    if (Math.abs(deltaX) >= 40) {
      if (deltaX > 0) {
        handlePrevPhoto();
      } else {
        handleNextPhoto();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#121B30]/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-detail-title"
      data-testid="service-detail-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-[32px] sm:rounded-[30px] bg-white border border-[#4975B9]/35 shadow-[0_24px_60px_rgba(18,27,48,0.38)] text-[#000000] relative">
        {/* iPhone-style Top Sheet Pill Handle (visible on mobile) */}
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#ACC0ED]/45 px-5 sm:px-7 pt-2.5 pb-3.5 rounded-t-[32px] sm:rounded-t-[30px]">
          <div className="sm:hidden w-11 h-1.5 rounded-full bg-[#ACC0ED] mx-auto mb-3" />

          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {categoryObj && <CategoryLogo category={categoryObj} size="sm" />}
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#4975B9] truncate">
                  {categoryObj?.name || service.category}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#ACC0ED]/35 text-[11px] font-bold text-[#121B30]">
                  <Clock className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                  {service.turnaround}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <ServiceIcon service={service} size="md" />
                <h2
                  id="service-detail-title"
                  className="font-display font-extrabold text-xl sm:text-2xl text-[#000000] leading-tight"
                >
                  {service.name}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close service details"
              data-testid="service-detail-close-btn"
              className="shrink-0 w-10 h-10 rounded-full bg-[#ACC0ED]/40 border border-[#4975B9]/30 text-[#121B30] hover:bg-[#4975B9] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-7 space-y-5">
          {/* Swipeable Multiple Photos Gallery (shows live uploaded service photos only) */}
          {allPhotos.length > 0 ? (
            <div className="space-y-3" data-testid="service-detail-gallery">
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="relative rounded-[24px] overflow-hidden bg-[#121B30] border border-[#4975B9]/30 aspect-[16/10] flex items-center justify-center shadow-inner select-none touch-pan-y"
              >
                <ImageReveal
                  key={activePhotoUrl}
                  variant="fade"
                  immediate
                  durationMs={420}
                  sheen={false}
                  className="w-full h-full"
                >
                  <SafeImage
                    src={activePhotoUrl}
                    alt={`${service.name} photo ${activePhotoIdx + 1}`}
                    fallbackLabel={service.name}
                    eager
                    className="w-full h-full"
                  />
                </ImageReveal>

                {allPhotos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrevPhoto}
                      aria-label="Previous photo"
                      data-testid="gallery-prev-btn"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#121B30] shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextPhoto}
                      aria-label="Next photo"
                      data-testid="gallery-next-btn"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#121B30] shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>

                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-xl bg-[#121B30]/75 text-white font-mono-tabular text-xs font-bold backdrop-blur-xs">
                      {activePhotoIdx + 1} / {allPhotos.length}
                    </div>

                    {/* Dot Indicators */}
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#121B30]/55 backdrop-blur-xs">
                      {allPhotos.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActivePhotoIdx(idx)}
                          aria-label={`Go to photo ${idx + 1}`}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            activePhotoIdx === idx
                              ? 'w-5 bg-white'
                              : 'w-2 bg-white/50 hover:bg-white/80'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              {allPhotos.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {allPhotos.map((photoUrl, idx) => (
                    <button
                      key={`${photoUrl}-${idx}`}
                      type="button"
                      onClick={() => setActivePhotoIdx(idx)}
                      aria-label={`Show photo ${idx + 1}`}
                      className={`shrink-0 w-16 h-16 rounded-2xl overflow-hidden border-2 cursor-pointer transition-all ${
                        activePhotoIdx === idx
                          ? 'border-[#4975B9] ring-2 ring-[#4975B9]/30 scale-[1.03]'
                          : 'border-[#ACC0ED]/70 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <SafeImage
                        src={photoUrl}
                        alt={`Thumbnail ${idx + 1}`}
                        className="w-full h-full"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[24px] bg-gradient-to-r from-[#121B30] to-[#4975B9] text-white p-4 sm:p-5 flex items-center justify-between gap-4 border border-[#4975B9]/40">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <Images className="w-6 h-6 text-[#ACC0ED]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#ACC0ED]">
                    Gurudev Studio Service
                  </p>
                  <p className="text-sm font-bold text-white truncate">
                    Custom tailored {categoryObj?.name || service.category}
                  </p>
                </div>
              </div>
              <span className="shrink-0 px-3 py-1.5 rounded-xl bg-white/15 border border-white/25 text-xs font-bold">
                {service.turnaround}
              </span>
            </div>
          )}

          {/* Full Service Description */}
          <div className="space-y-1.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#4975B9]">
              Service Overview
            </h3>
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
              {service.description}
            </p>
          </div>

          {/* Price, Discount & Savings Breakdown */}
          {hasPrice ? (
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#4975B9]/35 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {pricing.discountAmount > 0 ? 'Final Offer Price' : 'Service Price'}
                </span>
                {pricing.isOfferActive && pricing.discountAmount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E03131] text-xs font-extrabold text-white shadow-[0_2px_8px_rgba(224,49,49,0.28)]">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    {pricing.discountPercentage > 0
                      ? `-${pricing.discountPercentage}%`
                      : `-₹${pricing.discountAmount}`}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono-tabular text-2xl sm:text-3xl font-extrabold text-[#5B4CE6]">
                    {formatPriceINR(pricing.finalOfferPrice)}
                  </span>
                  {pricing.discountAmount > 0 && (
                    <span className="font-mono-tabular text-sm sm:text-base text-[#64748B] line-through">
                      {formatPriceINR(pricing.originalPrice)}
                    </span>
                  )}
                </div>

                {pricing.discountAmount > 0 && (
                  <span className="text-xs sm:text-sm font-bold text-[#E03131] bg-[#FEE2E2] px-2.5 py-0.5 rounded-full">
                    Save {formatPriceINR(pricing.discountAmount)}
                  </span>
                )}
              </div>

              {(pricing.offerLabel || service.offerStartDate || service.offerEndDate) && (
                <div className="pt-2 border-t border-[#4975B9]/25 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                  {pricing.offerLabel && (
                    <span className="text-[#4975B9] font-semibold">
                      Offer: {pricing.offerLabel}
                    </span>
                  )}
                  {(service.offerStartDate || service.offerEndDate) && (
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <Calendar className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                      {service.offerStartDate ? `From ${service.offerStartDate}` : ''}
                      {service.offerStartDate && service.offerEndDate ? ' · ' : ''}
                      {service.offerEndDate ? `Ends ${service.offerEndDate}` : ''}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#4975B9]/35 p-4 text-xs sm:text-sm text-slate-700">
              <span className="font-bold text-[#4975B9]">Custom Quote:</span>{' '}
              Price is finalized based on your video length &amp; editing requirements. Click Order Now to submit your brief.
            </div>
          )}

          {/* Delivery Time & Included Features / Benefits */}
          <div className="rounded-2xl bg-white border border-[#ACC0ED] p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#ACC0ED]/60">
              <h3 className="text-sm font-extrabold text-[#000000]">
                Included Features &amp; Benefits
              </h3>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4975B9]">
                <Clock className="w-4 h-4 gd-svg-blink-glow" aria-hidden="true" />
                Delivery: {service.turnaround}
              </span>
            </div>

            {displayedFeatures.length > 0 ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {displayedFeatures.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs sm:text-sm text-slate-800 bg-[#ACC0ED]/15 rounded-xl px-3 py-2 border border-[#ACC0ED]/50"
                  >
                    <Check className="w-4 h-4 text-[#2EBB6C] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-600">
                High-resolution studio output with dedicated support.
              </p>
            )}
          </div>

          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="gd-glow-btn-blue min-h-[48px] sm:w-1/3 rounded-2xl font-semibold text-sm cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              disabled={isDisabled}
              data-testid="service-detail-order-btn"
              onClick={() => {
                if (!isDisabled) onOrderNow(service);
              }}
              className={`min-h-[48px] flex-1 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer shadow-md ${
                isDisabled
                  ? 'bg-slate-300 text-slate-600 cursor-not-allowed opacity-75'
                  : 'gd-glow-btn-royal'
              }`}
            >
              <ShoppingBag className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
              <span>
                {isDisabled
                  ? 'Currently Unavailable (Disabled)'
                  : hasPrice
                    ? `Order Now — ${formatPriceINR(pricing.finalOfferPrice)}`
                    : 'Order Now'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
