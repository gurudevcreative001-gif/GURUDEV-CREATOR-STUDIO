import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type {
  NotificationItem,
  PromotionalOffer,
  ServiceCategory,
  SiteSettings,
} from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  getHomeDisplayCategories,
} from '../utils/categoryUtils';
import { formatPromoDiscountBadge } from '../utils/promoOfferUtils';
import { CategoryLogo } from './CategoryLogo';
import { HomeBannerSection } from './HomeBannerSection';
import { NotificationsBanner } from './NotificationsBanner';
import { SafeImage } from './SafeImage';
import { WhatsAppCommunitySection } from './WhatsAppCommunitySection';

interface HeroSectionProps {
  settings: SiteSettings;
  notifications?: NotificationItem[];
  promoOffers?: PromotionalOffer[];
  readIds?: Set<string>;
  onSelectCategory: (category: ServiceCategory) => void;
  onOpenNotifications?: () => void;
  onOpenOffers?: () => void;
  onMarkAsRead?: (id: string) => void;
  onOpenHistory?: () => void;
  onCreateOrder?: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  settings,
  notifications = [],
  promoOffers = [],
  readIds = new Set(),
  onSelectCategory,
  onOpenNotifications,
  onOpenOffers,
  onMarkAsRead,
}) => {
  const { t } = useLanguage();
  const homeCategories = getHomeDisplayCategories(settings.categories);

  const activeSlides = (settings.sliderImages || []).filter(
    (s) => s.enabled !== false && Boolean(s.imageUrl?.trim())
  );

  const [slideIndex, setSlideIndex] = useState(0);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  useEffect(() => {
    if (activeSlides.length <= 1) {
      setSlideIndex(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % activeSlides.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [activeSlides.length]);

  const currentSlide =
    activeSlides.length > 0 ? activeSlides[slideIndex % activeSlides.length] : null;

  const handleCopyHomePromoCode = async (offer: PromotionalOffer) => {
    if (!offer.promoCode) return;
    try {
      await navigator.clipboard.writeText(offer.promoCode);
      setCopiedCodeId(offer.id);
      window.setTimeout(
        () => setCopiedCodeId((prev) => (prev === offer.id ? null : prev)),
        1800
      );
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Primary Showcase: "Select Platform" Heading + White Rounded Service Cards (Left Logo | Middle Name | Right Arrow | Blue Border & Soft Shadow) */}
      <section aria-labelledby="categories-heading" className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="mb-4 sm:mb-5 text-center space-y-1">
          <h1
            id="categories-heading"
            className="font-display font-extrabold text-xl sm:text-2xl text-[#121B30] tracking-tight"
          >
            {t.categoriesHeading}
          </h1>
          <p className="text-xs sm:text-sm font-medium text-[#121B30]/75">
            {t.categoriesSubheading}
          </p>
        </div>

        <div
          data-testid="home-categories-grid"
          className={`grid gap-3 sm:gap-3.5 ${
            homeCategories.length <= 1 ? 'grid-cols-1 max-w-xl mx-auto' : 'grid-cols-1 md:grid-cols-2'
          }`}
        >
          {homeCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              data-category-card={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className="bg-white w-full min-h-[78px] sm:min-h-[84px] rounded-2xl px-4 py-3.5 border-2 border-[#3B82F6]/35 hover:border-[#2563EB] shadow-[0_6px_18px_rgba(37,99,235,0.10)] hover:shadow-[0_10px_26px_rgba(37,99,235,0.20)] hover:-translate-y-0.5 text-left flex items-center justify-between gap-3.5 group cursor-pointer active:scale-[0.985] transition-all focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              {/* Left: Service Logo */}
              <div className="shrink-0">
                <CategoryLogo
                  category={cat}
                  logoUrl={
                    cat.iconKey === 'custom'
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
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Live Active Promo & Offers Showcase (Synced dynamically from Admin OFFER MANAGEMENT) */}
      {promoOffers.length > 0 && (
        <section
          aria-labelledby="home-offers-heading"
          data-testid="home-active-offers-section"
          className="max-w-6xl mx-auto px-4 sm:px-6 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <h2
              id="home-offers-heading"
              className="font-display font-extrabold text-base sm:text-lg text-[#121B30] flex items-center gap-2"
            >
              <Sparkles className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
              <span>Live Promo &amp; Offers</span>
            </h2>
            {onOpenOffers && (
              <button
                type="button"
                onClick={onOpenOffers}
                className="text-xs font-extrabold text-[#121B30] bg-white/85 hover:bg-white px-3 py-1 rounded-full border border-white shadow-xs cursor-pointer transition-colors"
              >
                View All ({promoOffers.length})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {promoOffers.slice(0, 6).map((offer) => {
              const badge = formatPromoDiscountBadge(offer);
              const isCopied = copiedCodeId === offer.id;
              return (
                <div
                  key={offer.id}
                  data-testid={`home-offer-card-${offer.id}`}
                  className="bg-white rounded-3xl overflow-hidden border border-white/85 shadow-[0_8px_24px_rgba(18,27,48,0.09)] flex flex-col justify-between"
                >
                  <div>
                    {offer.bannerUrl && (
                      <div className="relative aspect-[16/7] w-full bg-slate-900 overflow-hidden">
                        <SafeImage
                          src={offer.bannerUrl}
                          alt={offer.title}
                          className="w-full h-full object-cover"
                          fallbackLabel={offer.title}
                        />
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white text-[11px] font-extrabold shadow">
                          {badge}
                        </span>
                      </div>
                    )}

                    <div className="p-4 space-y-2">
                      {!offer.bannerUrl && (
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white text-[11px] font-extrabold">
                          {badge}
                        </span>
                      )}
                      <h3 className="font-display font-extrabold text-sm sm:text-base text-[#121B30] leading-snug">
                        {offer.title}
                      </h3>
                      {offer.description && (
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {offer.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-1 flex flex-wrap items-center justify-between gap-2">
                    {offer.promoCode ? (
                      <button
                        type="button"
                        onClick={() => void handleCopyHomePromoCode(offer)}
                        className="px-2.5 py-1 rounded-xl bg-[#ACC0ED]/30 border border-dashed border-[#4975B9] text-[11px] font-mono-tabular font-extrabold text-[#121B30] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#ACC0ED]/50"
                      >
                        <span>{offer.promoCode}</span>
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        )}
                      </button>
                    ) : offer.expiryDate ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                        <Calendar className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                        <span>Till {offer.expiryDate}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#2563EB]">
                        Limited Offer
                      </span>
                    )}

                    {onOpenOffers && (
                      <button
                        type="button"
                        onClick={onOpenOffers}
                        className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white text-[11px] font-extrabold cursor-pointer shadow-xs hover:brightness-110"
                      >
                        Claim Offer
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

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
              <SafeImage
                src={currentSlide.imageUrl}
                alt={currentSlide.title || 'Studio Highlight'}
                fallbackLabel={currentSlide.title || 'Featured Design'}
                className="w-full h-full object-cover transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#121B30]/90 via-black/30 to-transparent" />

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
              <h2
                id="studio-gallery-heading"
                className="font-display font-extrabold text-lg sm:text-xl text-[#121B30]"
              >
                Studio Showcase Gallery
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#4975B9] text-white text-[11px] font-extrabold shadow-xs shrink-0">
                {activeGallery.length} Photos
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {activeGallery.map((item) => (
                <div
                  key={item.id}
                  data-testid={`home-gallery-card-${item.id}`}
                  className="gd-card rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-square w-full bg-slate-900 overflow-hidden">
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.title || 'Studio Showcase'}
                      fallbackLabel={item.title || 'Gurudev Design'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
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
