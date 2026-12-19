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
import { useServiceLogos } from '../context/ServiceLogosContext';
import type { ServiceIconKey, ServiceItem, ServiceLogoRecord } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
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

export const ServiceIcon: React.FC<ServiceIconProps> = ({
  service,
  iconKey: explicitKey,
  imageUrl: explicitImageUrl,
  logoOverride,
  size = 'md',
}) => {
  const { serviceLogosById } = useServiceLogos();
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

  React.useEffect(() => {
    setPhotoFailed(false);
  }, [resolvedPhotoUrl]);

  React.useEffect(() => {
    setDynamicLogoFailed(false);
  }, [activeDynamicLogo?.logoUrl]);

  if (activeDynamicLogo?.logoUrl && !dynamicLogoFailed) {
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

  if (resolvedPhotoUrl && !photoFailed) {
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

  const key = explicitKey || (service ? inferServiceIconKey(service) : 'design');
  const box = `${CONTAINER_SIZES[size]} gd-anim-service-icon`;
  const iconCls = SVG_SIZES[size];
  const blueBadge = `${box} bg-[#4975B9] text-white inline-flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(73,117,185,0.28)]`;
  const softBadge = `${box} bg-[#ACC0ED]/45 border border-[#4975B9]/35 text-[#4975B9] inline-flex items-center justify-center shrink-0`;

  switch (key) {
    case 'reels':
      return (
        <span className={blueBadge} aria-hidden="true">
          <Clapperboard className={iconCls} />
        </span>
      );
    case 'shorts':
      return (
        <span className={blueBadge} aria-hidden="true">
          <Zap className={iconCls} />
        </span>
      );
    case 'vlog':
    case 'youtube':
      return (
        <span className={`${blueBadge} gd-anim-yt`} aria-hidden="true">
          <MonitorPlay className={iconCls} />
        </span>
      );
    case 'status':
    case 'whatsapp':
      return (
        <span className={softBadge} aria-hidden="true">
          <Smartphone className={`${iconCls} text-[#4975B9]`} />
        </span>
      );
    case 'birthday':
      return (
        <span className={softBadge} aria-hidden="true">
          <Cake className={`${iconCls} text-[#4975B9]`} />
        </span>
      );
    case 'anniversary':
      return (
        <span className={softBadge} aria-hidden="true">
          <Heart className={`${iconCls} text-[#4975B9]`} />
        </span>
      );
    case 'wedding':
      return (
        <span className={softBadge} aria-hidden="true">
          <Sparkles className={`${iconCls} text-[#4975B9]`} />
        </span>
      );
    case 'video':
      return (
        <span className={blueBadge} aria-hidden="true">
          <Video className={iconCls} />
        </span>
      );
    case 'instagram':
    case 'facebook':
      return (
        <span className={softBadge} aria-hidden="true">
          <Film className={`${iconCls} text-[#4975B9]`} />
        </span>
      );
    default:
      return (
        <span className={softBadge} aria-hidden="true">
          <Palette className={`${iconCls} text-[#4975B9]`} />
        </span>
      );
  }
};
