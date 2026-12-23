import React, { useEffect, useState } from 'react';
import { useIconCustomization } from '../context/IconCustomizationContext';
import type { HomeIconTargetId } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  computeScaledIconPx,
  resolveIconOverrideForHome,
} from '../utils/iconBackgroundUtils';

interface HomeIconSlotProps {
  slotId: HomeIconTargetId;
  basePx?: number;
  defaultClassName?: string;
  renderDefault: (props: {
    className: string;
    style?: React.CSSProperties;
  }) => React.ReactNode;
}

export const HomeIconSlot: React.FC<HomeIconSlotProps> = ({
  slotId,
  basePx = 20,
  defaultClassName = 'w-5 h-5',
  renderDefault,
}) => {
  const iconBgSettings = useIconCustomization();
  const override = resolveIconOverrideForHome(iconBgSettings, slotId);
  const resolvedUrl = override?.customUrl ? resolveAssetUrl(override.customUrl) : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  if (!override) {
    return <>{renderDefault({ className: defaultClassName })}</>;
  }

  const scaledPx = computeScaledIconPx(basePx, override.sizePercent);

  if (resolvedUrl && !imgFailed) {
    return (
      <span
        data-testid={`custom-home-icon-${slotId}`}
        className="inline-flex items-center justify-center shrink-0 rounded-md overflow-hidden"
        style={{
          width: `${scaledPx}px`,
          height: `${scaledPx}px`,
          ...(override.color
            ? {
                border: `1.5px solid ${override.color}`,
                backgroundColor: `${override.color}20`,
                padding: '1px',
              }
            : {}),
        }}
      >
        <img
          src={resolvedUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </span>
    );
  }

  const customStyle: React.CSSProperties = {
    width: `${scaledPx}px`,
    height: `${scaledPx}px`,
    ...(override.color ? { color: override.color } : {}),
  };

  return <>{renderDefault({ className: `${defaultClassName} shrink-0`, style: customStyle })}</>;
};
