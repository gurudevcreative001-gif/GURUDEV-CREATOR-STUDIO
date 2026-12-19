import React, { useEffect, useState } from 'react';
import {
  Facebook,
  Globe,
  Image as ImageIcon,
  Instagram,
  Link2,
  MessageCircle,
  Send,
  Sparkles,
  Star,
  Store,
  Video,
  Youtube,
} from 'lucide-react';
import type {
  DynamicMenuIconKey,
  DynamicMenuIconType,
  DynamicMenuLinkType,
} from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  DYNAMIC_MENU_LINK_PRESETS,
  normalizeMenuIconKey,
  normalizeMenuLinkType,
  sanitizeCustomIconUrl,
} from '../utils/dynamicMenuUtils';

export const PRESET_MENU_ICON_OPTIONS: Array<{
  key: DynamicMenuIconKey;
  label: string;
}> = [
  { key: 'instagram', label: 'Instagram' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'telegram', label: 'Telegram' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'globe', label: 'Website' },
  { key: 'link', label: 'Link' },
  { key: 'video', label: 'Video' },
  { key: 'photo', label: 'Gallery' },
  { key: 'sparkles', label: 'Studio' },
  { key: 'star', label: 'Featured' },
  { key: 'store', label: 'Shop' },
];

export function renderPresetMenuIconSvg(
  iconKey: DynamicMenuIconKey,
  className = 'w-5 h-5'
): React.ReactNode {
  switch (iconKey) {
    case 'instagram':
      return <Instagram className={className} aria-hidden="true" />;
    case 'youtube':
      return <Youtube className={className} aria-hidden="true" />;
    case 'facebook':
      return <Facebook className={className} aria-hidden="true" />;
    case 'telegram':
      return <Send className={className} aria-hidden="true" />;
    case 'whatsapp':
      return <MessageCircle className={className} aria-hidden="true" />;
    case 'globe':
      return <Globe className={className} aria-hidden="true" />;
    case 'link':
      return <Link2 className={className} aria-hidden="true" />;
    case 'video':
      return <Video className={className} aria-hidden="true" />;
    case 'photo':
      return <ImageIcon className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'star':
      return <Star className={className} aria-hidden="true" />;
    case 'store':
      return <Store className={className} aria-hidden="true" />;
    default:
      return <Globe className={className} aria-hidden="true" />;
  }
}

interface DynamicMenuIconProps {
  title: string;
  linkType?: DynamicMenuLinkType;
  iconType?: DynamicMenuIconType;
  iconKey?: DynamicMenuIconKey;
  customIconUrl?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export const DynamicMenuIcon: React.FC<DynamicMenuIconProps> = ({
  title,
  linkType = 'custom',
  iconType = 'preset',
  iconKey,
  customIconUrl,
  size = 'md',
  className = '',
}) => {
  const safeType = normalizeMenuLinkType(linkType);
  const safeKey = normalizeMenuIconKey(iconKey, safeType);
  const preset = DYNAMIC_MENU_LINK_PRESETS[safeType];
  const cleanCustomUrl = sanitizeCustomIconUrl(customIconUrl);
  const resolvedCustomUrl = cleanCustomUrl ? resolveAssetUrl(cleanCustomUrl) : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedCustomUrl]);

  const boxSize = size === 'sm' ? 'w-9 h-9 rounded-xl' : 'w-10 h-10 rounded-xl';
  const iconSize = size === 'sm' ? 'w-[18px] h-[18px]' : 'w-5 h-5';

  if (iconType === 'custom' && resolvedCustomUrl && !imgFailed) {
    return (
      <span
        className={`${boxSize} bg-white border border-[#4975B9]/25 overflow-hidden inline-flex items-center justify-center shrink-0 shadow-xs p-0.5 ${className}`}
      >
        <img
          src={resolvedCustomUrl}
          alt={title || 'Menu icon'}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain rounded-lg"
        />
      </span>
    );
  }

  return (
    <span
      className={`${boxSize} ${preset.accentBg} ${preset.accentText} border ${preset.accentBorder} inline-flex items-center justify-center shrink-0 shadow-xs ${className}`}
    >
      {renderPresetMenuIconSvg(safeKey, iconSize)}
    </span>
  );
};
