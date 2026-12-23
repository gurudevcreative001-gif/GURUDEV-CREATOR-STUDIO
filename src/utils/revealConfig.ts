export type ImageRevealVariant = 'curtain' | 'wipe' | 'iris' | 'fade';

export interface RevealTimingConfig {
  durationMs: number;
  delayMs: number;
  threshold: number;
  rootMargin: string;
}

export const DEFAULT_REVEAL_THRESHOLD = 0.14;
export const DEFAULT_REVEAL_ROOT_MARGIN = '0px 0px -6% 0px';
export const MAX_STAGGER_DELAY_MS = 420;
export const STAGGER_STEP_MS = 75;

const VALID_VARIANTS = new Set<ImageRevealVariant>(['curtain', 'wipe', 'iris', 'fade']);

export function normalizeRevealVariant(variant?: string): ImageRevealVariant {
  if (variant && VALID_VARIANTS.has(variant as ImageRevealVariant)) {
    return variant as ImageRevealVariant;
  }
  return 'curtain';
}

/**
 * Computes a bounded entrance stagger delay so cards in large grids
 * never feel sluggish waiting to reveal.
 */
export function computeRevealStaggerDelay(
  index: number,
  stepMs: number = STAGGER_STEP_MS,
  maxDelayMs: number = MAX_STAGGER_DELAY_MS
): number {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const safeStep = Number.isFinite(stepMs) ? Math.max(0, stepMs) : STAGGER_STEP_MS;
  const safeMax = Number.isFinite(maxDelayMs) ? Math.max(0, maxDelayMs) : MAX_STAGGER_DELAY_MS;
  return Math.min(safeMax, Math.round(safeIndex * safeStep));
}

export function normalizeRevealDuration(durationMs?: number): number {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) {
    return 780;
  }
  return Math.max(200, Math.min(1800, Math.round(durationMs)));
}

export function normalizeRevealThreshold(threshold?: number): number {
  if (typeof threshold !== 'number' || !Number.isFinite(threshold)) {
    return DEFAULT_REVEAL_THRESHOLD;
  }
  return Math.max(0, Math.min(0.9, threshold));
}

export function buildRevealTiming(options?: {
  index?: number;
  delayMs?: number;
  durationMs?: number;
  threshold?: number;
  rootMargin?: string;
}): RevealTimingConfig {
  const computedDelay =
    typeof options?.delayMs === 'number' && Number.isFinite(options.delayMs)
      ? Math.max(0, Math.min(1200, Math.round(options.delayMs)))
      : computeRevealStaggerDelay(options?.index ?? 0);

  return {
    durationMs: normalizeRevealDuration(options?.durationMs),
    delayMs: computedDelay,
    threshold: normalizeRevealThreshold(options?.threshold),
    rootMargin:
      typeof options?.rootMargin === 'string' && options.rootMargin.trim()
        ? options.rootMargin.trim()
        : DEFAULT_REVEAL_ROOT_MARGIN,
  };
}

export function getRevealClassName(variant: ImageRevealVariant, isRevealed: boolean): string {
  const safeVariant = normalizeRevealVariant(variant);
  return isRevealed
    ? `gd-image-reveal gd-image-reveal--${safeVariant} gd-image-reveal--visible`
    : `gd-image-reveal gd-image-reveal--${safeVariant}`;
}

/**
 * Computes CSS custom properties and background image layer for Text Knockout typography.
 * Falls back cleanly to a rich royal-blue/navy studio gradient when no custom URL is provided.
 */
export function buildKnockoutBackgroundValue(imageUrl?: string): string {
  const cleanUrl = String(imageUrl || '').trim();
  if (!cleanUrl) {
    return 'linear-gradient(125deg, #0d1526 0%, #1e40af 40%, #4975b9 72%, #c9973e 100%)';
  }
  const escaped = cleanUrl.replace(/"/g, '\\"');
  return `linear-gradient(118deg, rgba(10, 22, 54, 0.52) 0%, rgba(16, 44, 118, 0.38) 50%, rgba(10, 20, 48, 0.54) 100%), url("${escaped}")`;
}
