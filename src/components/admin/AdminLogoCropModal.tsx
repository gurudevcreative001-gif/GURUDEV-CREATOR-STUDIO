import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Crop,
  Maximize2,
  Move,
  RotateCcw,
  RotateCw,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  LOGO_CROP_ZOOM_STEP,
  MAX_LOGO_CROP_ZOOM,
  MIN_CROP_RECT_FRACTION,
  MIN_LOGO_CROP_ZOOM,
  type LogoCropMode,
  type LogoCropRect,
  type LogoCropTransform,
  applyLogoCropMode,
  clampLogoCropRect,
  clampLogoPanOffset,
  createDefaultLogoCropTransform,
  normalizeRotationDegrees,
  renderCroppedLogoToFile,
  rotateLogoBy90,
  stepLogoCropZoom,
} from '../../utils/logoCropUtils';
import { BouncingDots } from '../Loaders';

export interface AdminLogoCropModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  file?: File | null;
  previewUrl?: string;
  defaultMode?: LogoCropMode;
  defaultCirclePreview?: boolean;
  uploading?: boolean;
  progressPercent?: number;
  error?: string | null;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void | Promise<void>;
}

type HandleCorner = 'nw' | 'ne' | 'sw' | 'se';

type DragSession =
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      startOffsetX: number;
      startOffsetY: number;
    }
  | {
      kind: 'resize';
      corner: HandleCorner;
      startClientX: number;
      startClientY: number;
      startRect: LogoCropRect;
      stageWidth: number;
      stageHeight: number;
    };

export const AdminLogoCropModal: React.FC<AdminLogoCropModalProps> = ({
  open,
  title,
  subtitle = 'Adjust crop, zoom, rotation, and inspect the live preview before saving.',
  file,
  previewUrl,
  defaultMode = 'square',
  defaultCirclePreview = false,
  uploading = false,
  progressPercent = 0,
  error,
  confirmLabel = 'Confirm Crop',
  onCancel,
  onConfirm,
}) => {
  const [transform, setTransform] = useState<LogoCropTransform>(() =>
    createDefaultLogoCropTransform(defaultMode, defaultCirclePreview, 1)
  );
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [livePreviewUrl, setLivePreviewUrl] = useState<string>('');
  const [liveDims, setLiveDims] = useState<{ width: number; height: number } | null>(null);
  const [exporting, setExporting] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);

  const resolvedUrl = previewUrl || '';

  // Reset state whenever modal opens with a new file/URL
  useEffect(() => {
    if (!open) return;
    setTransform(createDefaultLogoCropTransform(defaultMode, defaultCirclePreview, 1));
    setImageLoaded(false);
    setImageError(null);
    setLivePreviewUrl('');
    setLiveDims(null);
    setExporting(false);
  }, [open, resolvedUrl, file, defaultMode, defaultCirclePreview]);

  // Escape key closes when not busy
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading && !exporting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, uploading, exporting, onCancel]);

  // Update live preview snapshot whenever transform or loaded image changes
  const refreshLivePreview = useCallback(async () => {
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!open || !imageLoaded || !img || !stage) return;
    const stageRect = stage.getBoundingClientRect();
    const w = Math.max(120, stageRect.width || 320);
    const h = Math.max(120, stageRect.height || 320);

    try {
      const rendered = await renderCroppedLogoToFile({
        image: img,
        transform,
        stageWidth: w,
        stageHeight: h,
        originalFileName: file?.name || 'logo.png',
      });
      setLivePreviewUrl(rendered.dataUrl);
      setLiveDims({ width: rendered.width, height: rendered.height });
    } catch {
      // Keep previous preview if transient
    }
  }, [open, imageLoaded, transform, file?.name]);

  useEffect(() => {
    if (!open || !imageLoaded) return;
    const timer = window.setTimeout(() => {
      void refreshLivePreview();
    }, 45);
    return () => window.clearTimeout(timer);
  }, [open, imageLoaded, refreshLivePreview]);

  // Global pointer listeners during pan/resize drag
  useEffect(() => {
    if (!open) return;

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      if (session.kind === 'pan') {
        const dx = e.clientX - session.startClientX;
        const dy = e.clientY - session.startClientY;
        setTransform((prev) => ({
          ...prev,
          offsetX: clampLogoPanOffset(session.startOffsetX + dx, 360),
          offsetY: clampLogoPanOffset(session.startOffsetY + dy, 360),
        }));
      } else if (session.kind === 'resize') {
        const dx = (e.clientX - session.startClientX) / Math.max(120, session.stageWidth);
        const dy = (e.clientY - session.startClientY) / Math.max(120, session.stageHeight);
        const stageAspect = session.stageWidth / Math.max(1, session.stageHeight);
        const { startRect, corner } = session;

        setTransform((prev) => {
          let left = startRect.x;
          let top = startRect.y;
          let right = startRect.x + startRect.width;
          let bottom = startRect.y + startRect.height;

          if (corner === 'nw' || corner === 'sw') {
            left = Math.max(0, Math.min(right - MIN_CROP_RECT_FRACTION, startRect.x + dx));
          }
          if (corner === 'ne' || corner === 'se') {
            right = Math.min(1, Math.max(left + MIN_CROP_RECT_FRACTION, startRect.x + startRect.width + dx));
          }
          if (corner === 'nw' || corner === 'ne') {
            top = Math.max(0, Math.min(bottom - MIN_CROP_RECT_FRACTION, startRect.y + dy));
          }
          if (corner === 'sw' || corner === 'se') {
            bottom = Math.min(1, Math.max(top + MIN_CROP_RECT_FRACTION, startRect.y + startRect.height + dy));
          }

          if (prev.mode === 'square') {
            const rawW = right - left;
            const rawH = bottom - top;
            const side = Math.max(
              MIN_CROP_RECT_FRACTION,
              Math.min(rawW, rawH / stageAspect)
            );
            const hFromSide = side * stageAspect;
            if (corner === 'nw') {
              left = right - side;
              top = bottom - hFromSide;
            } else if (corner === 'ne') {
              right = left + side;
              top = bottom - hFromSide;
            } else if (corner === 'sw') {
              left = right - side;
              bottom = top + hFromSide;
            } else {
              right = left + side;
              bottom = top + hFromSide;
            }
          }

          const nextRect = clampLogoCropRect(
            {
              x: left,
              y: top,
              width: right - left,
              height: bottom - top,
            },
            prev.mode,
            stageAspect
          );
          return { ...prev, cropRect: nextRect };
        });
      }
    };

    const handlePointerUp = () => {
      dragSessionRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [open]);

  if (!open) return null;

  const isBusy = uploading || exporting;

  const handleSelectMode = (mode: LogoCropMode) => {
    if (isBusy) return;
    const stageRect = stageRef.current?.getBoundingClientRect();
    const aspect =
      stageRect && stageRect.height > 0 ? stageRect.width / stageRect.height : 1;
    setTransform((prev) => ({
      ...prev,
      mode,
      cropRect: applyLogoCropMode(prev.cropRect, mode, aspect),
    }));
  };

  const handleReset = () => {
    if (isBusy) return;
    const stageRect = stageRef.current?.getBoundingClientRect();
    const aspect =
      stageRect && stageRect.height > 0 ? stageRect.width / stageRect.height : 1;
    setTransform((prev) =>
      createDefaultLogoCropTransform(prev.mode, prev.circlePreview, aspect)
    );
  };

  const handleConfirmClick = async () => {
    if (isBusy) return;
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!img || !stage || !imageLoaded) {
      setImageError('Please wait for the selected image to finish loading.');
      return;
    }

    setExporting(true);
    setImageError(null);
    try {
      const rect = stage.getBoundingClientRect();
      const rendered = await renderCroppedLogoToFile({
        image: img,
        transform,
        stageWidth: Math.max(120, rect.width || 320),
        stageHeight: Math.max(120, rect.height || 320),
        originalFileName: file?.name || 'logo.png',
      });
      await onConfirm(rendered.file);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Could not crop image.');
    } finally {
      setExporting(false);
    }
  };

  const startPanDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isBusy) return;
    e.preventDefault();
    dragSessionRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: transform.offsetX,
      startOffsetY: transform.offsetY,
    };
  };

  const startCornerResize = (corner: HandleCorner, e: React.PointerEvent<HTMLButtonElement>) => {
    if (isBusy) return;
    e.stopPropagation();
    e.preventDefault();
    const stageRect = stageRef.current?.getBoundingClientRect();
    dragSessionRef.current = {
      kind: 'resize',
      corner,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: { ...transform.cropRect },
      stageWidth: Math.max(120, stageRect?.width || 320),
      stageHeight: Math.max(120, stageRect?.height || 320),
    };
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isBusy) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setTransform((prev) => ({
      ...prev,
      zoom: stepLogoCropZoom(prev.zoom, delta),
    }));
  };

  const displayError = error || imageError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-logo-crop-title"
      data-testid="admin-logo-crop-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-[100] bg-[#0B1222]/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl border border-[#ACC0ED] overflow-hidden my-auto max-h-[95vh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#121B30] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#2563EB]/30 border border-[#60A5FA]/40 inline-flex items-center justify-center shrink-0">
              <Crop className="w-4 h-4 text-[#93C5FD]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3
                id="admin-logo-crop-title"
                className="font-display font-bold text-sm sm:text-base truncate"
              >
                {title}
              </h3>
              <p className="text-[11px] text-[#ACC0ED] truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Close crop editor"
            data-testid="logo-crop-close-btn"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-45 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-5 items-start">
          {/* Left: Interactive Crop Stage */}
          <div className="space-y-3">
            <div
              ref={stageRef}
              onPointerDown={startPanDrag}
              onWheel={handleWheelZoom}
              data-testid="logo-crop-stage"
              style={{ touchAction: 'none' }}
              className="relative w-full aspect-square max-h-[340px] sm:max-h-[390px] mx-auto rounded-2xl overflow-hidden border-2 border-[#4975B9]/40 select-none cursor-grab active:cursor-grabbing bg-[repeating-conic-gradient(#F1F5F9_0%_25%,#FFFFFF_0%_50%)] bg-[length:18px_18px]"
            >
              {resolvedUrl ? (
                <img
                  ref={imgRef}
                  src={resolvedUrl}
                  alt="Logo being cropped"
                  draggable={false}
                  onLoad={() => {
                    setImageLoaded(true);
                    setImageError(null);
                  }}
                  onError={() => {
                    setImageLoaded(false);
                    setImageError('Could not load selected image for cropping.');
                  }}
                  style={{
                    transform: `translate(${transform.offsetX}px, ${transform.offsetY}px) rotate(${transform.rotation}deg) scale(${transform.zoom})`,
                    transformOrigin: 'center center',
                  }}
                  className="w-full h-full object-contain pointer-events-none select-none transition-none"
                />
              ) : null}

              {/* Crop Selection Box Overlay */}
              <div
                data-testid="logo-crop-frame"
                style={{
                  left: `${transform.cropRect.x * 100}%`,
                  top: `${transform.cropRect.y * 100}%`,
                  width: `${transform.cropRect.width * 100}%`,
                  height: `${transform.cropRect.height * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(11, 18, 34, 0.58)',
                }}
                className="absolute border-2 border-white pointer-events-none"
              >
                {/* Gridlines */}
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-35">
                  <span className="border-r border-b border-white/70" />
                  <span className="border-r border-b border-white/70" />
                  <span className="border-b border-white/70" />
                  <span className="border-r border-b border-white/70" />
                  <span className="border-r border-b border-white/70" />
                  <span className="border-b border-white/70" />
                  <span className="border-r border-white/70" />
                  <span className="border-r border-white/70" />
                  <span />
                </div>

                {/* Circle Guide Overlay when Circle Preview active */}
                {transform.circlePreview && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full border-2 border-dashed border-[#60A5FA] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.45)] pointer-events-none"
                  />
                )}

                {/* Corner Resize Handles (Interactive touch targets) */}
                {(
                  [
                    { key: 'nw', pos: '-top-2.5 -left-2.5 cursor-nwse-resize', label: 'Resize top left crop handle' },
                    { key: 'ne', pos: '-top-2.5 -right-2.5 cursor-nesw-resize', label: 'Resize top right crop handle' },
                    { key: 'sw', pos: '-bottom-2.5 -left-2.5 cursor-nesw-resize', label: 'Resize bottom left crop handle' },
                    { key: 'se', pos: '-bottom-2.5 -right-2.5 cursor-nwse-resize', label: 'Resize bottom right crop handle' },
                  ] as const
                ).map((h) => (
                  <button
                    key={h.key}
                    type="button"
                    aria-label={h.label}
                    data-testid={`logo-crop-handle-${h.key}`}
                    onPointerDown={(e) => startCornerResize(h.key, e)}
                    style={{ touchAction: 'none' }}
                    className={`pointer-events-auto absolute ${h.pos} w-6 h-6 rounded-full bg-[#2563EB] border-2 border-white shadow-md hover:scale-110 transition-transform flex items-center justify-center`}
                  />
                ))}
              </div>
            </div>

            <p className="text-[11px] font-semibold text-[#121B30]/70 text-center flex items-center justify-center gap-1.5">
              <Move className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
              <span>Drag image to move · Drag corner dots to resize crop · Scroll/pinch slider to zoom</span>
            </p>
          </div>

          {/* Right: Tools & Live Preview */}
          <div className="space-y-4">
            {/* Crop Mode Selector */}
            <div className="rounded-2xl bg-[#F4F7FD] border border-[#ACC0ED]/70 p-3 space-y-2">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#4975B9]">
                Crop Mode &amp; Preview Shape
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  data-testid="logo-crop-mode-free"
                  onClick={() => handleSelectMode('free')}
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    transform.mode === 'free'
                      ? 'bg-[#121B30] text-white border-[#121B30]'
                      : 'bg-white text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9]'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Free Crop</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  data-testid="logo-crop-mode-square"
                  onClick={() => handleSelectMode('square')}
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    transform.mode === 'square'
                      ? 'bg-[#121B30] text-white border-[#121B30]'
                      : 'bg-white text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9]'
                  }`}
                >
                  <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Square (1:1)</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  aria-pressed={transform.circlePreview}
                  data-testid="logo-crop-circle-toggle"
                  onClick={() =>
                    setTransform((prev) => ({
                      ...prev,
                      circlePreview: !prev.circlePreview,
                    }))
                  }
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    transform.circlePreview
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-white text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9]'
                  }`}
                >
                  <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Circle</span>
                </button>
              </div>
            </div>

            {/* Zoom Controls */}
            <div className="rounded-2xl bg-[#F4F7FD] border border-[#ACC0ED]/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#121B30]">
                <span className="uppercase tracking-wider text-[11px] text-[#4975B9]">
                  Zoom In / Zoom Out
                </span>
                <span className="font-mono-tabular text-[#121B30]" data-testid="logo-crop-zoom-value">
                  {Math.round(transform.zoom * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy || transform.zoom <= MIN_LOGO_CROP_ZOOM}
                  onClick={() =>
                    setTransform((prev) => ({
                      ...prev,
                      zoom: stepLogoCropZoom(prev.zoom, -LOGO_CROP_ZOOM_STEP),
                    }))
                  }
                  aria-label="Zoom out"
                  data-testid="logo-crop-zoom-out"
                  className="w-10 h-10 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-[#121B30] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 shrink-0"
                >
                  <ZoomOut className="w-4 h-4" aria-hidden="true" />
                </button>

                <input
                  type="range"
                  min={MIN_LOGO_CROP_ZOOM}
                  max={MAX_LOGO_CROP_ZOOM}
                  step={0.02}
                  disabled={isBusy}
                  value={transform.zoom}
                  aria-label="Zoom slider"
                  data-testid="logo-crop-zoom-slider"
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setTransform((prev) => ({
                      ...prev,
                      zoom: stepLogoCropZoom(next, 0),
                    }));
                  }}
                  className="flex-1 accent-[#2563EB] cursor-pointer h-2"
                />

                <button
                  type="button"
                  disabled={isBusy || transform.zoom >= MAX_LOGO_CROP_ZOOM}
                  onClick={() =>
                    setTransform((prev) => ({
                      ...prev,
                      zoom: stepLogoCropZoom(prev.zoom, LOGO_CROP_ZOOM_STEP),
                    }))
                  }
                  aria-label="Zoom in"
                  data-testid="logo-crop-zoom-in"
                  className="w-10 h-10 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-[#121B30] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 shrink-0"
                >
                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Rotate & Reset Controls */}
            <div className="rounded-2xl bg-[#F4F7FD] border border-[#ACC0ED]/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#121B30]">
                <span className="uppercase tracking-wider text-[11px] text-[#4975B9]">
                  Rotate &amp; Reset
                </span>
                <span className="font-mono-tabular text-[#121B30]" data-testid="logo-crop-rotation-value">
                  {transform.rotation}°
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    setTransform((prev) => ({
                      ...prev,
                      rotation: rotateLogoBy90(prev.rotation, -1),
                    }))
                  }
                  data-testid="logo-crop-rotate-left"
                  className="min-h-[40px] px-2.5 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-[#121B30] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                  <span>-90°</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    setTransform((prev) => ({
                      ...prev,
                      rotation: rotateLogoBy90(prev.rotation, 1),
                    }))
                  }
                  data-testid="logo-crop-rotate-right"
                  className="min-h-[40px] px-2.5 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-[#121B30] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                  <span>+90°</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleReset}
                  data-testid="logo-crop-reset-btn"
                  className="min-h-[40px] px-2.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                disabled={isBusy}
                value={transform.rotation}
                aria-label="Fine rotation angle"
                onChange={(e) => {
                  const next = normalizeRotationDegrees(Number(e.target.value));
                  setTransform((prev) => ({ ...prev, rotation: next }));
                }}
                className="w-full accent-[#2563EB] cursor-pointer h-1.5"
              />
            </div>

            {/* Live Output Preview (Square + Circle Header Preview) */}
            <div className="rounded-2xl bg-[#EEF3FC] border border-[#ACC0ED] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#121B30]">
                  Cropped Preview
                </span>
                {liveDims && (
                  <span className="text-[10px] font-mono-tabular font-bold text-[#4975B9]">
                    {liveDims.width} × {liveDims.height} px · High Quality PNG
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="flex flex-col items-center gap-1">
                  <div className="w-16 h-16 rounded-xl bg-white border border-[#ACC0ED] p-1 shadow-xs flex items-center justify-center overflow-hidden">
                    {livePreviewUrl ? (
                      <img
                        src={livePreviewUrl}
                        alt="Cropped logo square preview"
                        data-testid="logo-crop-preview-square"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400">Loading...</span>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-[#121B30]/75">Cropped</span>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <div className="w-16 h-16 rounded-full bg-[#121B30] border-2 border-[#4975B9] p-1 shadow-sm flex items-center justify-center overflow-hidden">
                    {livePreviewUrl ? (
                      <img
                        src={livePreviewUrl}
                        alt="Cropped logo circle preview"
                        data-testid="logo-crop-preview-circle"
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-300">...</span>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-[#121B30]/75">Circle Preview</span>
                </div>

                <p className="text-[11px] text-[#121B30]/75 leading-snug flex-1">
                  Existing logo stays unchanged until you tap <strong>{confirmLabel}</strong>.
                </p>
              </div>
            </div>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-[#4975B9]">
                  <span>Uploading cropped high-res logo...</span>
                  <span className="font-mono-tabular">{progressPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#ACC0ED]/35 overflow-hidden border border-[#ACC0ED]">
                  <div
                    className="h-full bg-gradient-to-r from-[#121B30] to-[#2563EB] transition-all duration-150"
                    style={{ width: `${Math.max(8, progressPercent)}%` }}
                  />
                </div>
              </div>
            )}

            {displayError && (
              <p
                role="alert"
                className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"
              >
                {displayError}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#F4F7FD] border-t border-[#ACC0ED]/60 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            data-testid="logo-crop-cancel-btn"
            className="gd-glow-btn-blue px-4 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isBusy || !imageLoaded}
            onClick={() => void handleConfirmClick()}
            data-testid="logo-crop-confirm-btn"
            className="gd-glow-btn-royal px-5 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
          >
            {isBusy ? (
              <>
                <BouncingDots size="xs" variant="white" />
                <span>{uploading ? `Saving ${progressPercent}%` : 'Cropping...'}</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>{confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
