import React, { useEffect, useMemo, useState } from 'react';
import type { SiteSettings, SplashScreenLogoSize } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  DEFAULT_SPLASH_LOGO_URL,
  resolveSplashLogoUrl,
} from '../utils/splashLogoUtils';
import { BouncingDots } from './Loaders';

interface SplashScreenProps {
  settings: SiteSettings;
  exiting: boolean;
}

function resolveLogoDimensionPx(size: SplashScreenLogoSize | undefined): {
  mobilePx: number;
  desktopPx: number;
} {
  if (typeof size === 'number' && Number.isFinite(size) && size > 0) {
    return {
      mobilePx: Math.min(340, Math.round(size * 0.88)),
      desktopPx: Math.min(440, Math.round(size)),
    };
  }

  switch (size) {
    case 'sm':
      return { mobilePx: 165, desktopPx: 200 };
    case 'md':
      return { mobilePx: 215, desktopPx: 255 };
    case 'xl':
      return { mobilePx: 300, desktopPx: 370 };
    case 'lg':
    default:
      return { mobilePx: 255, desktopPx: 310 };
  }
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ settings, exiting }) => {
  const logoSrc = resolveSplashLogoUrl(settings);
  const resolvedPrimarySrc = resolveAssetUrl(logoSrc) || resolveAssetUrl(DEFAULT_SPLASH_LOGO_URL);
  const resolvedFallbackSrc = resolveAssetUrl(DEFAULT_SPLASH_LOGO_URL);
  const [useFallbackLogo, setUseFallbackLogo] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setUseFallbackLogo(false);
    setImgLoaded(false);
  }, [resolvedPrimarySrc]);

  const activeImgSrc = useFallbackLogo ? resolvedFallbackSrc : resolvedPrimarySrc;
  const splashConfig = settings.splashScreenSettings;

  const bgColor = splashConfig?.backgroundColor || '#0B0F19';
  const glowEnabled = splashConfig?.glowEffect !== false;
  const showBrandName = splashConfig?.showBrandName ?? true;

  const { mobilePx, desktopPx } = useMemo(
    () => resolveLogoDimensionPx(splashConfig?.logoSize),
    [splashConfig?.logoSize]
  );

  return (
    <div
      data-testid="app-splash-screen"
      role="status"
      aria-live="polite"
      aria-label={`Opening ${settings.brandName || 'Gurudev Studio'}`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between px-6 py-10 text-white select-none transition-all duration-350 ease-out ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        backgroundColor: bgColor,
        backgroundImage: `radial-gradient(circle at 50% 45%, rgba(59, 98, 224, 0.14) 0%, rgba(0, 0, 0, 0.48) 100%)`,
        paddingTop: 'max(2.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Top spacer */}
      <div className="h-6 w-full" aria-hidden="true" />

      {/* Center Hero Logo Area — zero borders, zero background box, transparent PNG ready */}
      <div className="flex flex-col items-center justify-center text-center gap-5 w-full max-w-sm px-2 gd-splash-logo-enter">
        <div
          className="relative flex items-center justify-center transition-all duration-300 bg-transparent"
          style={{
            width: `clamp(${mobilePx}px, 64vw, ${desktopPx}px)`,
            height: `clamp(${mobilePx}px, 64vw, ${desktopPx}px)`,
          }}
        >
          {/* Subtle Ambient Halo Glow Animation */}
          {glowEnabled && (
            <div
              className="absolute inset-0 -m-8 rounded-full pointer-events-none gd-splash-glow-pulse"
              style={{
                background:
                  'radial-gradient(circle, rgba(76, 99, 255, 0.34) 0%, rgba(59, 130, 246, 0.14) 45%, transparent 72%)',
              }}
              aria-hidden="true"
            />
          )}

          {/* High-Resolution Centered Logo preserving Original Aspect Ratio */}
          <img
            src={activeImgSrc}
            alt={settings.brandName || 'Gurudev Studio'}
            referrerPolicy="no-referrer"
            decoding="async"
            fetchPriority="high"
            onLoad={() => setImgLoaded(true)}
            onError={() => {
              if (!useFallbackLogo && resolvedFallbackSrc && activeImgSrc !== resolvedFallbackSrc) {
                setUseFallbackLogo(true);
              } else {
                setImgLoaded(true);
              }
            }}
            className={`relative z-10 max-w-full max-h-full w-auto h-auto object-contain bg-transparent border-0 shadow-none transition-opacity duration-300 ${
              imgLoaded ? 'opacity-100' : 'opacity-90'
            }`}
            style={{
              filter: glowEnabled
                ? 'drop-shadow(0 12px 30px rgba(0, 0, 0, 0.5))'
                : 'drop-shadow(0 6px 18px rgba(0, 0, 0, 0.35))',
            }}
          />
        </div>

        {/* Optional Brand Title & Subtitle */}
        {showBrandName && (
          <div className="space-y-1.5 pt-1 gd-splash-text-enter">
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-white drop-shadow-md">
              {settings.brandName || 'GURUDEV STUDIO'}
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-[#ACC0ED] tracking-wide">
              {splashConfig?.tagline ||
                settings.bannerSubtitle ||
                'Creative Graphic Design & Video Editing'}
            </p>
          </div>
        )}

        {/* Bouncing Loader Dots */}
        <div className="pt-2">
          <BouncingDots size="md" variant="white" />
        </div>
      </div>

      {/* Bottom Footer Info */}
      <div className="text-center space-y-1">
        <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#ACC0ED]/75">
          gurudevstudio.official
        </p>
      </div>
    </div>
  );
};
