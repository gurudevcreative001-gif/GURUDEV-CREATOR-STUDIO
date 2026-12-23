import React from 'react';
import {
  Cake,
  Clapperboard,
  Film,
  Heart,
  MonitorPlay,
  Palette,
  Smartphone,
  Sparkles,
  Video,
  Zap,
} from 'lucide-react';
import { useIconCustomization } from '../context/IconCustomizationContext';
import { useServiceLogos } from '../context/ServiceLogosContext';
import type { ServiceIconKey, ServiceItem, ServiceLogoRecord } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import { resolveIconOverrideForService } from '../utils/iconBackgroundUtils';
import { getServiceCoverPhotoUrl } from '../utils/serviceDetailsUtils';
import { AdjustedServiceLogo } from './AdjustedServiceLogo';

export const SERVICE_ICON_OPTIONS: ReadonlyArray<{
  value: ServiceIconKey;
  label: string;
}> = [
  { value: 'video', label: 'Video Camera' },
  { value: 'reels', label: 'Reels / Clapperboard' },
  { value: 'shorts', label: 'Shorts / Lightning Play' },
  { value: 'vlog', label: 'YouTube / Vlog Player' },
  { value: 'status', label: 'Status / Story Video' },
  { value: 'birthday', label: 'Birthday Celebration' },
  { value: 'anniversary', label: 'Anniversary Heart' },
  { value: 'wedding', label: 'Wedding Highlights' },
  { value: 'instagram', label: 'Instagram Icon' },
  { value: 'facebook', label: 'Facebook Icon' },
  { value: 'youtube', label: 'YouTube Icon' },
  { value: 'whatsapp', label: 'WhatsApp Icon' },
  { value: 'design', label: 'Design Studio' },
];

export function inferServiceIconKey(
  service: Pick<ServiceItem, 'id' | 'name' | 'category' | 'categoryId' | 'iconKey'>
): ServiceIconKey {
  if (service.iconKey) return service.iconKey;
  const text = `${service.id || ''} ${service.name || ''} ${service.category || ''}`.toLowerCase();
  if (text.includes('reels')) return 'reels';
  if (text.includes('shorts')) return 'shorts';
  if (text.includes('vlog') || text.includes('full video')) return 'vlog';
  if (text.includes('status') || text.includes('story video')) return 'status';
  if (text.includes('birthday')) return 'birthday';
  if (text.includes('anniversary')) return 'anniversary';
  if (text.includes('wedding') || text.includes('teaser')) return 'wedding';
  if (
    service.categoryId === 'cat-video-editing' ||
    text.includes('video') ||
    text.includes('editing')
  ) {
    return 'video';
  }
  if (text.includes('instagram')) return 'instagram';
  if (text.includes('facebook')) return 'facebook';
  if (text.includes('youtube')) return 'youtube';
  if (text.includes('whatsapp')) return 'whatsapp';
  return 'design';
}

interface ServiceIconProps {
  service?: Pick<
    ServiceItem,
    'id' | 'name' | 'category' | 'categoryId' | 'iconKey' | 'imageUrl' | 'photos'
  > | null;
  iconKey?: ServiceIconKey;
  imageUrl?: string;
  logoOverride?: ServiceLogoRecord | null;
  size?: 'sm' | 'md' | 'lg';
}

const CONTAINER_SIZES: Record<NonNullable<ServiceIconProps['size']>, string> = {
  sm: 'w-10 h-10 rounded-xl',
  md: 'w-12 h-12 rounded-2xl',
  lg: 'w-[60px] h-[60px] rounded-2xl',
};

const SVG_SIZES: Record<NonNullable<ServiceIconProps['size']>, string> = {
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-[30px] h-[30px]',
};

const BASE_BOX_PX: Record<NonNullable<ServiceIconProps['size']>, number> = {
  sm: 40,
  md: 48,
  lg: 60,
};

const BASE_SVG_PX: Record<NonNullable<ServiceIconProps['size']>, number> = {
  sm: 20,
  md: 24,
  lg: 30,
};

export const ServiceIcon: React.FC<ServiceIconProps> = ({
  service,
  iconKey: explicitKey,
  imageUrl: explicitImageUrl,
  logoOverride,
  size = 'md',
}) => {
  const { serviceLogosById } = useServiceLogos();
  const iconBgSettings = useIconCustomization();
  const key = explicitKey || (service ? inferServiceIconKey(service) : 'design');
  const iconOverride = resolveIconOverrideForService(iconBgSettings, service?.id, key);
  const resolvedOverrideUrl = iconOverride?.customUrl
    ? resolveAssetUrl(iconOverride.customUrl)
    : '';

  const activeDynamicLogo =
    logoOverride !== undefined
      ? logoOverride
      : service?.id
        ? serviceLogosById[service.id] || null
        : null;

  const rawPhotoUrl = (explicitImageUrl || getServiceCoverPhotoUrl(service) || '').trim();
  const resolvedPhotoUrl = resolveAssetUrl(rawPhotoUrl);
  const [photoFailed, setPhotoFailed] = React.useState(false);
  const [dynamicLogoFailed, setDynamicLogoFailed] = React.useState(false);
  const [overrideFailed, setOverrideFailed] = React.useState(false);

  React.useEffect(() => {
    setPhotoFailed(false);
  }, [resolvedPhotoUrl]);

  React.useEffect(() => {
    setDynamicLogoFailed(false);
  }, [activeDynamicLogo?.logoUrl]);

  React.useEffect(() => {
    setOverrideFailed(false);
  }, [resolvedOverrideUrl]);

  const overrideScale = iconOverride
    ? Math.max(0.5, Math.min(2.0, iconOverride.sizePercent / 100))
    : 1;
  const scaledBoxPx = iconOverride
    ? Math.round(BASE_BOX_PX[size] * Math.max(0.7, Math.min(1.45, overrideScale)))
    : undefined;
  const scaledSvgPx = iconOverride ? Math.max(12, Math.round(BASE_SVG_PX[size] * overrideScale)) : undefined;
  const overrideColor = iconOverride?.color || '';

  if (resolvedOverrideUrl && !overrideFailed) {
    return (
      <span
        data-testid={service?.id ? `custom-service-icon-${service.id}` : 'custom-service-icon'}
        className={`${CONTAINER_SIZES[size]} overflow-hidden border bg-white inline-flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(73,117,185,0.16)]`}
        style={{
          ...(scaledBoxPx ? { width: `${scaledBoxPx}px`, height: `${scaledBoxPx}px` } : {}),
          ...(overrideColor
            ? { borderColor: overrideColor, backgroundColor: `${overrideColor}18` }
            : { borderColor: 'rgba(172, 192, 237, 0.7)' }),
        }}
      >
        <img
          src={resolvedOverrideUrl}
          alt={service?.name || 'Service icon'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setOverrideFailed(true)}
          className="w-full h-full object-contain p-1 select-none pointer-events-none"
          style={
            overrideScale !== 1
              ? { transform: `scale(${Math.max(0.55, Math.min(1.45, overrideScale))})` }
              : undefined
          }
        />
      </span>
    );
  }

  if (activeDynamicLogo?.logoUrl && !dynamicLogoFailed && !iconOverride) {
    return (
      <span
        className={`${CONTAINER_SIZES[size]} overflow-hidden border border-[#ACC0ED]/70 bg-white inline-flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(73,117,185,0.16)] relative`}
      >
        <AdjustedServiceLogo
          logoUrl={activeDynamicLogo.logoUrl}
          adjustment={activeDynamicLogo}
          alt={service?.name || 'Service logo'}
          onImageError={() => setDynamicLogoFailed(true)}
        />
      </span>
    );
  }

  if (resolvedPhotoUrl && !photoFailed && !iconOverride) {
    return (
      <span
        className={`${CONTAINER_SIZES[size]} overflow-hidden border border-[#ACC0ED]/70 bg-white inline-flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(73,117,185,0.16)]`}
      >
        <img
          src={resolvedPhotoUrl}
          alt={service?.name || 'Service photo'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setPhotoFailed(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  const box = `${CONTAINER_SIZES[size]} gd-anim-service-icon`;
  const iconCls = SVG_SIZES[size];
  const blueBadge = `${box} bg-[#4975B9] text-white inline-flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(73,117,185,0.28)]`;
  const softBadge = `${box} bg-[#ACC0ED]/45 border border-[#4975B9]/35 text-[#4975B9] inline-flex items-center justify-center shrink-0`;

  const blueContainerStyle: React.CSSProperties | undefined = iconOverride
    ? {
        ...(scaledBoxPx ? { width: `${scaledBoxPx}px`, height: `${scaledBoxPx}px` } : {}),
        ...(overrideColor ? { backgroundColor: overrideColor } : {}),
      }
    : undefined;
  const softContainerStyle: React.CSSProperties | undefined = iconOverride
    ? {
        ...(scaledBoxPx ? { width: `${scaledBoxPx}px`, height: `${scaledBoxPx}px` } : {}),
        ...(overrideColor
          ? {
              borderColor: overrideColor,
              backgroundColor: `${overrideColor}20`,
              color: overrideColor,
            }
          : {}),
      }
    : undefined;
  const blueSvgStyle: React.CSSProperties | undefined = scaledSvgPx
    ? { width: `${scaledSvgPx}px`, height: `${scaledSvgPx}px` }
    : undefined;
  const softSvgStyle: React.CSSProperties | undefined = iconOverride
    ? {
        ...(scaledSvgPx ? { width: `${scaledSvgPx}px`, height: `${scaledSvgPx}px` } : {}),
        ...(overrideColor ? { color: overrideColor } : {}),
      }
    : undefined;

  switch (key) {
    case 'reels':
      return (
        <span className={blueBadge} style={blueContainerStyle} aria-hidden="true">
          <Clapperboard className={iconCls} style={blueSvgStyle} />
        </span>
      );
    case 'shorts':
      return (
        <span className={blueBadge} style={blueContainerStyle} aria-hidden="true">
          <Zap className={iconCls} style={blueSvgStyle} />
        </span>
      );
    case 'vlog':
    case 'youtube':
      return (
        <span className={`${blueBadge} gd-anim-yt`} style={blueContainerStyle} aria-hidden="true">
          <MonitorPlay className={iconCls} style={blueSvgStyle} />
        </span>
      );
    case 'status':
    case 'whatsapp':
      return (
        <span className={softBadge} style={softContainerStyle} aria-hidden="true">
          <Smartphone className={`${iconCls} text-[#4975B9]`} style={softSvgStyle} />
        </span>
      );
    case 'birthday':
      return (
        <span className={softBadge} style={softContainerStyle} aria-hidden="true">
          <Cake className={`${iconCls} text-[#4975B9]`} style={softSvgStyle} />
        </span>
      );
    case 'anniversary':
      return (
        <span className={softBadge} style={softContainerStyle} aria-hidden="true">
          <Heart className={`${iconCls} text-[#4975B9]`} style={softSvgStyle} />
        </span>
      );
    case 'wedding':
      return (
        <span className={softBadge} style={softContainerStyle} aria-hidden="true">
          <Sparkles className={`${iconCls} text-[#4975B9]`} style={softSvgStyle} />
        </span>
      );
    case 'video':
      return (
        <span className={blueBadge} style={blueContainerStyle} aria-hidden="true">
          <Video className={iconCls} style={blueSvgStyle} />
        </span>
      );
    case 'instagram':
    case 'facebook':
      return (
        <span className={softBadge} style={softContainerStyle} aria-hidden="true">
          <Film className={`${iconCls} text-[#4975B9]`} style={softSvgStyle} />
        </span>
      );
    default:
      return (
        <span className={softBadge} style={softContainerStyle} aria-hidden="true">
          <Palette className={`${iconCls} text-[#4975B9]`} style={softSvgStyle} />
        </span>
      );
  }
};
