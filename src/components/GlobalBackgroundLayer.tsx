import React, { useEffect, useState } from 'react';
import type { BackgroundCustomizationConfig } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import { computeBackgroundLayerStyles } from '../utils/iconBackgroundUtils';

interface GlobalBackgroundLayerProps {
  background?: Partial<BackgroundCustomizationConfig> | null;
  isGradientSelectionView?: boolean;
  contained?: boolean;
  className?: string;
}

/**
 * Dedicated fixed background layer rendered BEHIND all UI content (`z-0`, `pointer-events-none`).
 * Blur and brightness filters live exclusively on this layer so headers, text, cards, buttons,
 * and icons in the foreground (`z-10`) always remain razor sharp.
 */
export const GlobalBackgroundLayer: React.FC<GlobalBackgroundLayerProps> = ({
  background,
  isGradientSelectionView = false,
  contained = false,
  className = '',
}) => {
  const styles = computeBackgroundLayerStyles(background, { isGradientSelectionView });
  const resolvedImageUrl = styles.hasImage ? resolveAssetUrl(styles.imageUrl) : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedImageUrl]);

  if (!styles.active && !contained) {
    return null;
  }

  const positionClass = contained ? 'absolute inset-0' : 'fixed inset-0';

  return (
    <div
      aria-hidden="true"
      data-testid="custom-bg-layer"
      data-bg-active={styles.active ? 'true' : 'false'}
      className={`${positionClass} z-0 pointer-events-none overflow-hidden select-none ${className}`}
    >
      {/* Layer 1: Base Color / Default Gradient */}
      <div
        data-testid="custom-bg-base-layer"
        className="absolute inset-0 transition-[background,filter] duration-300"
        style={{
          background: styles.baseBackground,
          filter: styles.baseFilter,
        }}
      />

      {/* Layer 2: Background Photo (Blur & Brightness applied strictly here) */}
      {styles.hasImage && resolvedImageUrl && !imgFailed && (
        <img
          data-testid="custom-bg-image-layer"
          src={resolvedImageUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover transition-[filter,transform,opacity] duration-300"
          style={{
            filter: styles.imageFilter,
            transform: styles.imageTransform,
          }}
        />
      )}

      {/* Layer 3: Overlay Color & Transparency */}
      {styles.overlayOpacity > 0 && (
        <div
          data-testid="custom-bg-overlay-layer"
          className="absolute inset-0 transition-[background-color,opacity] duration-200"
          style={{
            backgroundColor: styles.overlayColor,
            opacity: styles.overlayOpacity,
          }}
        />
      )}
    </div>
  );
};
