import React from 'react';
import type { SiteSettings } from '../types/design';
import { ImageReveal } from './motion/ImageReveal';
import { SafeImage } from './SafeImage';

interface HomeBannerSectionProps {
  settings: SiteSettings;
  onLinkClick?: (url: string) => void;
}

export const HomeBannerSection: React.FC<HomeBannerSectionProps> = ({ settings, onLinkClick }) => {
  if (settings.homeBannerEnabled === false || !settings.bannerImageUrl?.trim()) {
    return null;
  }

  const imageUrl = settings.bannerImageUrl.trim();
  const fitStyle = settings.homeBannerFit === 'contain' ? 'object-contain bg-slate-950 p-2' : 'object-cover';
  const positionStyle =
    settings.homeBannerPosition === 'top'
      ? 'object-top'
      : settings.homeBannerPosition === 'bottom'
        ? 'object-bottom'
        : 'object-center';
  const heading = settings.homeBannerHeading || settings.bannerTitle || 'Gurudev Studio Creative Banner';
  const subheading = settings.homeBannerSubheading || settings.bannerSubtitle || '';
  const linkUrl = settings.homeBannerLinkUrl?.trim();

  const content = (
    <div className="gd-card rounded-3xl overflow-hidden relative group shadow-xl">
      <div className="relative aspect-[16/9] sm:aspect-[21/8] w-full bg-slate-900 overflow-hidden">
        <ImageReveal variant="curtain" durationMs={900} className="w-full h-full">
          <SafeImage
            src={imageUrl}
            alt={heading}
            fallbackLabel="Studio Banner"
            className={`w-full h-full ${fitStyle} ${positionStyle}`}
          />
        </ImageReveal>
        <div className="absolute inset-0 bg-gradient-to-t from-[#121B30]/90 via-black/30 to-transparent pointer-events-none" />

        {(heading || subheading) && (
          <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-8 sm:right-8 text-white space-y-1.5">
            {heading && (
              <h2 className="font-display font-extrabold text-lg sm:text-2xl leading-tight drop-shadow-md">
                {heading}
              </h2>
            )}
            {subheading && (
              <p className="text-xs sm:text-sm text-[#ACC0ED] line-clamp-2 max-w-2xl drop-shadow">
                {subheading}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (linkUrl) {
    return (
      <section aria-label="Studio Home Banner" className="max-w-6xl mx-auto px-4 sm:px-6">
        <a
          href={linkUrl}
          onClick={(e) => {
            if (onLinkClick && linkUrl.startsWith('#')) {
              e.preventDefault();
              onLinkClick(linkUrl);
            }
          }}
          className="block rounded-3xl overflow-hidden focus:outline-2 focus:outline-[#4975B9]"
        >
          {content}
        </a>
      </section>
    );
  }

  return (
    <section aria-label="Studio Home Banner" className="max-w-6xl mx-auto px-4 sm:px-6">
      {content}
    </section>
  );
};
