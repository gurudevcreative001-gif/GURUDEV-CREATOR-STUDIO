import type { LogoEditorSettings, LogoPositionPreset } from '../types/design.ts';
import { sanitizePersistedMediaUrl } from './permanentMediaUtils.ts';

export const VALID_LOGO_POSITION_PRESETS: readonly LogoPositionPreset[] = [
  'center',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

export const DEFAULT_LOGO_EDITOR_SETTINGS: LogoEditorSettings = {
  enabled: true,
  defaultLogoUrl: '',
  defaultSizePercent: 24,
  defaultPosition: 'center',
  defaultTransparentBg: true,
  allowMultipleLogos: true,
  exportQuality: 'ultra',
};

export function normalizeLogoEditorSettings(raw: unknown): LogoEditorSettings {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<LogoEditorSettings>;
  const rawSize = Number(obj.defaultSizePercent);
  const defaultSizePercent = Number.isFinite(rawSize)
    ? Math.max(5, Math.min(80, Math.round(rawSize)))
    : DEFAULT_LOGO_EDITOR_SETTINGS.defaultSizePercent;

  const defaultPosition = VALID_LOGO_POSITION_PRESETS.includes(
    obj.defaultPosition as LogoPositionPreset
  )
    ? (obj.defaultPosition as LogoPositionPreset)
    : DEFAULT_LOGO_EDITOR_SETTINGS.defaultPosition;

  const exportQuality = obj.exportQuality === 'high' ? 'high' : 'ultra';

  return {
    enabled:
      typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_LOGO_EDITOR_SETTINGS.enabled,
    defaultLogoUrl: sanitizePersistedMediaUrl(obj.defaultLogoUrl, 1000),
    defaultSizePercent,
    defaultPosition,
    defaultTransparentBg:
      typeof obj.defaultTransparentBg === 'boolean'
        ? obj.defaultTransparentBg
        : DEFAULT_LOGO_EDITOR_SETTINGS.defaultTransparentBg,
    allowMultipleLogos:
      typeof obj.allowMultipleLogos === 'boolean'
        ? obj.allowMultipleLogos
        : DEFAULT_LOGO_EDITOR_SETTINGS.allowMultipleLogos,
    exportQuality,
  };
}

export interface LogoCropRect {
  /** Normalized left offset (0..0.95) relative to natural image width */
  x: number;
  /** Normalized top offset (0..0.95) relative to natural image height */
  y: number;
  /** Normalized width (0.05..1) */
  width: number;
  /** Normalized height (0.05..1) */
  height: number;
}

export interface LogoLayer {
  id: string;
  name: string;
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  /** Horizontal center position on canvas as percentage (0..100) */
  xPercent: number;
  /** Vertical center position on canvas as percentage (0..100) */
  yPercent: number;
  /** Rendered width in logical canvas pixels */
  widthPx: number;
  /** Rendered height in logical canvas pixels */
  heightPx: number;
  aspectLocked: boolean;
  rotation: number;
  opacity: number;
  crop: LogoCropRect;
  visible: boolean;
}

export type EditorBackgroundMode = 'transparent' | 'solid' | 'image';

export interface CanvasSnapshot {
  layers: LogoLayer[];
  activeLayerId: string | null;
  bgMode: EditorBackgroundMode;
  bgColor: string;
  bgImageUrl: string;
  canvasWidth: number;
  canvasHeight: number;
}

export interface CanvasSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const EDITOR_CANVAS_PRESETS: readonly CanvasSizePreset[] = [
  { id: 'square-hd', label: '1080 × 1080 (Square)', width: 1080, height: 1080 },
  { id: 'portrait-story', label: '1080 × 1920 (Story / Reel)', width: 1080, height: 1920 },
  { id: 'yt-thumb', label: '1280 × 720 (Thumbnail)', width: 1280, height: 720 },
  { id: 'ultra-square', label: '2048 × 2048 (Ultra PNG)', width: 2048, height: 2048 },
];

export const FULL_CROP_RECT: LogoCropRect = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

const ALLOWED_EDITOR_IMAGE_MIME = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
]);

const MAX_EDITOR_FILE_BYTES = 20 * 1024 * 1024;

export function validateEditorImageFile(
  file: Pick<File, 'name' | 'size' | 'type'> | null | undefined
): string | null {
  if (!file) return 'Please choose an image or logo file.';
  if (file.size <= 0) return 'Selected image file is empty.';
  if (file.size > MAX_EDITOR_FILE_BYTES) {
    return `${file.name || 'File'} exceeds the 20 MB editor limit.`;
  }
  const type = String(file.type || '').toLowerCase();
  const extOk = /\.(png|jpe?g|webp)$/i.test(file.name || '');
  if (type && !ALLOWED_EDITOR_IMAGE_MIME.has(type) && !extOk) {
    return 'Supported formats: PNG, transparent PNG, JPG, JPEG, and WEBP.';
  }
  if (!type && !extOk) {
    return 'Supported formats: PNG, transparent PNG, JPG, JPEG, and WEBP.';
  }
  return null;
}

export function getEffectiveCroppedAspectRatio(
  naturalWidth: number,
  naturalHeight: number,
  crop: LogoCropRect = FULL_CROP_RECT
): number {
  const safeNaturalW = Math.max(1, naturalWidth || 1);
  const safeNaturalH = Math.max(1, naturalHeight || 1);
  const croppedW = safeNaturalW * Math.max(0.05, crop.width || 1);
  const croppedH = safeNaturalH * Math.max(0.05, crop.height || 1);
  return Math.max(0.05, croppedW / Math.max(1, croppedH));
}

export function computePresetCoordinates(params: {
  preset: LogoPositionPreset;
  layerWidth: number;
  layerHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  paddingPx?: number;
}): { xPercent: number; yPercent: number } {
  const { preset, layerWidth, layerHeight, canvasWidth, canvasHeight } = params;
  const safeCanvasW = Math.max(1, canvasWidth);
  const safeCanvasH = Math.max(1, canvasHeight);
  const defaultPad = Math.round(Math.min(safeCanvasW, safeCanvasH) * 0.05);
  const pad = params.paddingPx ?? Math.max(16, defaultPad);

  const halfWPercent = ((layerWidth / 2 + pad) / safeCanvasW) * 100;
  const halfHPercent = ((layerHeight / 2 + pad) / safeCanvasH) * 100;

  const minX = Math.min(48, Math.max(4, halfWPercent));
  const maxX = 100 - minX;
  const minY = Math.min(48, Math.max(4, halfHPercent));
  const maxY = 100 - minY;

  switch (preset) {
    case 'top-left':
      return { xPercent: Number(minX.toFixed(2)), yPercent: Number(minY.toFixed(2)) };
    case 'top-right':
      return { xPercent: Number(maxX.toFixed(2)), yPercent: Number(minY.toFixed(2)) };
    case 'bottom-left':
      return { xPercent: Number(minX.toFixed(2)), yPercent: Number(maxY.toFixed(2)) };
    case 'bottom-right':
      return { xPercent: Number(maxX.toFixed(2)), yPercent: Number(maxY.toFixed(2)) };
    case 'center':
    default:
      return { xPercent: 50, yPercent: 50 };
  }
}

export function createLayerFromDimensions(params: {
  id: string;
  name: string;
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  sizePercent?: number;
  position?: LogoPositionPreset;
  stackOffsetIndex?: number;
}): LogoLayer {
  const {
    id,
    name,
    src,
    naturalWidth,
    naturalHeight,
    canvasWidth,
    canvasHeight,
    sizePercent = 24,
    position = 'center',
    stackOffsetIndex = 0,
  } = params;

  const safeCanvasW = Math.max(100, canvasWidth);
  const safeCanvasH = Math.max(100, canvasHeight);
  const aspect = getEffectiveCroppedAspectRatio(naturalWidth, naturalHeight, FULL_CROP_RECT);
  const clampedSizePct = Math.max(5, Math.min(100, sizePercent));

  let widthPx = Math.round((safeCanvasW * clampedSizePct) / 100);
  let heightPx = Math.round(widthPx / aspect);

  // Prevent extremely tall logos from overflowing the stage vertically on initial drop
  const maxInitialHeight = Math.round(safeCanvasH * 0.7);
  if (heightPx > maxInitialHeight) {
    heightPx = maxInitialHeight;
    widthPx = Math.max(24, Math.round(heightPx * aspect));
  }

  const basePos = computePresetCoordinates({
    preset: position,
    layerWidth: widthPx,
    layerHeight: heightPx,
    canvasWidth: safeCanvasW,
    canvasHeight: safeCanvasH,
  });

  const offsetStep = stackOffsetIndex > 0 ? ((stackOffsetIndex % 5) * 4) : 0;

  return {
    id,
    name: name.trim() || 'Logo Layer',
    src,
    naturalWidth: Math.max(1, naturalWidth),
    naturalHeight: Math.max(1, naturalHeight),
    xPercent: Math.min(92, basePos.xPercent + offsetStep),
    yPercent: Math.min(92, basePos.yPercent + offsetStep),
    widthPx: Math.max(16, widthPx),
    heightPx: Math.max(16, heightPx),
    aspectLocked: true,
    rotation: 0,
    opacity: 1,
    crop: { ...FULL_CROP_RECT },
    visible: true,
  };
}

export function nudgeLayerPosition(
  layer: LogoLayer,
  dxPercent: number,
  dyPercent: number
): LogoLayer {
  return {
    ...layer,
    xPercent: Number(Math.max(-25, Math.min(125, layer.xPercent + dxPercent)).toFixed(2)),
    yPercent: Number(Math.max(-25, Math.min(125, layer.yPercent + dyPercent)).toFixed(2)),
  };
}

export function alignLayerHorizontalCenter(layer: LogoLayer): LogoLayer {
  return { ...layer, xPercent: 50 };
}

export function alignLayerVerticalCenter(layer: LogoLayer): LogoLayer {
  return { ...layer, yPercent: 50 };
}

export function resizeLayerWithAspectLock(
  layer: LogoLayer,
  params: {
    widthPx?: number;
    heightPx?: number;
    sizePercent?: number;
    canvasWidth?: number;
    changedAxis: 'width' | 'height' | 'scale';
  }
): LogoLayer {
  const aspect = getEffectiveCroppedAspectRatio(
    layer.naturalWidth,
    layer.naturalHeight,
    layer.crop
  );
  const minPx = 16;
  const maxPx = Math.max(2400, (params.canvasWidth || 1080) * 2);

  if (params.changedAxis === 'scale' && typeof params.sizePercent === 'number') {
    const safeCanvasW = Math.max(100, params.canvasWidth || 1080);
    const nextW = Math.max(
      minPx,
      Math.min(maxPx, Math.round((safeCanvasW * Math.max(3, Math.min(160, params.sizePercent))) / 100))
    );
    const nextH = layer.aspectLocked
      ? Math.max(minPx, Math.round(nextW / aspect))
      : Math.max(minPx, Math.round(layer.heightPx * (nextW / Math.max(1, layer.widthPx))));
    return { ...layer, widthPx: nextW, heightPx: nextH };
  }

  if (params.changedAxis === 'width' && typeof params.widthPx === 'number') {
    const nextW = Math.max(minPx, Math.min(maxPx, Math.round(params.widthPx)));
    const nextH = layer.aspectLocked
      ? Math.max(minPx, Math.round(nextW / aspect))
      : layer.heightPx;
    return { ...layer, widthPx: nextW, heightPx: nextH };
  }

  if (params.changedAxis === 'height' && typeof params.heightPx === 'number') {
    const nextH = Math.max(minPx, Math.min(maxPx, Math.round(params.heightPx)));
    const nextW = layer.aspectLocked
      ? Math.max(minPx, Math.round(nextH * aspect))
      : layer.widthPx;
    return { ...layer, widthPx: nextW, heightPx: nextH };
  }

  return layer;
}

export function clampCropRect(rect: LogoCropRect): LogoCropRect {
  const x = Math.max(0, Math.min(0.95, Number.isFinite(rect.x) ? rect.x : 0));
  const y = Math.max(0, Math.min(0.95, Number.isFinite(rect.y) ? rect.y : 0));
  const maxW = Math.max(0.05, 1 - x);
  const maxH = Math.max(0.05, 1 - y);
  const width = Math.max(0.05, Math.min(maxW, Number.isFinite(rect.width) ? rect.width : 1));
  const height = Math.max(0.05, Math.min(maxH, Number.isFinite(rect.height) ? rect.height : 1));
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    width: Number(width.toFixed(4)),
    height: Number(height.toFixed(4)),
  };
}

export function applyCropToLayer(layer: LogoLayer, nextCrop: LogoCropRect): LogoLayer {
  const cleanCrop = clampCropRect(nextCrop);
  const nextAspect = getEffectiveCroppedAspectRatio(
    layer.naturalWidth,
    layer.naturalHeight,
    cleanCrop
  );
  const nextHeightPx = Math.max(16, Math.round(layer.widthPx / nextAspect));
  return {
    ...layer,
    crop: cleanCrop,
    heightPx: nextHeightPx,
  };
}

export function normalizeRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let normalized = ((deg + 180) % 360 + 360) % 360 - 180;
  if (normalized === -180) normalized = 180;
  return Math.round(normalized);
}

export function computePinchZoomScale(params: {
  initialDistance: number;
  currentDistance: number;
  initialZoom: number;
  minZoom?: number;
  maxZoom?: number;
}): number {
  const { initialDistance, currentDistance, initialZoom, minZoom = 0.4, maxZoom = 3 } = params;
  if (!Number.isFinite(initialDistance) || initialDistance <= 0) {
    return initialZoom;
  }
  if (!Number.isFinite(currentDistance) || currentDistance <= 0) {
    return initialZoom;
  }
  const ratio = currentDistance / initialDistance;
  const scaled = initialZoom * ratio;
  return Number(Math.max(minZoom, Math.min(maxZoom, scaled)).toFixed(3));
}

export function reorderLogoLayers(
  layers: LogoLayer[],
  layerId: string,
  direction: 'forward' | 'backward'
): LogoLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return layers;
  const targetIdx = direction === 'forward' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= layers.length) return layers;
  const copy = [...layers];
  const [moved] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, moved);
  return copy;
}

export function cloneSnapshot(snapshot: CanvasSnapshot): CanvasSnapshot {
  return {
    ...snapshot,
    layers: snapshot.layers.map((l) => ({ ...l, crop: { ...l.crop } })),
  };
}

export function pushEditorHistory(
  history: CanvasSnapshot[],
  currentIndex: number,
  nextSnapshot: CanvasSnapshot,
  maxEntries = 35
): { history: CanvasSnapshot[]; currentIndex: number } {
  const truncated = history.slice(0, currentIndex + 1);
  const appended = [...truncated, cloneSnapshot(nextSnapshot)];
  if (appended.length > maxEntries) {
    const excess = appended.length - maxEntries;
    return {
      history: appended.slice(excess),
      currentIndex: appended.length - excess - 1,
    };
  }
  return {
    history: appended,
    currentIndex: appended.length - 1,
  };
}

export function stepUndoHistory(
  history: CanvasSnapshot[],
  currentIndex: number
): { snapshot: CanvasSnapshot | null; nextIndex: number } {
  if (currentIndex <= 0 || history.length === 0) {
    return { snapshot: null, nextIndex: Math.max(0, currentIndex) };
  }
  const nextIndex = currentIndex - 1;
  return {
    snapshot: cloneSnapshot(history[nextIndex]),
    nextIndex,
  };
}

export function stepRedoHistory(
  history: CanvasSnapshot[],
  currentIndex: number
): { snapshot: CanvasSnapshot | null; nextIndex: number } {
  if (currentIndex < 0 || currentIndex >= history.length - 1) {
    return { snapshot: null, nextIndex: currentIndex };
  }
  const nextIndex = currentIndex + 1;
  return {
    snapshot: cloneSnapshot(history[nextIndex]),
    nextIndex,
  };
}
