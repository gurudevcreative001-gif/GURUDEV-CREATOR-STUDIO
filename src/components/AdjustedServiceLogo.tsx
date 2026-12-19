import React, { useEffect, useState } from 'react';
import type { ServiceLogoAdjustment } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import { normalizeServiceLogoAdjustment } from '../utils/serviceLogoUtils';

interface AdjustedServiceLogoProps {
  logoUrl: string;
  adjustment?: Partial<ServiceLogoAdjustment> | null;
  alt: string;
  className?: string;
  onImageLoad?: (naturalWidth: number, naturalHeight: number) => void;
  onImageError?: () => void;
}

export const AdjustedServiceLogo: React.FC<AdjustedServiceLogoProps> = ({
  logoUrl,
  adjustment,
  alt,
  className = '',
  onImageLoad,
  onImageError,
}) => {
  const [failed, setFailed] = useState(false);
  const resolvedUrl =
    logoUrl.startsWith('blob:') || logoUrl.startsWith('data:')
      ? logoUrl
      : resolveAssetUrl(logoUrl);

  useEffect(() => {
    setFailed(false);
  }, [resolvedUrl]);

  if (!resolvedUrl || failed) {
    return null;
  }

  const adj = normalizeServiceLogoAdjustment(adjustment);
  const { crop } = adj;

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none pointer-events-none ${className}`}
      data-testid="adjusted-service-logo"
    >
      <div
        className="absolute overflow-hidden pointer-events-none"
        style={{
          left: `${50 + adj.offsetX}%`,
          top: `${50 + adj.offsetY}%`,
          width: `${adj.widthPercent}%`,
          height: `${adj.heightPercent}%`,
          transform: `translate(-50%, -50%) rotate(${adj.rotation}deg) scale(${adj.zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <img
          src={resolvedUrl}
          alt={alt}
          draggable={false}
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (onImageLoad && img.naturalWidth > 0 && img.naturalHeight > 0) {
              onImageLoad(img.naturalWidth, img.naturalHeight);
            }
          }}
          onError={() => {
            setFailed(true);
            onImageError?.();
          }}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${100 / crop.width}%`,
            height: `${100 / crop.height}%`,
            maxWidth: 'none',
            maxHeight: 'none',
            transform: `translate(${-(crop.x * 100)}%, ${-(crop.y * 100)}%)`,
            transformOrigin: 'top left',
            objectFit: 'fill',
          }}
          className="select-none pointer-events-none"
        />
      </div>
    </div>
  );
};
