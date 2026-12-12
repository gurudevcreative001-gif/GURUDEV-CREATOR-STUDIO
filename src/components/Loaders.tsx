import React from 'react';
import { useLoading } from '../context/LoadingContext';

export type BouncingDotsSize = 'xs' | 'sm' | 'md' | 'lg';
export type BouncingDotsVariant = 'brand' | 'gold' | 'blue' | 'white' | 'dark';

interface BouncingDotsProps {
  size?: BouncingDotsSize;
  variant?: BouncingDotsVariant;
  label?: string;
  className?: string;
}

const DOT_SIZE_MAP: Record<BouncingDotsSize, string> = {
  xs: 'w-1.5 h-1.5',
  sm: 'w-2 h-2',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
};

const GAP_MAP: Record<BouncingDotsSize, string> = {
  xs: 'gap-1',
  sm: 'gap-1.5',
  md: 'gap-2',
  lg: 'gap-2.5',
};

const COLOR_MAP: Record<BouncingDotsVariant, [string, string, string]> = {
  brand: ['bg-[#121B30]', 'bg-[#4975B9]', 'bg-[#ACC0ED]'],
  gold: ['bg-[#4975B9]', 'bg-[#41D181]', 'bg-[#ACC0ED]'],
  blue: ['bg-[#4975B9]', 'bg-[#ACC0ED]', 'bg-[#121B30]'],
  white: ['bg-white', 'bg-[#ACC0ED]', 'bg-[#41D181]'],
  dark: ['bg-[#121B30]', 'bg-[#4975B9]', 'bg-[#ACC0ED]'],
};

export const BouncingDots: React.FC<BouncingDotsProps> = ({
  size = 'md',
  variant = 'brand',
  label,
  className = '',
}) => {
  const [c1, c2, c3] = COLOR_MAP[variant];
  const dotSize = DOT_SIZE_MAP[size];
  const gapSize = GAP_MAP[size];

  return (
    <span
      className={`inline-flex items-center ${gapSize} ${className}`}
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
    >
      <span className="inline-flex items-center gap-1.5 pt-1">
        <span className={`gd-dot gd-dot-1 ${dotSize} ${c1}`} aria-hidden="true" />
        <span className={`gd-dot gd-dot-2 ${dotSize} ${c2}`} aria-hidden="true" />
        <span className={`gd-dot gd-dot-3 ${dotSize} ${c3}`} aria-hidden="true" />
      </span>
      {label && <span className="text-xs font-semibold tracking-wide text-inherit">{label}</span>}
    </span>
  );
};

interface SectionLoaderProps {
  message?: string;
  theme?: 'light' | 'dark';
  size?: BouncingDotsSize;
  className?: string;
}

export const SectionLoader: React.FC<SectionLoaderProps> = ({
  message = 'Loading...',
  size = 'md',
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 py-10 px-4 text-center rounded-2xl bg-white border border-[#ACC0ED] text-[#000000] shadow-sm ${className}`}
    >
      <BouncingDots size={size} variant="brand" />
      {message && <p className="text-sm font-medium text-[#4975B9]">{message}</p>}
    </div>
  );
};

interface FullScreenLoaderProps {
  message?: string;
  theme?: 'light' | 'dark';
}

export const FullScreenLoader: React.FC<FullScreenLoaderProps> = ({
  message = 'Loading Gurudev Studio...',
}) => {
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center px-4 backdrop-blur-md bg-[#121B30]/55 text-[#000000]"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-4 px-8 py-7 rounded-3xl shadow-2xl max-w-sm w-full text-center bg-white border border-[#ACC0ED]">
        <BouncingDots size="lg" variant="brand" />
        <p className="text-sm font-semibold text-[#000000]">{message}</p>
      </div>
    </div>
  );
};

export const GlobalLoader: React.FC<{ isDarkRoute?: boolean }> = () => {
  const { isLoading, activeMessage } = useLoading();

  if (!isLoading) return null;

  return (
    <div
      className="fixed top-[66px] md:top-4 right-3 sm:right-4 z-[85] pointer-events-none transition-opacity duration-200"
      aria-live="polite"
    >
      <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border backdrop-blur-md bg-white/95 border-[#4975B9]/40 text-[#000000] shadow-[0_6px_20px_rgba(18,27,48,0.18)]">
        <BouncingDots size="xs" variant="brand" />
        <span className="text-xs font-semibold max-w-[200px] truncate text-[#000000]">
          {activeMessage || 'Syncing...'}
        </span>
      </div>
    </div>
  );
};
