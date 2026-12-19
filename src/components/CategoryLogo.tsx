import React, { useEffect, useId, useState } from 'react';
import { useServiceLogos } from '../context/ServiceLogosContext';
import type { CategoryIconKey, ServiceCategoryConfig, ServiceLogoRecord } from '../types/design';
import { getPermanentCategoryLogoUrl, inferCategoryIconKey } from '../utils/categoryUtils';
import { resolveAssetUrl } from '../utils/assetUrl';
import { AdjustedServiceLogo } from './AdjustedServiceLogo';

export interface CategoryLogoProps {
  category?: Partial<Pick<ServiceCategoryConfig, 'id' | 'name' | 'iconKey' | 'logoUrl'>> | null;
  iconKey?: CategoryIconKey;
  logoUrl?: string;
  logoOverride?: ServiceLogoRecord | null;
  size?: 'xs' | 'sm' | 'medium' | 'md' | 'lg';
  className?: string;
  disableAnimation?: boolean;
}

const SIZE_CONFIG: Record<
  NonNullable<CategoryLogoProps['size']>,
  {
    container: string;
    padding: string;
    innerSize: string;
  }
> = {
  xs: {
    container: 'w-[30px] h-[30px] rounded-lg',
    padding: 'p-0.5',
    innerSize: 'w-5 h-5',
  },
  sm: {
    container: 'w-10 h-10 rounded-xl',
    padding: 'p-1',
    innerSize: 'w-6 h-6',
  },
  medium: {
    container: 'w-11 h-11 sm:w-12 sm:h-12 rounded-xl',
    padding: 'p-1.5',
    innerSize: 'w-7 h-7 sm:w-8 sm:h-8',
  },
  md: {
    container: 'w-14 h-14 rounded-2xl',
    padding: 'p-1.5',
    innerSize: 'w-9 h-9',
  },
  lg: {
    container: 'w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] rounded-2xl',
    padding: 'p-2',
    innerSize: 'w-11 h-11 sm:w-12 sm:h-12',
  },
};

export const CategoryLogo: React.FC<CategoryLogoProps> = ({
  category,
  iconKey: explicitIconKey,
  logoUrl: explicitLogoUrl,
  logoOverride,
  size = 'md',
  className = '',
  disableAnimation = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const { serviceLogosById } = useServiceLogos();
  const [imgFailed, setImgFailed] = useState(false);
  const [permanentImgFailed, setPermanentImgFailed] = useState(false);
  const [dynamicLogoFailed, setDynamicLogoFailed] = useState(false);

  const activeDynamicLogo =
    logoOverride !== undefined
      ? logoOverride
      : category?.id
        ? serviceLogosById[category.id] || null
        : null;

  const resolvedPrimaryLogoUrl = resolveAssetUrl(explicitLogoUrl ?? category?.logoUrl);
  const resolvedKey: CategoryIconKey =
    explicitIconKey ||
    (category ? inferCategoryIconKey(category) : 'design');
  const resolvedPermanentLogoUrl = resolveAssetUrl(
    getPermanentCategoryLogoUrl({
      id: category?.id,
      name: category?.name,
      iconKey: explicitIconKey || category?.iconKey || resolvedKey,
    })
  );

  // Reset failed state if the logoUrl prop changes (e.g. after upload in Admin Panel)
  useEffect(() => {
    setImgFailed(false);
    setPermanentImgFailed(false);
  }, [resolvedPrimaryLogoUrl, resolvedPermanentLogoUrl]);

  useEffect(() => {
    setDynamicLogoFailed(false);
  }, [activeDynamicLogo?.logoUrl]);

  const config = SIZE_CONFIG[size];
  const hasAdjustedLogo = Boolean(activeDynamicLogo?.logoUrl) && !dynamicLogoFailed;
  const hasPrimaryLogo = Boolean(resolvedPrimaryLogoUrl) && !imgFailed;
  const activeLogoUrl = hasPrimaryLogo
    ? resolvedPrimaryLogoUrl
    : !permanentImgFailed && resolvedPermanentLogoUrl
      ? resolvedPermanentLogoUrl
      : '';
  const hasCustomLogo = Boolean(activeLogoUrl);

  const animationClass = disableAnimation ? '' : 'gd-icon-blink-glow';

  const renderPresetSvg = (key: CategoryIconKey) => {
    switch (key) {
      case 'instagram': {
        const gradId = `igGrad_${uid}`;
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="24" x2="24" y2="0">
                <stop offset="0%" stopColor="#fdf497" />
                <stop offset="15%" stopColor="#fd5949" />
                <stop offset="50%" stopColor="#d6249f" />
                <stop offset="100%" stopColor="#285AEB" />
              </linearGradient>
            </defs>
            <rect
              x="2.5"
              y="2.5"
              width="19"
              height="19"
              rx="5.5"
              fill={`url(#${gradId})`}
            />
            <rect
              x="5.5"
              y="5.5"
              width="13"
              height="13"
              rx="3.5"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.8"
            />
            <circle cx="12" cy="12" r="3.2" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="15.8" cy="8.2" r="1.1" fill="#FFFFFF" />
          </svg>
        );
      }

      case 'facebook': {
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" fill="#1877F2" />
            <path
              d="M13.8 21.8v-8.2h2.8l.4-3.2h-3.2V8.3c0-.9.2-1.6 1.6-1.6h1.7V3.8c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.6v3.2h2.8v8.2h3.4Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      }

      case 'youtube': {
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <path
              d="M21.6 7.2c-.2-.8-.8-1.4-1.6-1.6C18.5 5.2 12 5.2 12 5.2s-6.5 0-8 .4c-.8.2-1.4.8-1.6 1.6C2 8.7 2 12 2 12s0 3.3.4 4.8c.2.8.8 1.4 1.6 1.6 1.5.4 8 .4 8 .4s6.5 0 8-.4c.8-.2 1.4-.8 1.6-1.6.4-1.5.4-4.8.4-4.8s0-3.3-.4-4.8Z"
              fill="#FF0000"
            />
            <polygon points="10,15 15.5,12 10,9" fill="#FFFFFF" />
          </svg>
        );
      }

      case 'whatsapp': {
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" fill="#25D366" />
            <path
              d="M16.5 14.3c-.2-.1-1.3-.6-1.5-.7-.2-.1-.3-.1-.5.1-.1.2-.5.7-.6.8-.1.2-.3.2-.5.1-.2-.1-.9-.3-1.8-1.1-.7-.6-1.1-1.3-1.2-1.5-.1-.2 0-.3.1-.4.1-.1.2-.3.3-.4.1-.1.1-.2.2-.4.1-.1 0-.3 0-.4-.1-.1-.5-1.2-.7-1.6-.2-.4-.4-.4-.5-.4h-.4c-.1 0-.4.1-.6.3-.2.2-.8.7-.8 1.8s.8 2.1.9 2.3c.1.1 1.5 2.4 3.7 3.3.5.2.9.4 1.3.5.5.2 1 .1 1.4.1.4-.1 1.3-.5 1.5-1 .2-.5.2-1 .1-1.1-.1-.1-.3-.1-.5-.2Z"
              fill="#FFFFFF"
            />
          </svg>
        );
      }

      case 'video': {
        const vidGrad = `vidGrad_${uid}`;
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={vidGrad} x1="0" y1="0" x2="24" y2="24">
                <stop offset="0%" stopColor="#4F46E5" />
                <stop offset="100%" stopColor="#7C3AED" />
              </linearGradient>
            </defs>
            <rect x="2" y="4" width="20" height="16" rx="4" fill={`url(#${vidGrad})`} />
            <path
              d="M10 8.5L16 12L10 15.5V8.5Z"
              fill="#FFFFFF"
            />
            <rect x="4" y="6" width="3" height="2" rx="0.5" fill="#FFD369" opacity="0.9" />
            <rect x="9" y="6" width="3" height="2" rx="0.5" fill="#FFFFFF" opacity="0.9" />
            <rect x="14" y="6" width="3" height="2" rx="0.5" fill="#FFD369" opacity="0.9" />
          </svg>
        );
      }

      case 'photo': {
        const photoGrad = `photoGrad_${uid}`;
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={photoGrad} x1="0" y1="0" x2="24" y2="24">
                <stop offset="0%" stopColor="#0D9488" />
                <stop offset="100%" stopColor="#0284C7" />
              </linearGradient>
            </defs>
            <rect x="2.5" y="4.5" width="19" height="15" rx="3.5" fill={`url(#${photoGrad})`} />
            <circle cx="12" cy="12" r="4.2" fill="#FFFFFF" opacity="0.2" />
            <circle cx="12" cy="12" r="3.2" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="12" cy="12" r="1.4" fill="#FFD369" />
            <circle cx="17.5" cy="7.5" r="1" fill="#FFFFFF" />
            <path d="M8.5 4.5L10 2.5H14L15.5 4.5" fill={`url(#${photoGrad})`} />
          </svg>
        );
      }

      case 'graphic': {
        const graphicGrad = `graphicGrad_${uid}`;
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={graphicGrad} x1="0" y1="0" x2="24" y2="24">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#9333EA" />
              </linearGradient>
            </defs>
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill={`url(#${graphicGrad})`} />
            <path
              d="M6 18L12 6L18 18H6Z"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="13" r="2" fill="#FFD369" />
            <circle cx="12" cy="6" r="1.5" fill="#FFFFFF" />
          </svg>
        );
      }

      case 'custom': {
        const customGrad = `customGrad_${uid}`;
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={customGrad} x1="0" y1="0" x2="24" y2="24">
                <stop offset="0%" stopColor="#121B30" />
                <stop offset="100%" stopColor="#4975B9" />
              </linearGradient>
            </defs>
            <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill={`url(#${customGrad})`} />
            <rect
              x="5.5"
              y="6.5"
              width="13"
              height="11"
              rx="2.5"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
            <circle cx="9.2" cy="10" r="1.4" fill="#41D181" />
            <path
              d="M6.5 16l3.4-3.3 2.5 2.4 2.2-2.2 2.9 3.1"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        );
      }

      case 'design':
      default: {
        const designGrad = `designGrad_${uid}`;
        return (
          <svg
            viewBox="0 0 24 24"
            className="w-full h-full drop-shadow-xs"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={designGrad} x1="0" y1="0" x2="24" y2="24">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
            </defs>
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill={`url(#${designGrad})`} />
            <path
              d="M12 4.5L18 10.5L13.5 18.5H10.5L6 10.5L12 4.5Z"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="11.5" r="1.8" fill="#FFD369" />
            <path d="M12 4.5V9.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        );
      }
    }
  };

  return (
    <span
      data-testid="category-logo-container"
      data-category-icon={resolvedKey}
      className={`gd-logo-container ${config.container} ${config.padding} ${animationClass} inline-flex items-center justify-center shrink-0 overflow-hidden select-none ${className}`}
      title={category?.name || 'Category logo'}
    >
      <div
        className="w-full h-full relative flex items-center justify-center pointer-events-none overflow-hidden rounded-xl"
      >
        {hasAdjustedLogo && activeDynamicLogo ? (
          <AdjustedServiceLogo
            logoUrl={activeDynamicLogo.logoUrl}
            adjustment={activeDynamicLogo}
            alt={category?.name ? `${category.name} logo` : 'Category logo'}
            onImageError={() => setDynamicLogoFailed(true)}
          />
        ) : hasCustomLogo ? (
          <img
            src={activeLogoUrl}
            alt={category?.name ? `${category.name} logo` : 'Category logo'}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => {
              if (hasPrimaryLogo) {
                console.warn(`[CategoryLogo] Failed to load logo image: "${resolvedPrimaryLogoUrl}", falling back`);
                setImgFailed(true);
              } else {
                setPermanentImgFailed(true);
              }
            }}
            className="w-full h-full object-contain rounded-xl select-none pointer-events-none"
          />
        ) : (
          renderPresetSvg(resolvedKey)
        )}
      </div>
    </span>
  );
};
