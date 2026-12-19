import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crop,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Lock,
  Move,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { LogoPositionPreset, ServiceItem, SiteSettings } from '../types/design';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  EDITOR_CANVAS_PRESETS,
  FULL_CROP_RECT,
  alignLayerHorizontalCenter,
  alignLayerVerticalCenter,
  applyCropToLayer,
  clampCropRect,
  computePinchZoomScale,
  computePresetCoordinates,
  createLayerFromDimensions,
  getEffectiveCroppedAspectRatio,
  normalizeLogoEditorSettings,
  normalizeRotationDeg,
  nudgeLayerPosition,
  pushEditorHistory,
  reorderLogoLayers,
  resizeLayerWithAspectLock,
  stepRedoHistory,
  stepUndoHistory,
  validateEditorImageFile,
  type CanvasSnapshot,
  type EditorBackgroundMode,
  type LogoCropRect,
  type LogoLayer,
} from '../utils/logoEditorUtils';

export interface LogoImageEditorModalProps {
  isOpen: boolean;
  settings: SiteSettings;
  contextService?: ServiceItem | null;
  contextCategoryName?: string;
  initialBackgroundUrl?: string;
  applyButtonLabel?: string;
  onClose: () => void;
  onApplyImage?: (file: File, previewDataUrl: string, service?: ServiceItem | null) => void;
}

type EditorTabId = 'upload' | 'position' | 'size' | 'crop' | 'background';

const SOLID_BG_SWATCHES = [
  '#FFFFFF',
  '#000000',
  '#004D4D',
  '#007E7A',
  '#00B3A6',
  '#34DCC7',
  '#F43F5E',
  '#F59E0B',
];

const CHECKERBOARD_BG_STYLE: React.CSSProperties = {
  backgroundColor: '#f8fafc',
  backgroundImage:
    'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
  backgroundSize: '20px 20px',
  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
};

function getProxiedCanvasUrl(src: string): string | null {
  if (!src.startsWith('https://')) return null;
  return `/api/media/proxy?url=${encodeURIComponent(src)}`;
}

async function fetchBlobObjectUrl(url: string, mode: RequestMode): Promise<string> {
  const resp = await fetch(url, { mode });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} loading image`);
  const blob = await resp.blob();
  return URL.createObjectURL(blob);
}

function decodeImageElement(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

async function readImageDimensions(src: string): Promise<{ width: number; height: number }> {
  if (!src) throw new Error('Empty image source');
  if (src.startsWith('blob:') || src.startsWith('data:')) {
    const img = await decodeImageElement(src);
    return {
      width: img.naturalWidth || img.width || 512,
      height: img.naturalHeight || img.height || 512,
    };
  }
  try {
    const img = await decodeImageElement(src, 'anonymous');
    return {
      width: img.naturalWidth || img.width || 512,
      height: img.naturalHeight || img.height || 512,
    };
  } catch {
    const proxied = getProxiedCanvasUrl(src);
    if (!proxied) throw new Error('Could not decode selected image.');
    const img = await decodeImageElement(proxied);
    return {
      width: img.naturalWidth || img.width || 512,
      height: img.naturalHeight || img.height || 512,
    };
  }
}

async function loadDrawableImage(src: string): Promise<HTMLImageElement> {
  if (!src) throw new Error('Empty image source');
  if (src.startsWith('blob:') || src.startsWith('data:')) {
    return decodeImageElement(src);
  }

  // Try direct CORS Image -> CORS fetch -> same-origin Canvas proxy
  try {
    return await decodeImageElement(src, 'anonymous');
  } catch {
    try {
      const objectUrl = await fetchBlobObjectUrl(src, 'cors');
      try {
        return await decodeImageElement(objectUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      const proxied = getProxiedCanvasUrl(src);
      if (!proxied) throw new Error('Could not decode selected image.');
      const objectUrl = await fetchBlobObjectUrl(proxied, 'same-origin');
      try {
        return await decodeImageElement(objectUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }
}

export const LogoImageEditorModal: React.FC<LogoImageEditorModalProps> = ({
  isOpen,
  settings,
  contextService = null,
  contextCategoryName,
  initialBackgroundUrl = '',
  applyButtonLabel,
  onClose,
  onApplyImage,
}) => {
  const editorConfig = useMemo(
    () => normalizeLogoEditorSettings(settings.logoEditorSettings),
    [settings.logoEditorSettings]
  );

  const initialBgResolved = resolveAssetUrl(initialBackgroundUrl);
  const initialSnapshot: CanvasSnapshot = useMemo(
    () => ({
      layers: [],
      activeLayerId: null,
      bgMode: initialBgResolved
        ? 'image'
        : editorConfig.defaultTransparentBg
          ? 'transparent'
          : 'solid',
      bgColor: '#FFFFFF',
      bgImageUrl: initialBgResolved || '',
      canvasWidth: 1080,
      canvasHeight: 1080,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isOpen]
  );

  const [layers, setLayers] = useState<LogoLayer[]>(initialSnapshot.layers);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(initialSnapshot.activeLayerId);
  const [bgMode, setBgMode] = useState<EditorBackgroundMode>(initialSnapshot.bgMode);
  const [bgColor, setBgColor] = useState<string>(initialSnapshot.bgColor);
  const [bgImageUrl, setBgImageUrl] = useState<string>(initialSnapshot.bgImageUrl);
  const [bgImageNaturalSize, setBgImageNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(initialSnapshot.canvasWidth);
  const [canvasHeight, setCanvasHeight] = useState<number>(initialSnapshot.canvasHeight);

  const [historyState, setHistoryState] = useState<{
    history: CanvasSnapshot[];
    index: number;
  }>({
    history: [initialSnapshot],
    index: 0,
  });

  const [activeTab, setActiveTab] = useState<EditorTabId>('upload');
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [isCropMode, setIsCropMode] = useState<boolean>(false);
  const [draftCrop, setDraftCrop] = useState<LogoCropRect>({ ...FULL_CROP_RECT });

  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorStatus, setEditorStatus] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    open: boolean;
    dataUrl: string;
    mime: 'image/png' | 'image/jpeg';
    width: number;
    height: number;
  } | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const defaultSeededRef = useRef<boolean>(false);

  // Drag state
  const dragStateRef = useRef<{
    layerId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startXPercent: number;
    startYPercent: number;
    moved: boolean;
  } | null>(null);

  // Pinch-zoom touch state
  const pinchStateRef = useRef<{
    initialDistance: number;
    initialZoom: number;
  } | null>(null);

  const latestSnapshotRef = useRef<CanvasSnapshot>(initialSnapshot);
  latestSnapshotRef.current = {
    layers,
    activeLayerId,
    bgMode,
    bgColor,
    bgImageUrl,
    canvasWidth,
    canvasHeight,
  };

  const historyRef = useRef(historyState);
  historyRef.current = historyState;

  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) || null,
    [layers, activeLayerId]
  );

  // Reset editor cleanly each time modal opens
  useEffect(() => {
    if (!isOpen) return;
    defaultSeededRef.current = false;
    setLayers([]);
    setActiveLayerId(null);
    const nextBgMode: EditorBackgroundMode = initialBgResolved
      ? 'image'
      : editorConfig.defaultTransparentBg
        ? 'transparent'
        : 'solid';
    setBgMode(nextBgMode);
    setBgColor('#FFFFFF');
    setBgImageUrl(initialBgResolved || '');
    setBgImageNaturalSize(null);
    setCanvasWidth(1080);
    setCanvasHeight(1080);
    setZoomScale(1);
    setIsCropMode(false);
    setPreviewState(null);
    setEditorError(null);
    setEditorStatus(null);
    setSavedNotice(null);
    setActiveTab('upload');

    const freshSnap: CanvasSnapshot = {
      layers: [],
      activeLayerId: null,
      bgMode: nextBgMode,
      bgColor: '#FFFFFF',
      bgImageUrl: initialBgResolved || '',
      canvasWidth: 1080,
      canvasHeight: 1080,
    };
    setHistoryState({ history: [freshSnap], index: 0 });

    if (initialBgResolved) {
      let active = true;
      void readImageDimensions(initialBgResolved)
        .then((dims) => {
          if (!active) return;
          setBgImageNaturalSize(dims);
        })
        .catch(() => {
          if (!active) return;
          setBgImageUrl('');
          setBgMode(editorConfig.defaultTransparentBg ? 'transparent' : 'solid');
        });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [isOpen, initialBgResolved, editorConfig.defaultTransparentBg]);

  // Revoke object URLs on unmount/close
  useEffect(() => {
    if (isOpen) return undefined;
    const urls = objectUrlsRef.current.splice(0, objectUrlsRef.current.length);
    urls.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Ignore revoke failure
      }
    });
    return undefined;
  }, [isOpen]);

  // Keyboard shortcuts (Escape / Undo / Redo)
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewState?.open) {
          setPreviewState(null);
        } else if (isCropMode) {
          setIsCropMode(false);
        } else {
          onClose();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, previewState?.open, isCropMode, onClose]);

  const commitSnapshot = useCallback((next: CanvasSnapshot) => {
    setLayers(next.layers);
    setActiveLayerId(next.activeLayerId);
    setBgMode(next.bgMode);
    setBgColor(next.bgColor);
    setBgImageUrl(next.bgImageUrl);
    setCanvasWidth(next.canvasWidth);
    setCanvasHeight(next.canvasHeight);

    setHistoryState((prev) => {
      const pushed = pushEditorHistory(prev.history, prev.index, next);
      return { history: pushed.history, index: pushed.currentIndex };
    });
  }, []);

  const applySnapshotFromHistory = useCallback((snap: CanvasSnapshot) => {
    setLayers(snap.layers);
    setActiveLayerId(snap.activeLayerId);
    setBgMode(snap.bgMode);
    setBgColor(snap.bgColor);
    setBgImageUrl(snap.bgImageUrl);
    setCanvasWidth(snap.canvasWidth);
    setCanvasHeight(snap.canvasHeight);
    setIsCropMode(false);
  }, []);

  const handleUndo = useCallback(() => {
    const res = stepUndoHistory(historyRef.current.history, historyRef.current.index);
    if (!res.snapshot) return;
    setHistoryState((prev) => ({ ...prev, index: res.nextIndex }));
    applySnapshotFromHistory(res.snapshot);
    setEditorStatus('Undid last change');
  }, [applySnapshotFromHistory]);

  const handleRedo = useCallback(() => {
    const res = stepRedoHistory(historyRef.current.history, historyRef.current.index);
    if (!res.snapshot) return;
    setHistoryState((prev) => ({ ...prev, index: res.nextIndex }));
    applySnapshotFromHistory(res.snapshot);
    setEditorStatus('Redid change');
  }, [applySnapshotFromHistory]);

  const canUndo = historyState.index > 0;
  const canRedo = historyState.index < historyState.history.length - 1;

  // Auto-load Admin's default logo once when editor opens if configured and no layers exist yet
  useEffect(() => {
    if (!isOpen || defaultSeededRef.current) return;
    defaultSeededRef.current = true;
    const defaultLogoSrc = resolveAssetUrl(editorConfig.defaultLogoUrl);
    if (!defaultLogoSrc) return;

    let active = true;
    void readImageDimensions(defaultLogoSrc)
      .then((dims) => {
        if (!active) return;
        setLayers((existing) => {
          if (existing.length > 0) return existing;
          const layer = createLayerFromDimensions({
            id: `logo_default_${Date.now()}`,
            name: 'Studio Default Logo',
            src: defaultLogoSrc,
            naturalWidth: dims.width,
            naturalHeight: dims.height,
            canvasWidth: latestSnapshotRef.current.canvasWidth,
            canvasHeight: latestSnapshotRef.current.canvasHeight,
            sizePercent: editorConfig.defaultSizePercent,
            position: editorConfig.defaultPosition,
          });
          const nextSnap: CanvasSnapshot = {
            ...latestSnapshotRef.current,
            layers: [layer],
            activeLayerId: layer.id,
          };
          setActiveLayerId(layer.id);
          setHistoryState({ history: [nextSnap], index: 0 });
          return [layer];
        });
      })
      .catch(() => {
        // Ignore if studio default logo cannot be preloaded
      });

    return () => {
      active = false;
    };
  }, [isOpen, editorConfig]);

  const addLogoFiles = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (!fileList) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setEditorError(null);
      setEditorStatus(null);

      const currentSnap = latestSnapshotRef.current;
      if (!editorConfig.allowMultipleLogos && currentSnap.layers.length >= 1 && files.length > 0) {
        // Replace single logo when multiple logos are disabled by admin
        files.splice(1);
      }

      const addedLayers: LogoLayer[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const validationErr = validateEditorImageFile(file);
        if (validationErr) {
          setEditorError(validationErr);
          continue;
        }
        const blobUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(blobUrl);
        try {
          const dims = await readImageDimensions(blobUrl);
          const newLayer = createLayerFromDimensions({
            id: `logo_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            name: file.name.replace(/\.[^/.]+$/, '') || `Logo ${currentSnap.layers.length + addedLayers.length + 1}`,
            src: blobUrl,
            naturalWidth: dims.width,
            naturalHeight: dims.height,
            canvasWidth: currentSnap.canvasWidth,
            canvasHeight: currentSnap.canvasHeight,
            sizePercent: editorConfig.defaultSizePercent,
            position: editorConfig.defaultPosition,
            stackOffsetIndex: editorConfig.allowMultipleLogos
              ? currentSnap.layers.length + addedLayers.length
              : 0,
          });
          addedLayers.push(newLayer);
        } catch {
          setEditorError(`Could not open ${file.name}. Please try PNG, JPG, JPEG, or WEBP.`);
        }
      }

      if (addedLayers.length === 0) return;

      const baseLayers = editorConfig.allowMultipleLogos ? currentSnap.layers : [];
      const mergedLayers = [...baseLayers, ...addedLayers];
      const lastAdded = addedLayers[addedLayers.length - 1];

      commitSnapshot({
        ...currentSnap,
        layers: mergedLayers,
        activeLayerId: lastAdded.id,
      });
      setIsCropMode(false);
      setEditorStatus(
        addedLayers.length === 1
          ? `Added "${lastAdded.name}" to canvas`
          : `Added ${addedLayers.length} logos to canvas`
      );
    },
    [commitSnapshot, editorConfig]
  );

  const handleAddDefaultLogo = async () => {
    const src = resolveAssetUrl(editorConfig.defaultLogoUrl);
    if (!src) return;
    setEditorError(null);
    try {
      const dims = await readImageDimensions(src);
      const currentSnap = latestSnapshotRef.current;
      const newLayer = createLayerFromDimensions({
        id: `logo_default_${Date.now().toString(36)}`,
        name: 'Studio Default Logo',
        src,
        naturalWidth: dims.width,
        naturalHeight: dims.height,
        canvasWidth: currentSnap.canvasWidth,
        canvasHeight: currentSnap.canvasHeight,
        sizePercent: editorConfig.defaultSizePercent,
        position: editorConfig.defaultPosition,
        stackOffsetIndex: editorConfig.allowMultipleLogos ? currentSnap.layers.length : 0,
      });
      const baseLayers = editorConfig.allowMultipleLogos ? currentSnap.layers : [];
      commitSnapshot({
        ...currentSnap,
        layers: [...baseLayers, newLayer],
        activeLayerId: newLayer.id,
      });
      setEditorStatus('Added studio default logo');
    } catch {
      setEditorError('Studio default logo could not be loaded right now.');
    }
  };

  const handleUploadBackgroundPhoto = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    const validationErr = validateEditorImageFile(file);
    if (validationErr) {
      setEditorError(validationErr);
      return;
    }
    setEditorError(null);
    const blobUrl = URL.createObjectURL(file);
    objectUrlsRef.current.push(blobUrl);
    try {
      const dims = await readImageDimensions(blobUrl);
      setBgImageNaturalSize(dims);
      const currentSnap = latestSnapshotRef.current;
      commitSnapshot({
        ...currentSnap,
        bgMode: 'image',
        bgImageUrl: blobUrl,
        canvasWidth: dims.width,
        canvasHeight: dims.height,
      });
      setEditorStatus(`Loaded design photo (${dims.width} × ${dims.height}px)`);
    } catch {
      setEditorError('Could not load background image.');
    }
  };

  const mutateActiveLayer = useCallback(
    (updater: (layer: LogoLayer) => LogoLayer, recordHistory = true) => {
      const currentSnap = latestSnapshotRef.current;
      if (!currentSnap.activeLayerId) return;
      const nextLayers = currentSnap.layers.map((l) =>
        l.id === currentSnap.activeLayerId ? updater(l) : l
      );
      if (recordHistory) {
        commitSnapshot({ ...currentSnap, layers: nextLayers });
      } else {
        setLayers(nextLayers);
      }
    },
    [commitSnapshot]
  );

  const handleStagePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    layer: LogoLayer
  ) => {
    if (isCropMode) return;
    e.stopPropagation();
    e.preventDefault();
    setActiveLayerId(layer.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture rejection
    }
    dragStateRef.current = {
      layerId: layer.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startXPercent: layer.xPercent,
      startYPercent: layer.yPercent,
      moved: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const stageEl = stageContainerRef.current;
    if (!stageEl) return;

    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;
    if (Math.abs(dxPx) > 2 || Math.abs(dyPx) > 2) {
      drag.moved = true;
    }

    const dxPercent = (dxPx / rect.width) * 100;
    const dyPercent = (dyPx / rect.height) * 100;

    // Gentle center snap within ±1.2%
    let nextX = Math.max(-25, Math.min(125, drag.startXPercent + dxPercent));
    let nextY = Math.max(-25, Math.min(125, drag.startYPercent + dyPercent));
    if (Math.abs(nextX - 50) < 1.2) nextX = 50;
    if (Math.abs(nextY - 50) < 1.2) nextY = 50;

    setLayers((prev) =>
      prev.map((l) =>
        l.id === drag.layerId
          ? { ...l, xPercent: Number(nextX.toFixed(2)), yPercent: Number(nextY.toFixed(2)) }
          : l
      )
    );
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (drag.moved) {
      commitSnapshot({
        ...latestSnapshotRef.current,
        activeLayerId: drag.layerId,
      });
    }
  };

  // Multi-touch Pinch Zoom on Viewport
  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStateRef.current = {
        initialDistance: Math.hypot(dx, dy),
        initialZoom: zoomScale,
      };
    }
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStateRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const nextZoom = computePinchZoomScale({
        initialDistance: pinchStateRef.current.initialDistance,
        currentDistance: Math.hypot(dx, dy),
        initialZoom: pinchStateRef.current.initialZoom,
      });
      setZoomScale(nextZoom);
    }
  };

  const handleStageTouchEnd = () => {
    pinchStateRef.current = null;
  };

  const handleApplyPositionPreset = (preset: LogoPositionPreset) => {
    if (!activeLayer) return;
    const coords = computePresetCoordinates({
      preset,
      layerWidth: activeLayer.widthPx,
      layerHeight: activeLayer.heightPx,
      canvasWidth,
      canvasHeight,
    });
    mutateActiveLayer((l) => ({ ...l, ...coords }), true);
  };

  const handleOpenCropMode = () => {
    if (!activeLayer) return;
    setDraftCrop({ ...activeLayer.crop });
    setIsCropMode(true);
    setActiveTab('crop');
  };

  const handleApplyCrop = () => {
    if (!activeLayer) return;
    mutateActiveLayer((l) => applyCropToLayer(l, draftCrop), true);
    setIsCropMode(false);
    setEditorStatus('Applied crop to logo');
  };

  const handleResetActiveLayer = () => {
    if (!activeLayer) return;
    mutateActiveLayer((l) => {
      const reset = createLayerFromDimensions({
        id: l.id,
        name: l.name,
        src: l.src,
        naturalWidth: l.naturalWidth,
        naturalHeight: l.naturalHeight,
        canvasWidth,
        canvasHeight,
        sizePercent: editorConfig.defaultSizePercent,
        position: editorConfig.defaultPosition,
      });
      return reset;
    }, true);
    setIsCropMode(false);
    setEditorStatus('Reset selected logo');
  };

  const handleResetAll = () => {
    const cleanMode: EditorBackgroundMode = initialBgResolved
      ? 'image'
      : editorConfig.defaultTransparentBg
        ? 'transparent'
        : 'solid';
    commitSnapshot({
      layers: [],
      activeLayerId: null,
      bgMode: cleanMode,
      bgColor: '#FFFFFF',
      bgImageUrl: initialBgResolved || '',
      canvasWidth: 1080,
      canvasHeight: 1080,
    });
    setZoomScale(1);
    setIsCropMode(false);
    setEditorStatus('Cleared editor canvas');
  };

  const renderCompositeToCanvas = async (
    targetFormat: 'image/png' | 'image/jpeg',
    options?: { includeBlob?: boolean }
  ): Promise<{ blob: Blob | null; dataUrl: string; width: number; height: number }> => {
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas rendering context unavailable.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (targetFormat === 'image/jpeg') {
      ctx.fillStyle = bgMode === 'solid' ? bgColor : '#FFFFFF';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    } else if (bgMode === 'solid') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    } else {
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    }

    if (bgMode === 'image' && bgImageUrl) {
      const bgImg = await loadDrawableImage(bgImageUrl);
      const imgAspect = (bgImg.naturalWidth || bgImg.width) / Math.max(1, bgImg.naturalHeight || bgImg.height);
      const canvasAspect = canvasWidth / Math.max(1, canvasHeight);
      let drawW = canvasWidth;
      let drawH = canvasHeight;
      let drawX = 0;
      let drawY = 0;

      if (Math.abs(imgAspect - canvasAspect) > 0.01) {
        if (imgAspect > canvasAspect) {
          drawH = canvasHeight;
          drawW = Math.round(canvasHeight * imgAspect);
          drawX = Math.round((canvasWidth - drawW) / 2);
        } else {
          drawW = canvasWidth;
          drawH = Math.round(canvasWidth / imgAspect);
          drawY = Math.round((canvasHeight - drawH) / 2);
        }
      }
      ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
    }

    for (const layer of layers) {
      if (!layer.visible) continue;
      const img = await loadDrawableImage(layer.src);
      const natW = img.naturalWidth || layer.naturalWidth;
      const natH = img.naturalHeight || layer.naturalHeight;

      const sx = Math.max(0, Math.round(layer.crop.x * natW));
      const sy = Math.max(0, Math.round(layer.crop.y * natH));
      const sw = Math.max(1, Math.min(natW - sx, Math.round(layer.crop.width * natW)));
      const sh = Math.max(1, Math.min(natH - sy, Math.round(layer.crop.height * natH)));

      const cx = (layer.xPercent / 100) * canvasWidth;
      const cy = (layer.yPercent / 100) * canvasHeight;

      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));
      ctx.translate(cx, cy);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.drawImage(
        img,
        sx,
        sy,
        sw,
        sh,
        -layer.widthPx / 2,
        -layer.heightPx / 2,
        layer.widthPx,
        layer.heightPx
      );
      ctx.restore();
    }

    const quality = targetFormat === 'image/png' ? 1 : editorConfig.exportQuality === 'ultra' ? 0.96 : 0.9;
    const dataUrl = canvas.toDataURL(targetFormat, quality);
    let blob: Blob | null = null;
    if (options?.includeBlob !== false) {
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (out) => {
            if (out) resolve(out);
            else reject(new Error('Could not generate image file.'));
          },
          targetFormat,
          quality
        );
      });
    }
    return { blob, dataUrl, width: canvasWidth, height: canvasHeight };
  };

  const hasVisibleContent =
    layers.some((l) => l.visible) ||
    (bgMode === 'image' && Boolean(bgImageUrl)) ||
    bgMode === 'solid';

  const handleOpenPreview = async () => {
    if (!hasVisibleContent) {
      setEditorError('Upload at least one logo or background photo to preview your design.');
      return;
    }
    setEditorError(null);
    setExporting(true);
    try {
      const mime: 'image/png' | 'image/jpeg' = 'image/png';
      const rendered = await renderCompositeToCanvas(mime, { includeBlob: false });
      setPreviewState({
        open: true,
        dataUrl: rendered.dataUrl,
        mime,
        width: rendered.width,
        height: rendered.height,
      });
    } catch (err) {
      setEditorError(
        err instanceof Error
          ? err.message
          : 'Could not render preview. If using an external photo, upload it directly.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadExport = async (format: 'png' | 'jpg') => {
    if (!hasVisibleContent) {
      setEditorError('Upload at least one logo or background photo before downloading.');
      return;
    }
    setEditorError(null);
    setExporting(true);
    try {
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const rendered = await renderCompositeToCanvas(mime, { includeBlob: true });
      if (!rendered.blob) throw new Error('Could not generate downloadable file.');
      const url = URL.createObjectURL(rendered.blob);
      const a = document.createElement('a');
      const slug = (contextService?.name || 'gurudev_design')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32);
      a.href = url;
      a.download = `${slug || 'gurudev_logo'}_${rendered.width}x${rendered.height}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setSavedNotice(
        `Downloaded ${format.toUpperCase()} (${rendered.width}×${rendered.height}px${format === 'png' && bgMode === 'transparent' ? ' · Transparent' : ''})`
      );
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Download failed. Please try PNG upload.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSaveAndApply = async () => {
    if (!hasVisibleContent) {
      setEditorError('Upload at least one logo or background photo before saving.');
      return;
    }
    if (!onApplyImage) {
      await handleDownloadExport('png');
      return;
    }
    setEditorError(null);
    setExporting(true);
    try {
      const rendered = await renderCompositeToCanvas('image/png', { includeBlob: true });
      if (!rendered.blob) throw new Error('Could not generate PNG image.');
      const slug = (contextService?.name || 'custom_logo')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 28);
      const file = new File(
        [rendered.blob],
        `${slug || 'logo'}_${Date.now()}.png`,
        { type: 'image/png', lastModified: Date.now() }
      );
      onApplyImage(file, rendered.dataUrl, contextService);
      setPreviewState(null);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Could not prepare image for order.'
      );
    } finally {
      setExporting(false);
    }
  };

  if (!isOpen) return null;

  const activeSizePercent = activeLayer
    ? Math.max(5, Math.min(150, Math.round((activeLayer.widthPx / Math.max(1, canvasWidth)) * 100)))
    : 24;

  const isSnapCenterX = Boolean(activeLayer && Math.abs(activeLayer.xPercent - 50) < 0.6);
  const isSnapCenterY = Boolean(activeLayer && Math.abs(activeLayer.yPercent - 50) < 0.6);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="logo-editor-title"
      data-testid="logo-image-editor-modal"
      className="fixed inset-0 z-50 bg-[#002B2B]/80 backdrop-blur-sm flex items-center justify-center p-0 sm:p-3 lg:p-4"
    >
      <div className="w-full h-full sm:h-[94vh] max-w-7xl bg-[#E8FFFB] sm:rounded-3xl border border-[#00B3A6]/45 shadow-2xl flex flex-col overflow-hidden text-[#002B2B]">
        {/* Top Studio Toolbar */}
        <header className="bg-[#004D4D] text-white px-3 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-[#00B3A6]/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#007E7A] border border-[#34DCC7]/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#A6F4EA]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="logo-editor-title"
                className="font-display font-extrabold text-sm sm:text-base leading-tight truncate"
              >
                Logo &amp; Image Editor
              </h2>
              <p className="text-[11px] text-[#A6F4EA] truncate">
                {contextService
                  ? `${contextCategoryName ? `${contextCategoryName} · ` : ''}${contextService.name}`
                  : contextCategoryName
                    ? `${contextCategoryName} Studio Canvas`
                    : `${canvasWidth} × ${canvasHeight}px · ${bgMode === 'transparent' ? 'Transparent PNG' : bgMode === 'image' ? 'Photo Mode' : 'Solid Color'}`}
              </p>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              data-testid="editor-undo-btn"
              aria-label="Undo"
              title="Undo"
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white inline-flex items-center justify-center gap-1 text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Undo2 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden md:inline">Undo</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              data-testid="editor-redo-btn"
              aria-label="Redo"
              title="Redo"
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white inline-flex items-center justify-center gap-1 text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              <Redo2 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden md:inline">Redo</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPreview}
              disabled={exporting}
              data-testid="editor-preview-btn"
              className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadExport('png')}
              disabled={exporting}
              data-testid="editor-download-png-btn"
              className="hidden sm:inline-flex min-h-[40px] px-3 rounded-xl bg-[#34DCC7] hover:bg-[#22C9B5] text-[#002B2B] items-center gap-1.5 text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>PNG</span>
            </button>

            {onApplyImage && (
              <button
                type="button"
                onClick={() => void handleSaveAndApply()}
                disabled={exporting}
                data-testid="editor-save-apply-btn"
                className="min-h-[40px] px-3.5 rounded-xl bg-[#007E7A] hover:bg-[#006663] text-white border border-[#34DCC7]/40 inline-flex items-center gap-1.5 text-xs font-extrabold cursor-pointer transition-colors shadow-sm"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>{applyButtonLabel || 'Save & Apply'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Logo Editor"
              data-testid="editor-close-btn"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-rose-500 text-white inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Status / Error Banner */}
        {(editorError || editorStatus || savedNotice) && (
          <div
            className={`px-4 py-2 text-xs font-semibold flex items-center justify-between gap-2 shrink-0 border-b ${
              editorError
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : savedNotice
                  ? 'bg-[#34DCC7]/20 text-[#002B2B] border-[#00B3A6]'
                  : 'bg-[#A6F4EA]/35 text-[#002B2B] border-[#00B3A6]/30'
            }`}
          >
            <span>{editorError || savedNotice || editorStatus}</span>
            <button
              type="button"
              onClick={() => {
                setEditorError(null);
                setEditorStatus(null);
                setSavedNotice(null);
              }}
              aria-label="Dismiss notice"
              className="p-0.5 cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Workspace: Responsive Split (Mobile Stage Top + Controls Bottom; Desktop Stage Left + Controls Right) */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive Canvas Stage */}
          <div className="relative flex-none h-[44vh] min-h-[250px] lg:h-auto lg:flex-1 bg-[#D8FAF4] flex flex-col overflow-hidden border-b lg:border-b-0 lg:border-r border-[#00B3A6]/30">
            {/* Stage Mini Toolbar (Zoom + Canvas Presets + Active Layer Badge) */}
            <div className="px-3 py-2 bg-white/90 backdrop-blur-xs border-b border-[#00B3A6]/25 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Number(Math.max(0.4, z - 0.15).toFixed(2)))}
                  aria-label="Zoom out"
                  title="Zoom out"
                  data-testid="editor-zoom-out-btn"
                  className="min-h-[36px] px-2.5 rounded-xl bg-white border border-[#00B3A6]/35 hover:bg-[#A6F4EA]/35 inline-flex items-center justify-center gap-1 text-xs font-extrabold text-[#002B2B] cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5 text-[#007E7A]" aria-hidden="true" />
                  <span>−</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale(1)}
                  data-testid="editor-zoom-reset-btn"
                  className="min-h-[36px] px-2.5 rounded-xl bg-white border border-[#00B3A6]/35 text-xs font-mono-tabular font-bold text-[#002B2B] hover:bg-[#A6F4EA]/35 cursor-pointer"
                >
                  {Math.round(zoomScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Number(Math.min(3, z + 0.15).toFixed(2)))}
                  aria-label="Zoom in"
                  title="Zoom in"
                  data-testid="editor-zoom-in-btn"
                  className="min-h-[36px] px-2.5 rounded-xl bg-white border border-[#00B3A6]/35 hover:bg-[#A6F4EA]/35 inline-flex items-center justify-center gap-1 text-xs font-extrabold text-[#002B2B] cursor-pointer"
                >
                  <span>+</span>
                  <ZoomIn className="w-3.5 h-3.5 text-[#007E7A]" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-bold text-[#002B2B]">
                <span className="px-2.5 py-1 rounded-lg bg-[#A6F4EA]/55 border border-[#00B3A6]/30 font-mono-tabular">
                  {canvasWidth} × {canvasHeight}
                </span>
                {activeLayer && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#007E7A]/15 text-[#007E7A] truncate max-w-[180px]">
                    <Move className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{activeLayer.name}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Viewport Container with Pinch-Zoom & File Drop */}
            <div
              ref={stageViewportRef}
              onTouchStart={handleStageTouchStart}
              onTouchMove={handleStageTouchMove}
              onTouchEnd={handleStageTouchEnd}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length) {
                  void addLogoFiles(e.dataTransfer.files);
                }
              }}
              className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-auto select-none"
            >
              {/* Scaled Canvas Surface */}
              <div
                ref={stageContainerRef}
                data-testid="editor-canvas-stage"
                onClick={() => {
                  if (!isCropMode) setActiveLayerId(null);
                }}
                style={{
                  aspectRatio: `${canvasWidth} / ${canvasHeight}`,
                  width:
                    canvasWidth >= canvasHeight
                      ? 'min(100%, 460px)'
                      : `min(100%, ${Math.round(420 * (canvasWidth / canvasHeight))}px)`,
                  maxHeight: '100%',
                  transform: `scale(${zoomScale})`,
                  transformOrigin: 'center center',
                  ...(bgMode === 'transparent'
                    ? CHECKERBOARD_BG_STYLE
                    : { backgroundColor: bgColor }),
                  touchAction: 'none',
                }}
                className="relative rounded-2xl border-2 border-[#00B3A6]/50 shadow-[0_14px_34px_rgba(0,77,77,0.2)] overflow-hidden transition-transform duration-100"
              >
                {/* Background Photo if bgMode === 'image' */}
                {bgMode === 'image' && bgImageUrl && (
                  <img
                    src={bgImageUrl}
                    alt="Design background"
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                  />
                )}

                {/* Snap Center Guide Lines when aligned */}
                {isSnapCenterX && (
                  <div className="absolute top-0 bottom-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-[#34DCC7] pointer-events-none z-20 opacity-90" />
                )}
                {isSnapCenterY && (
                  <div className="absolute left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#34DCC7] pointer-events-none z-20 opacity-90" />
                )}

                {/* Empty Canvas Upload Prompt */}
                {layers.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        logoFileInputRef.current?.click();
                      }}
                      className="px-4 py-3 rounded-2xl bg-white/95 hover:bg-white border-2 border-dashed border-[#007E7A] shadow-md flex flex-col items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
                    >
                      <Upload className="w-6 h-6 text-[#007E7A]" aria-hidden="true" />
                      <span className="text-xs sm:text-sm font-extrabold text-[#002B2B]">
                        Upload Your Logo(s)
                      </span>
                      <span className="text-[11px] text-slate-600">
                        PNG · Transparent PNG · JPG · WEBP
                      </span>
                    </button>
                  </div>
                )}

                {/* Logo Layers */}
                {layers.map((layer) => {
                  if (!layer.visible) return null;
                  const isActive = layer.id === activeLayerId;
                  const widthPct = (layer.widthPx / Math.max(1, canvasWidth)) * 100;
                  const heightPct = (layer.heightPx / Math.max(1, canvasHeight)) * 100;

                  const scaleX = 1 / Math.max(0.05, layer.crop.width);
                  const scaleY = 1 / Math.max(0.05, layer.crop.height);
                  const offsetLeftPct = -(layer.crop.x * scaleX * 100);
                  const offsetTopPct = -(layer.crop.y * scaleY * 100);

                  return (
                    <div
                      key={layer.id}
                      data-testid={`editor-layer-${layer.id}`}
                      onPointerDown={(e) => handleStagePointerDown(e, layer)}
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerUp}
                      onPointerCancel={handleStagePointerUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveLayerId(layer.id);
                      }}
                      style={{
                        left: `${layer.xPercent}%`,
                        top: `${layer.yPercent}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        opacity: layer.opacity,
                        transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                        touchAction: 'none',
                      }}
                      className={`absolute cursor-grab active:cursor-grabbing select-none ${
                        isActive
                          ? 'ring-2 ring-[#007E7A] ring-offset-1 ring-offset-white/60 z-10'
                          : 'hover:ring-1 hover:ring-[#00B3A6]/70'
                      }`}
                    >
                      {/* Cropped Logo Frame */}
                      <div className="relative w-full h-full overflow-hidden pointer-events-none">
                        <img
                          src={layer.src}
                          alt={layer.name}
                          draggable={false}
                          style={{
                            position: 'absolute',
                            left: `${offsetLeftPct}%`,
                            top: `${offsetTopPct}%`,
                            width: `${scaleX * 100}%`,
                            height: `${scaleY * 100}%`,
                            maxWidth: 'none',
                            objectFit: 'fill',
                          }}
                        />
                      </div>

                      {/* Selection Corner Indicators */}
                      {isActive && (
                        <>
                          <span className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#007E7A] pointer-events-none" />
                          <span className="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#007E7A] pointer-events-none" />
                          <span className="absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#007E7A] pointer-events-none" />
                          <span className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#007E7A] pointer-events-none" />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right / Bottom Studio Controls Sidebar */}
          <aside className="flex-1 lg:flex-none lg:w-[400px] xl:w-[430px] bg-white flex flex-col min-h-0 overflow-hidden">
            {/* Inspector Navigation Tabs */}
            <div
              role="tablist"
              aria-label="Editor controls"
              className="px-2 py-2 bg-[#E8FFFB] border-b border-[#00B3A6]/35 grid grid-cols-5 gap-1 shrink-0"
            >
              {(
                [
                  { id: 'upload', label: 'Logos', icon: <Layers className="w-3.5 h-3.5 shrink-0" /> },
                  { id: 'position', label: 'Position', icon: <Move className="w-3.5 h-3.5 shrink-0" /> },
                  { id: 'size', label: 'Size', icon: <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" /> },
                  { id: 'crop', label: 'Crop', icon: <Crop className="w-3.5 h-3.5 shrink-0" /> },
                  { id: 'background', label: 'Export', icon: <ImageIcon className="w-3.5 h-3.5 shrink-0" /> },
                ] as Array<{ id: EditorTabId; label: string; icon: React.ReactNode }>
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`editor-tab-${tab.id}`}
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id === 'crop' && activeLayer) {
                        setDraftCrop({ ...activeLayer.crop });
                        setIsCropMode(true);
                      } else {
                        setIsCropMode(false);
                      }
                    }}
                    className={`min-h-[40px] px-1 py-1.5 rounded-xl text-[11px] font-bold inline-flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-0.5 sm:gap-1 cursor-pointer transition-colors duration-75 ${
                      selected
                        ? 'bg-[#007E7A] text-white shadow-xs'
                        : 'bg-white text-[#002B2B] border border-[#00B3A6]/35 hover:border-[#007E7A]'
                    }`}
                  >
                    {tab.icon}
                    <span className="truncate max-w-full">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tab Controls Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {/* Hidden File Inputs */}
              <input
                ref={logoFileInputRef}
                type="file"
                multiple={editorConfig.allowMultipleLogos}
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                data-testid="editor-logo-file-input"
                className="sr-only"
                onChange={(e) => {
                  void addLogoFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={bgFileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                data-testid="editor-bg-file-input"
                className="sr-only"
                onChange={(e) => {
                  void handleUploadBackgroundPhoto(e.target.files);
                  e.target.value = '';
                }}
              />

              {/* TAB 1: UPLOAD & LAYERS */}
              {activeTab === 'upload' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-testid="editor-upload-logo-btn"
                      onClick={() => logoFileInputRef.current?.click()}
                      className="gd-glow-btn-royal min-h-[46px] px-3.5 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {layers.length > 0 && editorConfig.allowMultipleLogos
                          ? 'Add Another Logo'
                          : 'Upload Logo(s)'}
                      </span>
                    </button>

                    {editorConfig.defaultLogoUrl && (
                      <button
                        type="button"
                        onClick={() => void handleAddDefaultLogo()}
                        className="gd-glow-btn-blue min-h-[46px] px-3.5 py-2.5 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-[#007E7A]" />
                        <span>Studio Default Logo</span>
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] text-[#004D4D]/75">
                    Supports PNG, transparent PNG, JPG, JPEG, and WEBP.{' '}
                    {editorConfig.allowMultipleLogos
                      ? 'Upload multiple logos and drag to position them.'
                      : 'Single logo mode is active.'}
                  </p>

                  {/* Layers List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                        Logo Layers ({layers.length})
                      </h3>
                      {layers.length > 0 && (
                        <button
                          type="button"
                          onClick={handleResetAll}
                          className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Clear All
                        </button>
                      )}
                    </div>

                    {layers.length === 0 ? (
                      <div className="rounded-2xl bg-[#E8FFFB] border border-[#00B3A6]/35 p-4 text-center text-xs text-[#004D4D]/80">
                        No logo uploaded yet. Tap &ldquo;Upload Logo(s)&rdquo; above to get started.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {[...layers].reverse().map((layer, revIdx) => {
                          const selected = layer.id === activeLayerId;
                          const originalIdx = layers.length - 1 - revIdx;
                          return (
                            <div
                              key={layer.id}
                              className={`rounded-2xl p-2.5 border flex items-center justify-between gap-2 transition-colors ${
                                selected
                                  ? 'bg-[#E8FFFB] border-[#007E7A] shadow-xs'
                                  : 'bg-white border-[#00B3A6]/30 hover:border-[#007E7A]/60'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setActiveLayerId(layer.id)}
                                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <div
                                  style={CHECKERBOARD_BG_STYLE}
                                  className="w-11 h-11 rounded-xl border border-[#00B3A6]/35 overflow-hidden shrink-0 flex items-center justify-center p-1"
                                >
                                  <img
                                    src={layer.src}
                                    alt={layer.name}
                                    className="max-w-full max-h-full object-contain"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#002B2B] truncate">
                                    {layer.name}
                                  </p>
                                  <p className="text-[11px] font-mono-tabular text-[#004D4D]/70">
                                    {layer.widthPx}×{layer.heightPx}px · {layer.rotation}°
                                  </p>
                                </div>
                              </button>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                                  onClick={() => {
                                    const nextLayers = layers.map((l) =>
                                      l.id === layer.id ? { ...l, visible: !l.visible } : l
                                    );
                                    commitSnapshot({ ...latestSnapshotRef.current, layers: nextLayers });
                                  }}
                                  className="w-8 h-8 rounded-lg hover:bg-white border border-transparent hover:border-[#00B3A6]/40 flex items-center justify-center cursor-pointer"
                                >
                                  {layer.visible ? (
                                    <Eye className="w-4 h-4 text-[#007E7A]" />
                                  ) : (
                                    <EyeOff className="w-4 h-4 text-slate-400" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={originalIdx >= layers.length - 1}
                                  aria-label="Bring layer forward"
                                  onClick={() => {
                                    const nextLayers = reorderLogoLayers(layers, layer.id, 'forward');
                                    commitSnapshot({ ...latestSnapshotRef.current, layers: nextLayers });
                                  }}
                                  className="w-8 h-8 rounded-lg hover:bg-white disabled:opacity-30 border border-transparent hover:border-[#00B3A6]/40 flex items-center justify-center cursor-pointer"
                                >
                                  <ArrowUp className="w-4 h-4 text-[#002B2B]" />
                                </button>
                                <button
                                  type="button"
                                  disabled={originalIdx <= 0}
                                  aria-label="Send layer backward"
                                  onClick={() => {
                                    const nextLayers = reorderLogoLayers(layers, layer.id, 'backward');
                                    commitSnapshot({ ...latestSnapshotRef.current, layers: nextLayers });
                                  }}
                                  className="w-8 h-8 rounded-lg hover:bg-white disabled:opacity-30 border border-transparent hover:border-[#00B3A6]/40 flex items-center justify-center cursor-pointer"
                                >
                                  <ArrowDown className="w-4 h-4 text-[#002B2B]" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Delete layer"
                                  onClick={() => {
                                    const nextLayers = layers.filter((l) => l.id !== layer.id);
                                    const nextActive =
                                      activeLayerId === layer.id
                                        ? nextLayers[nextLayers.length - 1]?.id || null
                                        : activeLayerId;
                                    commitSnapshot({
                                      ...latestSnapshotRef.current,
                                      layers: nextLayers,
                                      activeLayerId: nextActive,
                                    });
                                  }}
                                  className="w-8 h-8 rounded-lg hover:bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: POSITION CONTROLS */}
              {activeTab === 'position' && (
                <div className="space-y-4">
                  {!activeLayer ? (
                    <div className="rounded-2xl bg-[#E8FFFB] border border-[#00B3A6]/35 p-4 text-center text-xs text-[#004D4D]/80">
                      Select or upload a logo to adjust its position.
                    </div>
                  ) : (
                    <>
                      {/* Center Alignment */}
                      <div className="space-y-2">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                          Center Alignment
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            data-testid="editor-center-h-btn"
                            onClick={() => mutateActiveLayer(alignLayerHorizontalCenter, true)}
                            className="min-h-[44px] px-2.5 rounded-xl bg-[#E8FFFB] hover:bg-[#007E7A] hover:text-white border border-[#00B3A6]/35 text-xs font-bold text-[#002B2B] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <AlignCenterHorizontal className="w-4 h-4" />
                            <span>Center H</span>
                          </button>
                          <button
                            type="button"
                            data-testid="editor-center-v-btn"
                            onClick={() => mutateActiveLayer(alignLayerVerticalCenter, true)}
                            className="min-h-[44px] px-2.5 rounded-xl bg-[#E8FFFB] hover:bg-[#007E7A] hover:text-white border border-[#00B3A6]/35 text-xs font-bold text-[#002B2B] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <AlignCenterVertical className="w-4 h-4" />
                            <span>Center V</span>
                          </button>
                          <button
                            type="button"
                            data-testid="editor-center-both-btn"
                            onClick={() => handleApplyPositionPreset('center')}
                            className="min-h-[44px] px-2.5 rounded-xl bg-[#007E7A] hover:bg-[#006663] text-white text-xs font-bold cursor-pointer transition-colors"
                          >
                            Center
                          </button>
                        </div>
                      </div>

                      {/* Corner Placement */}
                      <div className="space-y-2">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                          Quick Corner Placement
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              { id: 'top-left', label: 'Top Left' },
                              { id: 'top-right', label: 'Top Right' },
                              { id: 'bottom-left', label: 'Bottom Left' },
                              { id: 'bottom-right', label: 'Bottom Right' },
                            ] as Array<{ id: LogoPositionPreset; label: string }>
                          ).map((corner) => (
                            <button
                              key={corner.id}
                              type="button"
                              data-testid={`editor-corner-${corner.id}`}
                              onClick={() => handleApplyPositionPreset(corner.id)}
                              className="min-h-[42px] px-3 rounded-xl bg-white hover:bg-[#E8FFFB] border border-[#00B3A6]/35 text-xs font-bold text-[#002B2B] cursor-pointer transition-colors"
                            >
                              {corner.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Directional Nudge Controls (Left, Right, Up, Down) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                            Move Logo (Nudge)
                          </p>
                          <span className="text-[11px] font-mono-tabular text-[#004D4D]/75">
                            X: {activeLayer.xPercent.toFixed(1)}% · Y: {activeLayer.yPercent.toFixed(1)}%
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          <button
                            type="button"
                            data-testid="editor-nudge-left"
                            onClick={() => mutateActiveLayer((l) => nudgeLayerPosition(l, -3, 0), true)}
                            className="min-h-[46px] rounded-xl bg-[#E8FFFB] hover:bg-[#007E7A] hover:text-white border border-[#00B3A6]/35 text-[#002B2B] flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Left</span>
                          </button>
                          <button
                            type="button"
                            data-testid="editor-nudge-right"
                            onClick={() => mutateActiveLayer((l) => nudgeLayerPosition(l, 3, 0), true)}
                            className="min-h-[46px] rounded-xl bg-[#E8FFFB] hover:bg-[#007E7A] hover:text-white border border-[#00B3A6]/35 text-[#002B2B] flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            <ArrowRight className="w-4 h-4" />
                            <span>Right</span>
                          </button>
                          <button
                            type="button"
                            data-testid="editor-nudge-up"
                            onClick={() => mutateActiveLayer((l) => nudgeLayerPosition(l, 0, -3), true)}
                            className="min-h-[46px] rounded-xl bg-[#E8FFFB] hover:bg-[#007E7A] hover:text-white border border-[#00B3A6]/35 text-[#002B2B] flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            <ArrowUp className="w-4 h-4" />
                            <span>Up</span>
                          </button>
                          <button
                            type="button"
                            data-testid="editor-nudge-down"
                            onClick={() => mutateActiveLayer((l) => nudgeLayerPosition(l, 0, 3), true)}
                            className="min-h-[46px] rounded-xl bg-[#E8FFFB] hover:bg-[#007E7A] hover:text-white border border-[#00B3A6]/35 text-[#002B2B] flex flex-col items-center justify-center text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            <ArrowDown className="w-4 h-4" />
                            <span>Down</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: SIZE, DIMENSIONS, ROTATE & RESET */}
              {activeTab === 'size' && (
                <div className="space-y-4">
                  {!activeLayer ? (
                    <div className="rounded-2xl bg-[#E8FFFB] border border-[#00B3A6]/35 p-4 text-center text-xs text-[#004D4D]/80">
                      Select or upload a logo to adjust its size and rotation.
                    </div>
                  ) : (
                    <>
                      {/* Size Slider */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-[#007E7A] uppercase tracking-wider">Logo Size</span>
                          <span className="font-mono-tabular text-[#002B2B]">{activeSizePercent}%</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Make logo smaller"
                            onClick={() =>
                              mutateActiveLayer(
                                (l) =>
                                  resizeLayerWithAspectLock(l, {
                                    changedAxis: 'scale',
                                    sizePercent: Math.max(5, activeSizePercent - 5),
                                    canvasWidth,
                                  }),
                                true
                              )
                            }
                            className="w-10 h-10 rounded-xl bg-[#E8FFFB] border border-[#00B3A6]/35 text-[#002B2B] font-extrabold text-base cursor-pointer shrink-0"
                          >
                            −
                          </button>
                          <input
                            type="range"
                            min={5}
                            max={150}
                            value={activeSizePercent}
                            data-testid="editor-size-slider"
                            onChange={(e) => {
                              const pct = Number(e.target.value);
                              mutateActiveLayer(
                                (l) =>
                                  resizeLayerWithAspectLock(l, {
                                    changedAxis: 'scale',
                                    sizePercent: pct,
                                    canvasWidth,
                                  }),
                                false
                              );
                            }}
                            onPointerUp={() => commitSnapshot(latestSnapshotRef.current)}
                            className="flex-1 accent-[#007E7A] cursor-pointer"
                          />
                          <button
                            type="button"
                            aria-label="Make logo bigger"
                            onClick={() =>
                              mutateActiveLayer(
                                (l) =>
                                  resizeLayerWithAspectLock(l, {
                                    changedAxis: 'scale',
                                    sizePercent: Math.min(150, activeSizePercent + 5),
                                    canvasWidth,
                                  }),
                                true
                              )
                            }
                            className="w-10 h-10 rounded-xl bg-[#E8FFFB] border border-[#00B3A6]/35 text-[#002B2B] font-extrabold text-base cursor-pointer shrink-0"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Width & Height + Aspect Ratio Lock */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                            Width &amp; Height (px)
                          </span>
                          <button
                            type="button"
                            data-testid="editor-aspect-lock-btn"
                            onClick={() =>
                              mutateActiveLayer(
                                (l) => ({ ...l, aspectLocked: !l.aspectLocked }),
                                true
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border cursor-pointer ${
                              activeLayer.aspectLocked
                                ? 'bg-[#007E7A] text-white border-[#007E7A]'
                                : 'bg-white text-[#004D4D] border-[#00B3A6]/35'
                            }`}
                          >
                            {activeLayer.aspectLocked ? (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>Proportions Locked</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3.5 h-3.5" />
                                <span>Free Proportions</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="space-y-1 text-[11px] font-bold text-[#004D4D]/80">
                            <span>Width (px)</span>
                            <input
                              type="number"
                              min={16}
                              max={3000}
                              data-testid="editor-width-input"
                              value={activeLayer.widthPx}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val) || val < 16) return;
                                mutateActiveLayer(
                                  (l) =>
                                    resizeLayerWithAspectLock(l, {
                                      changedAxis: 'width',
                                      widthPx: val,
                                      canvasWidth,
                                    }),
                                  true
                                );
                              }}
                              className="w-full h-10 px-3 rounded-xl bg-[#E8FFFB] border border-[#00B3A6]/35 text-sm font-mono-tabular font-bold text-[#002B2B]"
                            />
                          </label>
                          <label className="space-y-1 text-[11px] font-bold text-[#004D4D]/80">
                            <span>Height (px)</span>
                            <input
                              type="number"
                              min={16}
                              max={3000}
                              data-testid="editor-height-input"
                              value={activeLayer.heightPx}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val) || val < 16) return;
                                mutateActiveLayer(
                                  (l) =>
                                    resizeLayerWithAspectLock(l, {
                                      changedAxis: 'height',
                                      heightPx: val,
                                      canvasWidth,
                                    }),
                                  true
                                );
                              }}
                              className="w-full h-10 px-3 rounded-xl bg-[#E8FFFB] border border-[#00B3A6]/35 text-sm font-mono-tabular font-bold text-[#002B2B]"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Rotation */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-[#007E7A] uppercase tracking-wider">Rotation</span>
                          <span className="font-mono-tabular text-[#002B2B]">{activeLayer.rotation}°</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Rotate 90 degrees left"
                            onClick={() =>
                              mutateActiveLayer(
                                (l) => ({ ...l, rotation: normalizeRotationDeg(l.rotation - 90) }),
                                true
                              )
                            }
                            className="w-10 h-10 rounded-xl bg-[#E8FFFB] border border-[#00B3A6]/35 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <RotateCcw className="w-4 h-4 text-[#002B2B]" />
                          </button>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            value={activeLayer.rotation}
                            data-testid="editor-rotate-slider"
                            onChange={(e) => {
                              const deg = Number(e.target.value);
                              mutateActiveLayer((l) => ({ ...l, rotation: deg }), false);
                            }}
                            onPointerUp={() => commitSnapshot(latestSnapshotRef.current)}
                            className="flex-1 accent-[#007E7A] cursor-pointer"
                          />
                          <button
                            type="button"
                            data-testid="editor-rotate-90-btn"
                            aria-label="Rotate 90 degrees right"
                            onClick={() =>
                              mutateActiveLayer(
                                (l) => ({ ...l, rotation: normalizeRotationDeg(l.rotation + 90) }),
                                true
                              )
                            }
                            className="w-10 h-10 rounded-xl bg-[#E8FFFB] border border-[#00B3A6]/35 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <RotateCw className="w-4 h-4 text-[#002B2B]" />
                          </button>
                        </div>
                      </div>

                      {/* Opacity */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-[#007E7A] uppercase tracking-wider">Opacity</span>
                          <span className="font-mono-tabular text-[#002B2B]">
                            {Math.round(activeLayer.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round(activeLayer.opacity * 100)}
                          onChange={(e) => {
                            const opacity = Number(e.target.value) / 100;
                            mutateActiveLayer((l) => ({ ...l, opacity }), false);
                          }}
                          onPointerUp={() => commitSnapshot(latestSnapshotRef.current)}
                          className="w-full accent-[#007E7A] cursor-pointer"
                        />
                      </div>

                      <div className="pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleOpenCropMode}
                          className="flex-1 min-h-[42px] rounded-xl bg-[#E8FFFB] hover:bg-[#A6F4EA]/45 border border-[#00B3A6]/40 text-xs font-bold text-[#002B2B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Crop className="w-4 h-4 text-[#007E7A]" />
                          <span>Crop Logo</span>
                        </button>
                        <button
                          type="button"
                          data-testid="editor-reset-layer-btn"
                          onClick={handleResetActiveLayer}
                          className="flex-1 min-h-[42px] rounded-xl bg-white hover:bg-[#E8FFFB] border border-[#00B3A6]/35 text-xs font-bold text-[#004D4D] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Reset Logo</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 4: CROP LOGO */}
              {activeTab === 'crop' && (
                <div className="space-y-4">
                  {!activeLayer ? (
                    <div className="rounded-2xl bg-[#E8FFFB] border border-[#00B3A6]/35 p-4 text-center text-xs text-[#004D4D]/80">
                      Select or upload a logo first to crop it.
                    </div>
                  ) : (
                    <>
                      {/* Visual Crop Preview */}
                      <div className="space-y-1.5">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                          Crop Preview (Transparent PNG Safe)
                        </p>
                        <div
                          style={CHECKERBOARD_BG_STYLE}
                          className="relative rounded-2xl border border-[#00B3A6]/40 h-44 flex items-center justify-center overflow-hidden p-3"
                        >
                          <div
                            style={{
                              aspectRatio: `${activeLayer.naturalWidth} / ${activeLayer.naturalHeight}`,
                            }}
                            className="relative max-w-full max-h-full h-full"
                          >
                            <img
                              src={activeLayer.src}
                              alt="Crop preview"
                              className="w-full h-full object-contain opacity-35"
                            />
                            <div
                              style={{
                                left: `${draftCrop.x * 100}%`,
                                top: `${draftCrop.y * 100}%`,
                                width: `${draftCrop.width * 100}%`,
                                height: `${draftCrop.height * 100}%`,
                              }}
                              className="absolute border-2 border-[#007E7A] bg-transparent shadow-[0_0_0_9999px_rgba(0,43,43,0.45)] overflow-hidden"
                            >
                              <img
                                src={activeLayer.src}
                                alt="Cropped region"
                                style={{
                                  position: 'absolute',
                                  left: `${-(draftCrop.x / Math.max(0.05, draftCrop.width)) * 100}%`,
                                  top: `${-(draftCrop.y / Math.max(0.05, draftCrop.height)) * 100}%`,
                                  width: `${(1 / Math.max(0.05, draftCrop.width)) * 100}%`,
                                  height: `${(1 / Math.max(0.05, draftCrop.height)) * 100}%`,
                                  maxWidth: 'none',
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Quick Crop Ratio Presets */}
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDraftCrop({ ...FULL_CROP_RECT })}
                          className="px-2.5 py-1.5 rounded-lg bg-[#E8FFFB] border border-[#00B3A6]/35 text-[11px] font-bold text-[#002B2B] cursor-pointer"
                        >
                          Full Image
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const natAspect = getEffectiveCroppedAspectRatio(
                              activeLayer.naturalWidth,
                              activeLayer.naturalHeight,
                              FULL_CROP_RECT
                            );
                            if (natAspect >= 1) {
                              const w = 1 / natAspect;
                              setDraftCrop(clampCropRect({ x: (1 - w) / 2, y: 0, width: w, height: 1 }));
                            } else {
                              const h = natAspect;
                              setDraftCrop(clampCropRect({ x: 0, y: (1 - h) / 2, width: 1, height: h }));
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#E8FFFB] border border-[#00B3A6]/35 text-[11px] font-bold text-[#002B2B] cursor-pointer"
                        >
                          1:1 Square
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftCrop(
                              clampCropRect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 })
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#E8FFFB] border border-[#00B3A6]/35 text-[11px] font-bold text-[#002B2B] cursor-pointer"
                        >
                          Center 80%
                        </button>
                      </div>

                      {/* Precision Crop Sliders */}
                      <div className="space-y-2.5 text-xs">
                        <label className="block space-y-1">
                          <div className="flex justify-between font-bold text-[#004D4D]">
                            <span>Left Offset</span>
                            <span className="font-mono-tabular">{Math.round(draftCrop.x * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={90}
                            value={Math.round(draftCrop.x * 100)}
                            data-testid="editor-crop-x-slider"
                            onChange={(e) => {
                              const x = Number(e.target.value) / 100;
                              setDraftCrop((c) => clampCropRect({ ...c, x }));
                            }}
                            className="w-full accent-[#007E7A] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-bold text-[#004D4D]">
                            <span>Top Offset</span>
                            <span className="font-mono-tabular">{Math.round(draftCrop.y * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={90}
                            value={Math.round(draftCrop.y * 100)}
                            data-testid="editor-crop-y-slider"
                            onChange={(e) => {
                              const y = Number(e.target.value) / 100;
                              setDraftCrop((c) => clampCropRect({ ...c, y }));
                            }}
                            className="w-full accent-[#007E7A] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-bold text-[#004D4D]">
                            <span>Crop Width</span>
                            <span className="font-mono-tabular">{Math.round(draftCrop.width * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            value={Math.round(draftCrop.width * 100)}
                            data-testid="editor-crop-w-slider"
                            onChange={(e) => {
                              const width = Number(e.target.value) / 100;
                              setDraftCrop((c) => clampCropRect({ ...c, width }));
                            }}
                            className="w-full accent-[#007E7A] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between font-bold text-[#004D4D]">
                            <span>Crop Height</span>
                            <span className="font-mono-tabular">{Math.round(draftCrop.height * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            value={Math.round(draftCrop.height * 100)}
                            data-testid="editor-crop-h-slider"
                            onChange={(e) => {
                              const height = Number(e.target.value) / 100;
                              setDraftCrop((c) => clampCropRect({ ...c, height }));
                            }}
                            className="w-full accent-[#007E7A] cursor-pointer"
                          />
                        </label>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsCropMode(false);
                            setDraftCrop({ ...activeLayer.crop });
                          }}
                          className="flex-1 min-h-[44px] rounded-xl border border-[#00B3A6]/40 text-xs font-bold text-[#004D4D] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          data-testid="editor-apply-crop-btn"
                          onClick={handleApplyCrop}
                          className="flex-1 min-h-[44px] rounded-xl bg-[#007E7A] hover:bg-[#006663] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          <span>Apply Crop</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 5: BACKGROUND, CANVAS SIZE & DOWNLOAD */}
              {activeTab === 'background' && (
                <div className="space-y-4">
                  {/* Background Mode */}
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                      Background Type
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'transparent', label: 'Transparent' },
                          { id: 'solid', label: 'Solid Color' },
                          { id: 'image', label: 'Base Photo' },
                        ] as Array<{ id: EditorBackgroundMode; label: string }>
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          data-testid={`editor-bg-${mode.id}`}
                          onClick={() => {
                            commitSnapshot({
                              ...latestSnapshotRef.current,
                              bgMode: mode.id,
                            });
                          }}
                          className={`min-h-[42px] px-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                            bgMode === mode.id
                              ? 'bg-[#007E7A] text-white border-[#007E7A]'
                              : 'bg-white text-[#002B2B] border-[#00B3A6]/35'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Solid Color Picker */}
                  {bgMode === 'solid' && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-[#004D4D]">Pick Background Color</p>
                      <div className="flex flex-wrap items-center gap-2">
                        {SOLID_BG_SWATCHES.map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            aria-label={`Color ${swatch}`}
                            onClick={() =>
                              commitSnapshot({ ...latestSnapshotRef.current, bgColor: swatch })
                            }
                            style={{ backgroundColor: swatch }}
                            className={`w-8 h-8 rounded-lg border-2 cursor-pointer ${
                              bgColor.toUpperCase() === swatch ? 'border-[#007E7A] scale-110' : 'border-slate-300'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom background color"
                          value={bgColor}
                          onChange={(e) =>
                            commitSnapshot({ ...latestSnapshotRef.current, bgColor: e.target.value })
                          }
                          className="w-9 h-8 rounded-lg border border-slate-300 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {/* Base Design Photo Upload */}
                  {bgMode === 'image' && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => bgFileInputRef.current?.click()}
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#E8FFFB] hover:bg-[#A6F4EA]/45 border border-[#00B3A6]/40 text-xs font-bold text-[#002B2B] inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Upload className="w-4 h-4 text-[#007E7A]" />
                        <span>{bgImageUrl ? 'Change Base Design Photo' : 'Upload Base Photo'}</span>
                      </button>
                      {bgImageNaturalSize && (
                        <button
                          type="button"
                          onClick={() =>
                            commitSnapshot({
                              ...latestSnapshotRef.current,
                              canvasWidth: bgImageNaturalSize.width,
                              canvasHeight: bgImageNaturalSize.height,
                            })
                          }
                          className="w-full min-h-[38px] rounded-xl bg-white border border-[#00B3A6]/35 text-[11px] font-bold text-[#007E7A] cursor-pointer"
                        >
                          Match Original Photo Size ({bgImageNaturalSize.width} × {bgImageNaturalSize.height}px)
                        </button>
                      )}
                    </div>
                  )}

                  {/* Output Canvas Size */}
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                      Output Resolution
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {EDITOR_CANVAS_PRESETS.map((preset) => {
                        const active =
                          canvasWidth === preset.width && canvasHeight === preset.height;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              commitSnapshot({
                                ...latestSnapshotRef.current,
                                canvasWidth: preset.width,
                                canvasHeight: preset.height,
                              })
                            }
                            className={`min-h-[40px] px-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between cursor-pointer ${
                              active
                                ? 'bg-[#E8FFFB] border-[#007E7A] text-[#007E7A]'
                                : 'bg-white border-[#00B3A6]/30 text-[#002B2B]'
                            }`}
                          >
                            <span>{preset.label}</span>
                            {active && <Check className="w-4 h-4" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* High-Quality Save & Download Controls */}
                  <div className="pt-2 border-t border-[#00B3A6]/30 space-y-2.5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#007E7A]">
                      Save &amp; Download High Quality
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => void handleDownloadExport('png')}
                        className="min-h-[46px] px-3 rounded-xl bg-[#34DCC7] hover:bg-[#22C9B5] text-[#002B2B] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download PNG</span>
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        data-testid="editor-download-jpg-btn"
                        onClick={() => void handleDownloadExport('jpg')}
                        className="min-h-[46px] px-3 rounded-xl bg-white hover:bg-[#E8FFFB] border border-[#00B3A6] text-[#002B2B] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-[#007E7A]" />
                        <span>Download JPG</span>
                      </button>
                    </div>
                    {onApplyImage && (
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => void handleSaveAndApply()}
                        className="gd-glow-btn-royal w-full min-h-[48px] px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>{applyButtonLabel || 'Save & Attach to Order'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Preview Sub-Modal */}
      {previewState?.open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-preview-title"
          data-testid="editor-preview-modal"
          className="fixed inset-0 z-[70] bg-[#002B2B]/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewState(null);
          }}
        >
          <div className="w-full max-w-xl bg-white rounded-3xl border border-[#00B3A6]/45 shadow-2xl overflow-hidden text-[#002B2B]">
            <div className="px-5 py-3.5 bg-[#004D4D] text-white flex items-center justify-between">
              <div>
                <h3 id="editor-preview-title" className="font-display font-extrabold text-base">
                  Final Design Preview
                </h3>
                <p className="text-[11px] text-[#A6F4EA]">
                  {previewState.width} × {previewState.height}px ·{' '}
                  {bgMode === 'transparent' ? 'Transparent PNG Ready' : 'Full Resolution PNG'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewState(null)}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div
                style={CHECKERBOARD_BG_STYLE}
                className="rounded-2xl border border-[#00B3A6]/40 max-h-[55vh] flex items-center justify-center p-3 overflow-hidden"
              >
                <img
                  src={previewState.dataUrl}
                  alt="Final edited design preview"
                  className="max-h-[48vh] max-w-full object-contain rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  className="min-h-[44px] rounded-xl border border-[#00B3A6]/40 text-xs font-bold text-[#004D4D] cursor-pointer"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadExport('png')}
                  className="min-h-[44px] rounded-xl bg-[#34DCC7] hover:bg-[#22C9B5] text-[#002B2B] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>
                {onApplyImage && (
                  <button
                    type="button"
                    onClick={() => void handleSaveAndApply()}
                    className="gd-glow-btn-royal min-h-[44px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>{applyButtonLabel || 'Save & Apply'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
