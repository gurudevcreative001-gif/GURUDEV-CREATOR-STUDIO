import React from 'react';
import type { SiteSettings } from '../types/design';
import { BouncingDots } from './Loaders';
import { SafeImage } from './SafeImage';

const DEFAULT_STUDIO_LOGO = '/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png';

interface SplashScreenProps {
  settings: SiteSettings;
  exiting: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ settings, exiting }) => {
  const logoSrc =
    !settings.logoUrl?.trim() || settings.logoUrl === '/icons/icon-192.png'
      ? DEFAULT_STUDIO_LOGO
      : settings.logoUrl;

  return (
    <div
      data-testid="app-splash-screen"
      role="status"
      aria-live="polite"
      aria-label="Loading Gurudev Studio"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between px-6 py-12 bg-gradient-to-b from-[#121B30] via-[#1B2B4B] to-[#233B6D] text-white transition-opacity duration-300 select-none ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        paddingTop: 'max(3rem, env(safe-area-inset-top))',
        paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="h-4" aria-hidden="true" />

      <div className="flex flex-col items-center text-center gap-5 max-w-xs">
        <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] bg-white border-2 border-[#ACC0ED]/80 p-2 shadow-[0_16px_44px_rgba(73,117,185,0.45)] flex items-center justify-center overflow-hidden gd-icon-blink-glow">
          <SafeImage
            src={logoSrc}
            fallbackSrc={DEFAULT_STUDIO_LOGO}
            alt={settings.brandName || 'Gurudev Studio'}
            fallbackLabel="GD"
            eager
            className="w-full h-full object-contain rounded-2xl"
          />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-white">
            {settings.brandName || 'GURUDEV STUDIO'}
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-[#ACC0ED]">
            {settings.bannerSubtitle || 'Creative Graphic Design & Video Editing'}
          </p>
        </div>

        <div className="pt-2">
          <BouncingDots size="md" variant="white" />
        </div>
      </div>

      <div className="text-center space-y-1">
        <p className="text-[11px] font-bold tracking-wider uppercase text-[#ACC0ED]/80">
          gurudevstudio.official
        </p>
      </div>
    </div>
  );
};
