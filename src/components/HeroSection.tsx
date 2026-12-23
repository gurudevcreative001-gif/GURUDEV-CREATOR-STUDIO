import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type {
  NotificationItem,
  PromotionalOffer,
  ServiceCategory,
  SiteSettings,
} from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import { getHomeDisplayCategories } from '../utils/categoryUtils';
import { findFirstLockedActiveSlideIndex } from '../utils/photoLockUtils';
import { CategoryLogo } from './CategoryLogo';
import { HomeBannerSection } from './HomeBannerSection';
import { HomeIconSlot } from './HomeIconSlot';
import { ImageReveal } from './motion/ImageReveal';
import { KnockoutText } from './motion/KnockoutText';
import { NotificationsBanner } from './NotificationsBanner';
import { SafeImage } from './SafeImage';
import { WhatsAppCommunitySection } from './WhatsAppCommunitySection';

interface HeroSectionProps {
  settings: SiteSettings;
  notifications?: NotificationItem[];
  promoOffers?: PromotionalOffer[];
  promoOffersLoading?: boolean;
  promoOffersError?: string | null;
  readIds?: Set<string>;
  onSelectCategory: (category: ServiceCategory) => void;
  onOpenNotifications?: () => void;
  onOpenOffers?: () => void;
  onOpenOfferDetails?: (offer: PromotionalOffer) => void;
  onRetryOffers?: () => void;
  onMarkAsRead?: (id: string) => void;
  onOpenHistory?: () => void;
  onCreateOrder?: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  settings,
  notifications = [],
  readIds = new Set(),
  onSelectCategory,
  onOpenNotifications,
  onMarkAsRead,
}) => {
  const { t } = useLanguage();
  const homeCategories = getHomeDisplayCategories(settings.categories);

  const activeSlides = (settings.sliderImages || []).filter(
    (s) => s.enabled !== false && Boolean(s.imageUrl?.trim())
  );

  const lockedSlideIndex = findFirstLockedActiveSlideIndex(activeSlides, settings.lockedPhotos);
  const [slideIndex, setSlideIndex] = useState(() => (lockedSlideIndex >= 0 ? lockedSlideIndex : 0));

  useEffect(() => {
    if (lockedSlideIndex >= 0) {
      setSlideIndex(lockedSlideIndex);
      return undefined;
    }
    if (activeSlides.length <= 1) {
      setSlideIndex(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % activeSlides.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [activeSlides.length, lockedSlideIndex]);

  const currentSlide =
    activeSlides.length > 0
      ? activeSlides[(lockedSlideIndex >= 0 ? lockedSlideIndex : slideIndex) % activeSlides.length]
      : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Primary Showcase: Text Knockout Studio Title + "Select Platform" Heading + Category Cards */}
      <section aria-labelledby="categories-heading" className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-5 sm:mb-6 text-center space-y-2 sm:space-y-2.5 pt-1">
          <KnockoutText
            as="h1"
            id="hero-knockout-heading"
            className="font-display font-extrabold tracking-[-0.025em] leading-[1.12] text-[clamp(2rem,5.4vw,3.65rem)] max-w-4xl mx-auto"
          >
            Gurudev Creator Studio
          </KnockoutText>
          <div className="pt-0.5 space-y-0.5">
            <h2
              id="categories-heading"
              className="font-display font-extrabold text-base sm:text-lg text-[#121B30] tracking-tight"
            >
              {t.categoriesHeading}
            </h2>
            <p className="text-xs sm:text-sm font-medium text-[#121B30]/75">
              {t.categoriesSubheading}
            </p>
          </div>
        </div>

        <div
          data-testid="home-categories-grid"
          className={`grid gap-3 sm:gap-3.5 ${
            homeCategories.length <= 1 ? 'grid-cols-1 max-w-xl mx-auto' : 'grid-cols-1 md:grid-cols-2'
          }`}
        >
          {homeCategories.map((cat, idx) => {
            const isCenteredLastOdd =
              homeCategories.length === 5 && idx === homeCategories.length - 1;
            const useCustomOnly =
              cat.iconKey === 'custom' ||
              cat.iconKey === 'marketing' ||
              cat.iconKey === 'branding' ||
              cat.iconKey === 'website';
            return (
            <button
              key={cat.id}
              type="button"
              data-category-card={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className={`bg-white w-full min-h-[82px] sm:min-h-[88px] rounded-2xl px-4 py-3.5 border-2 border-[#3B82F6]/30 hover:border-[#2563EB] shadow-[0_8px_22px_rgba(37,99,235,0.10)] hover:shadow-[0_12px_28px_rgba(37,99,235,0.20)] hover:-translate-y-0.5 text-left flex items-center justify-between gap-3.5 group cursor-pointer active:scale-[0.985] transition-all focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                isCenteredLastOdd ? 'md:col-span-2 md:max-w-[calc(50%-0.4375rem)] md:mx-auto' : ''
              }`}
            >
              {/* Left: Service Logo */}
              <div className="shrink-0">
                <CategoryLogo
                  category={cat}
                  logoUrl={
                    useCustomOnly
                      ? cat.logoUrl
                      : cat.logoUrl || settings.sectionPhotos?.categoryFallbackUrl
                  }
                  size="medium"
                />
              </div>

              {/* Middle: Service Name */}
              <div className="flex-1 min-w-0">
                <h2 className="font-display font-extrabold text-[15px] sm:text-base text-[#121B30] group-hover:text-[#2563EB] transition-colors leading-snug">
                  {cat.name}
                </h2>
                {cat.description && (
                  <p className="text-[11.5px] font-medium text-slate-500 truncate mt-0.5">
                    {cat.description}
                  </p>
                )}
              </div>

              {/* Right: Arrow Icon */}
              <span className="w-9 h-9 rounded-full bg-[#EFF6FF] group-hover:bg-[#2563EB] border border-[#3B82F6]/35 group-hover:border-[#2563EB] text-[#2563EB] group-hover:text-white inline-flex items-center justify-center transition-colors shrink-0 shadow-xs">
                <HomeIconSlot
                  slotId="home-category-arrow"
                  basePx={16}
                  defaultClassName="w-4 h-4"
                  renderDefault={({ className, style }) => (
                    <ArrowRight className={className} style={style} aria-hidden="true" />
                  )}
                />
              </span>
            </button>
            );
          })}
        </div>
      </section>

      {/* Official WhatsApp Green Community Banner */}
      <WhatsAppCommunitySection settings={settings} />

      {/* Live Admin Notifications Banner (if active) */}
      {notifications.length > 0 && onOpenNotifications && (
        <NotificationsBanner
          notifications={notifications}
          readIds={readIds}
          onOpenNotifications={onOpenNotifications}
          onMarkAsRead={onMarkAsRead}
        />
      )}

      {/* Configurable Home Banner Section */}
      <HomeBannerSection settings={settings} />

      {/* Live Website Slider Showcase */}
      {currentSlide && (
        <section aria-label="Studio Featured Slider" className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="gd-card rounded-3xl overflow-hidden relative group">
            <div className="relative aspect-[16/7] sm:aspect-[21/8] w-full bg-slate-900 overflow-hidden">
              <ImageReveal
                key={currentSlide.id}
                variant="curtain"
                durationMs={680}
                className="w-full h-full"
              >
                <SafeImage
                  src={currentSlide.imageUrl}
                  alt={currentSlide.title || 'Studio Highlight'}
                  fallbackLabel={currentSlide.title || 'Featured Design'}
                  className="w-full h-full object-cover"
                />
              </ImageReveal>
              <div className="absolute inset-0 bg-gradient-to-t from-[#121B30]/90 via-black/30 to-transparent pointer-events-none" />

              {(currentSlide.title || currentSlide.subtitle) && (
                <div className="absolute bottom-4 left-4 right-14 sm:bottom-6 sm:left-8 sm:right-24 text-white space-y-1">
                  {currentSlide.title && (
                    <h2 className="font-display font-extrabold text-lg sm:text-2xl leading-tight drop-shadow">
                      {currentSlide.title}
                    </h2>
                  )}
                  {currentSlide.subtitle && (
                    <p className="text-xs sm:text-sm text-[#ACC0ED] line-clamp-2 max-w-2xl">
                      {currentSlide.subtitle}
                    </p>
                  )}
                </div>
              )}

              {activeSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous slide"
                    onClick={() =>
                      setSlideIndex((prev) => (prev - 1 + activeSlides.length) % activeSlides.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#121B30]/85 hover:bg-[#4975B9] border border-white/20 text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next slide"
                    onClick={() => setSlideIndex((prev) => (prev + 1) % activeSlides.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#121B30]/85 hover:bg-[#4975B9] border border-white/20 text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                  <div className="absolute bottom-3 right-4 flex items-center gap-1.5">
                    {activeSlides.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        aria-label={`Show slide ${idx + 1}`}
                        onClick={() => setSlideIndex(idx)}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          idx === slideIndex % activeSlides.length
                            ? 'w-6 bg-[#4975B9]'
                            : 'w-2 bg-white/60 hover:bg-white'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Live Website Showcase Gallery (Populated dynamically when Admin adds Website Gallery Photos) */}
      {(() => {
        const activeGallery = (settings.galleryImages || [])
          .filter((item) => item.enabled !== false && Boolean(resolveAssetUrl(item.imageUrl)))
          .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
        if (activeGallery.length === 0) return null;
        return (
          <section
            aria-labelledby="studio-gallery-heading"
            data-testid="home-website-gallery-section"
            className="max-w-6xl mx-auto px-4 sm:px-6"
          >
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <KnockoutText
                as="h2"
                id="studio-gallery-heading"
                className="font-display font-extrabold text-xl sm:text-2xl tracking-tight"
              >
                Studio Showcase Gallery
              </KnockoutText>
              <span className="text-xs font-semibold text-[#121B30]/75 shrink-0">
                {activeGallery.length} Photos
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {activeGallery.map((item, idx) => (
                <div
                  key={item.id}
                  data-testid={`home-gallery-card-${item.id}`}
                  className="group gd-card rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-square w-full bg-slate-900 overflow-hidden">
                    <ImageReveal variant="iris" index={idx} className="w-full h-full">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.title || 'Studio Showcase'}
                        fallbackLabel={item.title || 'Gurudev Design'}
                        className="w-full h-full object-cover"
                      />
                    </ImageReveal>
                  </div>
                  {item.title && (
                    <div className="p-3 bg-white border-t border-[#ACC0ED]/40">
                      <p className="text-xs font-bold text-[#000000] truncate">{item.title}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })()}
    </div>
  );
};
