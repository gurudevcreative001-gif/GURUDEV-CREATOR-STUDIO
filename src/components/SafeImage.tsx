import React, { useEffect, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import { resolveAssetUrl } from '../utils/assetUrl';

interface SafeImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  eager?: boolean;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  fallbackSrc,
  alt,
  className = '',
  fallbackLabel,
  eager = false,
}) => {
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [secondaryFailed, setSecondaryFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const resolvedPrimary = resolveAssetUrl(src);
  const resolvedSecondary = fallbackSrc ? resolveAssetUrl(fallbackSrc) : '';
  const activeSrc =
    resolvedPrimary && !primaryFailed
      ? resolvedPrimary
      : resolvedSecondary && !secondaryFailed
        ? resolvedSecondary
        : '';

  useEffect(() => {
    setPrimaryFailed(false);
    setSecondaryFailed(false);
  }, [src, fallbackSrc]);

  useEffect(() => {
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [activeSrc]);

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-white border border-[#ACC0ED] text-[#000000] p-2 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Layers className="w-6 h-6 text-[#4975B9] mb-1 opacity-90" aria-hidden="true" />
        <span className="text-[11px] font-bold text-[#000000] line-clamp-2">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  const fitClass = className.includes('object-contain') ? 'object-contain' : 'object-cover';

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#ACC0ED]/35 via-[#DBE6FB]/65 to-[#ACC0ED]/35 animate-pulse"
        />
      )}
      <img
        ref={imgRef}
        src={activeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={eager ? 'eager' : 'lazy'}
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(false);
          if (resolvedPrimary && !primaryFailed) {
            setPrimaryFailed(true);
          } else {
            setSecondaryFailed(true);
          }
        }}
        className={`w-full h-full ${fitClass} transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
