import React, { useEffect, useRef, useState } from 'react';
import {
  buildRevealTiming,
  getRevealClassName,
  type ImageRevealVariant,
} from '../../utils/revealConfig';

interface ImageRevealProps {
  children: React.ReactNode;
  variant?: ImageRevealVariant;
  index?: number;
  delayMs?: number;
  durationMs?: number;
  threshold?: number;
  immediate?: boolean;
  hoverZoom?: boolean;
  sheen?: boolean;
  className?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const ImageReveal: React.FC<ImageRevealProps> = ({
  children,
  variant = 'curtain',
  index = 0,
  delayMs,
  durationMs,
  threshold,
  immediate = false,
  hoverZoom = true,
  sheen = true,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isRevealed, setIsRevealed] = useState<boolean>(() => {
    if (immediate || prefersReducedMotion()) return true;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return true;
    }
    return false;
  });

  const timing = buildRevealTiming({ index, delayMs, durationMs, threshold });

  useEffect(() => {
    if (immediate || prefersReducedMotion()) {
      setIsRevealed(true);
      return undefined;
    }
    const node = containerRef.current;
    if (!node) return undefined;

    if (typeof IntersectionObserver === 'undefined') {
      setIsRevealed(true);
      return undefined;
    }

    // Reveal immediately if already inside or above the viewport on mount
    const rect = node.getBoundingClientRect();
    const viewportHeight = window.innerHeight || 900;
    if (rect.top < viewportHeight * 0.96 && rect.bottom > 0) {
      const raf = window.requestAnimationFrame(() => setIsRevealed(true));
      return () => window.cancelAnimationFrame(raf);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold: timing.threshold,
        rootMargin: timing.rootMargin,
      }
    );

    observer.observe(node);

    // Safety timer so content is never permanently hidden on unusual WebViews
    const safetyTimer = window.setTimeout(() => {
      setIsRevealed(true);
    }, 2200);

    return () => {
      observer.disconnect();
      window.clearTimeout(safetyTimer);
    };
  }, [immediate, timing.threshold, timing.rootMargin]);

  const stateClass = getRevealClassName(variant, isRevealed);
  const hoverClass = hoverZoom ? 'gd-image-reveal-hover' : '';

  return (
    <div
      ref={containerRef}
      data-reveal-variant={variant}
      data-revealed={isRevealed ? 'true' : 'false'}
      style={
        {
          '--gd-reveal-duration': `${timing.durationMs}ms`,
          '--gd-reveal-delay': `${timing.delayMs}ms`,
        } as React.CSSProperties
      }
      className={`${stateClass} ${hoverClass} ${className}`.trim()}
    >
      <div className="gd-image-reveal-inner">{children}</div>
      {sheen && <span aria-hidden="true" className="gd-image-reveal-sheen" />}
    </div>
  );
};
