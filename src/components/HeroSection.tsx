import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  History,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type {
  NotificationItem,
  ServiceCategory,
  SiteSettings,
} from '../types/design';
import { getHomeDisplayCategories } from '../utils/categoryUtils';
import { resolveAssetUrl } from '../utils/assetUrl';
import { CategoryLogo } from './CategoryLogo';
import { NotificationsBanner } from './NotificationsBanner';
import { SafeImage } from './SafeImage';
import { WhatsAppCommunitySection } from './WhatsAppCommunitySection';
import { WhatsAppOrderNoticeSection } from './WhatsAppOrderNoticeSection';

interface HeroSectionProps {
  settings: SiteSettings;
  notifications?: NotificationItem[];
  readIds?: Set<string>;
  onSelectCategory: (category: ServiceCategory) => void;
  onOpenNotifications?: () => void;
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
  onOpenHistory,
  onCreateOrder,
}) => {
  const { t } = useLanguage();
  const homeCategories = getHomeDisplayCategories(settings.categories);
  const activeSlides = (settings.sliderImages || []).filter(
    (s) => s.enabled !== false && Boolean(s.imageUrl?.trim())
  );

  const [slideIndex, setSlideIndex] = useState(0);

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
  const validBannerPhotoUrl = resolveAssetUrl(settings.bannerImageUrl);
  const hasCustomBannerPhoto = Boolean(
    validBannerPhotoUrl &&
      !validBannerPhotoUrl.includes('/src/assets/images/hero_design_studio')
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Dark Navy Studio Hero Card */}
      <section className="pt-0.5 sm:pt-1">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="rounded-3xl overflow-hidden bg-gradient-to-br from-[#121B30] via-[#1B2B4B] to-[#4975B9] text-white shadow-[0_8px_24px_rgba(18,27,48,0.2)] border border-[#4975B9]/50">
            {hasCustomBannerPhoto && (
              <div className="relative h-40 sm:h-52 lg:h-64 w-full overflow-hidden border-b border-white/10">
                <SafeImage
                  src={validBannerPhotoUrl}
                  alt={settings.bannerTitle || 'Gurudev Studio Banner'}
                  fallbackLabel={settings.brandName || 'Gurudev Studio'}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#121B30]/85 via-transparent to-transparent" />
              </div>
            )}

            <div className="px-4 py-4 sm:px-7 sm:py-6 text-center space-y-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-[#ACC0ED]/50 text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase text-white backdrop-blur-xs">
                <Sparkles className="w-3.5 h-3.5 text-[#41D181] gd-svg-blink-glow" aria-hidden="true" />
                <span>{t.heroBadge}</span>
              </span>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl leading-tight tracking-tight text-white drop-shadow-xs">
                {settings.bannerTitle || 'GURUDEV STUDIO'}
              </h1>
              <p className="text-[11px] sm:text-sm text-[#ACC0ED] max-w-xl mx-auto">
                {t.categoriesSubheading}
              </p>

              {/* Quick Action Strip */}
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {onCreateOrder && (
                  <button
                    type="button"
                    data-testid="hero-create-order-btn"
                    onClick={onCreateOrder}
                    className="min-h-[40px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer bg-[#4975B9] hover:bg-[#3A63A4] text-white border border-white/30 shadow-[0_4px_14px_rgba(18,27,48,0.28)] transition-all active:scale-[0.98]"
                  >
                    <Plus className="w-4 h-4 text-white" aria-hidden="true" />
                    <span>{t.navCreateOrder}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('categories-heading');
                    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer bg-white/15 hover:bg-white/25 text-white border border-white/30 transition-all active:scale-[0.98]"
                >
                  <span>{t.heroActionExplore}</span>
                  <ArrowRight className="w-4 h-4 text-white" aria-hidden="true" />
                </button>
                {onOpenHistory && (
                  <button
                    type="button"
                    data-testid="hero-my-orders-btn"
                    onClick={onOpenHistory}
                    className="min-h-[40px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer bg-white text-[#000000] hover:bg-[#ACC0ED] border border-white/70 shadow-[0_3px_10px_rgba(0,0,0,0.08)] transition-all active:scale-[0.98]"
                  >
                    <History className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                    <span>{t.navHistory}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Website Slider Showcase (Populated dynamically when Admin adds slides) */}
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

      {/* Home Screen Live Admin Notifications & Offers Banner */}
      {notifications.length > 0 && onOpenNotifications && (
        <NotificationsBanner
          notifications={notifications}
          readIds={readIds}
          onOpenNotifications={onOpenNotifications}
          onMarkAsRead={onMarkAsRead}
        />
      )}

      {/* Home Screen = "Select Your Services" (Medium Vertical Full-Width List on Mobile, Responsive Grid on Tablet/Desktop) */}
      <section aria-labelledby="categories-heading" className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <h2
            id="categories-heading"
            className="font-display font-extrabold text-lg sm:text-xl text-[#000000]"
          >
            {t.categoriesHeading}
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-[#4975B9] text-white text-[11px] font-extrabold shadow-xs shrink-0">
            {homeCategories.length} Categories
          </span>
        </div>

        <div
          data-testid="home-categories-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4"
        >
          {homeCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              data-category-card={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className="gd-card w-full min-h-[96px] sm:min-h-[100px] rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 text-left flex items-center justify-between gap-3.5 group cursor-pointer active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-[#4975B9]"
            >
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <CategoryLogo
                  category={cat}
                  logoUrl={
                    cat.iconKey === 'custom'
                      ? cat.logoUrl
                      : cat.logoUrl || settings.sectionPhotos?.categoryFallbackUrl
                  }
                  size="medium"
                />
                <h3 className="font-display font-extrabold text-[15px] sm:text-base text-[#000000] group-hover:text-[#4975B9] transition-colors leading-snug">
                  {cat.name}
                </h3>
              </div>
              <span className="w-8 h-8 rounded-full bg-[#ACC0ED]/45 group-hover:bg-[#4975B9] border border-[#4975B9]/35 group-hover:border-[#4975B9] text-[#4975B9] group-hover:text-white inline-flex items-center justify-center transition-colors shrink-0 gd-icon-blink-glow">
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Home Screen = Green WhatsApp Community Banner + Expandable Support Numbers */}
      <WhatsAppCommunitySection settings={settings} />

      {/* Home Screen = WhatsApp Photo & Video Submission Instructions */}
      <WhatsAppOrderNoticeSection settings={settings} />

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
                className="font-display font-extrabold text-lg sm:text-xl text-[#000000]"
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
