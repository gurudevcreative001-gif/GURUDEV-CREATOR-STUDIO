import React, { useEffect, useRef, useState } from 'react';
import defaultKnockoutTexture from '../../assets/images/knockout_studio_cinema_1797686088745.jpg';
import { buildKnockoutBackgroundValue } from '../../utils/revealConfig';

type KnockoutTag = 'h1' | 'h2' | 'h3' | 'span' | 'p';

interface KnockoutTextProps {
  children: React.ReactNode;
  as?: KnockoutTag;
  imageUrl?: string;
  videoUrl?: string;
  id?: string;
  animateMotion?: boolean;
  revealOnMount?: boolean;
  className?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Premium CSS Text Knockout typography displaying an image (or optional video)
 * inside bold display text with smooth clip-path entrance and subtle motion.
 */
export const KnockoutText: React.FC<KnockoutTextProps> = ({
  children,
  as = 'h2',
  imageUrl,
  videoUrl,
  id,
  animateMotion = true,
  revealOnMount = true,
  className = '',
}) => {
  const hostRef = useRef<HTMLElement | null>(null);
  const [revealed, setRevealed] = useState<boolean>(() => {
    if (!revealOnMount || prefersReducedMotion()) return true;
    return false;
  });

  useEffect(() => {
    if (!revealOnMount || prefersReducedMotion()) {
      setRevealed(true);
      return undefined;
    }

    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return undefined;
    }

    const rect = node.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    if (rect.top < vh * 0.96 && rect.bottom > 0) {
      const raf = window.requestAnimationFrame(() => setRevealed(true));
      return () => window.cancelAnimationFrame(raf);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(node);

    const safetyTimer = window.setTimeout(() => setRevealed(true), 1800);
    return () => {
      observer.disconnect();
      window.clearTimeout(safetyTimer);
    };
  }, [revealOnMount]);

  const cleanVideoUrl = String(videoUrl || '').trim();
  const backgroundValue = buildKnockoutBackgroundValue(imageUrl || defaultKnockoutTexture);
  const Tag = as;

  // Optional true video knockout path using mix-blend-mode screen over dark ink inside isolated wrapper
  if (cleanVideoUrl) {
    return (
      <div
        className={`gd-knockout-video-frame relative inline-block overflow-hidden ${
          revealed ? 'gd-knockout-reveal--visible' : 'gd-knockout-reveal'
        }`}
      >
        <video
          src={cleanVideoUrl}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
        <Tag
          ref={hostRef as React.RefObject<never>}
          id={id}
          data-knockout-mode="video"
          className={`relative z-10 mix-blend-lighten bg-[#eef4ff] text-black ${className}`.trim()}
        >
          {children}
        </Tag>
      </div>
    );
  }

  return (
    <Tag
      ref={hostRef as React.RefObject<never>}
      id={id}
      data-knockout-mode="image"
      data-revealed={revealed ? 'true' : 'false'}
      style={
        {
          backgroundImage: backgroundValue,
        } as React.CSSProperties
      }
      className={`gd-knockout-text ${animateMotion ? 'gd-knockout-text--drift' : ''} ${
        revealed ? 'gd-knockout-reveal--visible' : 'gd-knockout-reveal'
      } ${className}`.trim()}
    >
      {children}
    </Tag>
  );
};
