export type LogoCropMode = 'free' | 'square';

export interface LogoCropRect {
  /** Normalized 0..1 from left of stage */
  x: number;
  /** Normalized 0..1 from top of stage */
  y: number;
  /** Normalized 0..1 width relative to stage */
  width: number;
  /** Normalized 0..1 height relative to stage */
  height: number;
}

export interface LogoCropTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  mode: LogoCropMode;
  circlePreview: boolean;
  cropRect: LogoCropRect;
}

export const MIN_LOGO_CROP_ZOOM = 1;
export const MAX_LOGO_CROP_ZOOM = 4;
export const LOGO_CROP_ZOOM_STEP = 0.2;
export const MIN_CROP_RECT_FRACTION = 0.22;
export const MAX_PAN_OFFSET_PX = 360;

export function createDefaultCropRect(
  mode: LogoCropMode = 'square',
  stageAspect = 1
): LogoCropRect {
  const safeAspect = Number.isFinite(stageAspect) && stageAspect > 0 ? stageAspect : 1;
  if (mode === 'square') {
    const baseHeight = 0.84;
    const widthFromHeight = baseHeight / safeAspect;
    if (widthFromHeight <= 0.9) {
      const w = widthFromHeight;
      const h = baseHeight;
      return {
        x: (1 - w) / 2,
        y: (1 - h) / 2,
        width: w,
        height: h,
      };
    }
    const w = 0.84;
    const h = w * safeAspect;
    return {
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      width: w,
      height: h,
    };
  }
  return {
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.84,
  };
}

export function createDefaultLogoCropTransform(
  mode: LogoCropMode = 'square',
  circlePreview = false,
  stageAspect = 1
): LogoCropTransform {
  return {
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    mode,
    circlePreview,
    cropRect: createDefaultCropRect(mode, stageAspect),
  };
}

export function clampLogoCropZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_LOGO_CROP_ZOOM;
  return Number(
    Math.min(MAX_LOGO_CROP_ZOOM, Math.max(MIN_LOGO_CROP_ZOOM, zoom)).toFixed(3)
  );
}

export function stepLogoCropZoom(zoom: number, delta: number): number {
  return clampLogoCropZoom(zoom + delta);
}

export function normalizeRotationDegrees(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let normalized = deg % 360;
  if (normalized > 180) normalized -= 360;
  if (normalized <= -180) normalized += 360;
  if (Object.is(normalized, -0)) return 0;
  return Math.round(normalized * 10) / 10;
}

export function rotateLogoBy90(currentDeg: number, direction: -1 | 1): number {
  return normalizeRotationDegrees(currentDeg + direction * 90);
}

export function clampLogoPanOffset(value: number, maxAbs = MAX_PAN_OFFSET_PX): number {
  if (!Number.isFinite(value)) return 0;
  const limit = Math.max(10, Math.abs(maxAbs));
  return Math.max(-limit, Math.min(limit, value));
}

export function clampLogoCropRect(
  rect: LogoCropRect,
  mode: LogoCropMode,
  stageAspect = 1
): LogoCropRect {
  const safeAspect = Number.isFinite(stageAspect) && stageAspect > 0 ? stageAspect : 1;
  const minW = MIN_CROP_RECT_FRACTION;
  const minH = mode === 'square' ? minW * safeAspect : MIN_CROP_RECT_FRACTION;

  let width = Math.max(minW, Math.min(1, Number.isFinite(rect.width) ? rect.width : 0.84));
  let height = Math.max(minH, Math.min(1, Number.isFinite(rect.height) ? rect.height : 0.84));

  if (mode === 'square') {
    const targetSideFromW = width * safeAspect;
    if (targetSideFromW <= 1) {
      height = targetSideFromW;
    } else {
      height = 1;
      width = 1 / safeAspect;
    }
  }

  let x = Number.isFinite(rect.x) ? rect.x : 0;
  let y = Number.isFinite(rect.y) ? rect.y : 0;
  x = Math.max(0, Math.min(1 - width, x));
  y = Math.max(0, Math.min(1 - height, y));

  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    width: Number(width.toFixed(4)),
    height: Number(height.toFixed(4)),
  };
}

export function applyLogoCropMode(
  currentRect: LogoCropRect,
  nextMode: LogoCropMode,
  stageAspect = 1
): LogoCropRect {
  const safeAspect = Number.isFinite(stageAspect) && stageAspect > 0 ? stageAspect : 1;
  if (nextMode === 'free') {
    return clampLogoCropRect(currentRect, 'free', safeAspect);
  }
  const cx = currentRect.x + currentRect.width / 2;
  const cy = currentRect.y + currentRect.height / 2;
  const curNormW = Math.max(MIN_CROP_RECT_FRACTION, currentRect.width);
  const curNormH = Math.max(MIN_CROP_RECT_FRACTION, currentRect.height);
  const sideRelToHeight = Math.min(curNormH, curNormW * safeAspect);
  const w = Math.max(MIN_CROP_RECT_FRACTION, Math.min(1, sideRelToHeight / safeAspect));
  const h = Math.max(MIN_CROP_RECT_FRACTION, Math.min(1, w * safeAspect));
  return clampLogoCropRect(
    {
      x: cx - w / 2,
      y: cy - h / 2,
      width: w,
      height: h,
    },
    'square',
    safeAspect
  );
}

export function computeCropExportDimensions(
  cropPixelWidth: number,
  cropPixelHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  minLongEdge = 512,
  maxLongEdge = 1024
): { width: number; height: number } {
  const safeCW = Math.max(16, cropPixelWidth);
  const safeCH = Math.max(16, cropPixelHeight);
  const aspect = safeCW / safeCH;
  const sourceEstimate = Math.max(
    safeCW,
    safeCH,
    Math.min(maxLongEdge, Math.max(naturalWidth || 0, naturalHeight || 0))
  );
  const targetLongEdge = Math.max(minLongEdge, Math.min(maxLongEdge, Math.round(sourceEstimate)));

  if (aspect >= 1) {
    const width = targetLongEdge;
    const height = Math.max(64, Math.round(targetLongEdge / aspect));
    return { width, height };
  }
  const height = targetLongEdge;
  const width = Math.max(64, Math.round(targetLongEdge * aspect));
  return { width, height };
}

export function buildCroppedLogoFileName(originalName: string): string {
  const cleanBase =
    String(originalName || 'logo')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'studio_logo';
  return `${cleanBase}_cropped.png`;
}

/**
 * Renders the exact visible crop region from an HTMLImageElement onto a high-resolution
 * canvas (with imageSmoothingQuality = 'high') preserving PNG crispness & transparency.
 */
export async function renderCroppedLogoToFile(params: {
  image: HTMLImageElement;
  transform: LogoCropTransform;
  stageWidth: number;
  stageHeight: number;
  originalFileName: string;
}): Promise<{ file: File; dataUrl: string; width: number; height: number }> {
  const { image, transform, stageWidth, stageHeight, originalFileName } = params;
  const safeStageW = Math.max(120, stageWidth);
  const safeStageH = Math.max(120, stageHeight);
  const naturalW = Math.max(1, image.naturalWidth || image.width || 512);
  const naturalH = Math.max(1, image.naturalHeight || image.height || 512);

  // Base contain fit of image inside stage (matches CSS object-contain display on stage)
  const fitScale = Math.min(safeStageW / naturalW, safeStageH / naturalH);
  const drawW = naturalW * fitScale;
  const drawH = naturalH * fitScale;

  const cropPxX = transform.cropRect.x * safeStageW;
  const cropPxY = transform.cropRect.y * safeStageH;
  const cropPxW = Math.max(12, transform.cropRect.width * safeStageW);
  const cropPxH = Math.max(12, transform.cropRect.height * safeStageH);

  const exportDims = computeCropExportDimensions(
    cropPxW,
    cropPxH,
    naturalW,
    naturalH,
    512,
    1024
  );

  const canvas = document.createElement('canvas');
  canvas.width = exportDims.width;
  canvas.height = exportDims.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image crop canvas.');
  }

  ctx.clearRect(0, 0, exportDims.width, exportDims.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const scaleToExportX = exportDims.width / cropPxW;
  const scaleToExportY = exportDims.height / cropPxH;

  // Map stage coordinate system directly into export canvas so WYSIWYG === 100%
  ctx.save();
  ctx.scale(scaleToExportX, scaleToExportY);
  ctx.translate(-cropPxX, -cropPxY);

  // Center of stage + user pan offset
  ctx.translate(safeStageW / 2 + transform.offsetX, safeStageH / 2 + transform.offsetY);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.zoom, transform.zoom);
  ctx.drawImage(image, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('Failed to export cropped logo image.'));
        }
      },
      'image/png',
      1
    );
  });

  const file = new File([blob], buildCroppedLogoFileName(originalFileName), {
    type: 'image/png',
    lastModified: Date.now(),
  });

  return {
    file,
    dataUrl: canvas.toDataURL('image/png'),
    width: exportDims.width,
    height: exportDims.height,
  };
}
