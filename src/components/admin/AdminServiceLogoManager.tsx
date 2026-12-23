import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crop,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Move,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { useServiceLogos } from '../../context/ServiceLogosContext';
import {
  deleteServiceLogoRecord,
  saveServiceLogoRecord,
  updateTargetDisplayName,
} from '../../services/firebaseService';
import type {
  PhotoLockMap,
  ServiceItem,
  ServiceLogoAdjustment,
  ServiceLogoRecord,
  ServiceLogoTargetType,
  SiteSettings,
} from '../../types/design';
import { shouldDeleteStorageMediaUrl } from '../../utils/adminMediaCleanup';
import { normalizeCategoryConfigList } from '../../utils/categoryUtils';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  normalizeLockedPhotosMap,
  serviceLogoLockKey,
} from '../../utils/photoLockUtils';
import {
  deleteAdminWebsitePhoto,
  uploadAdminWebsitePhoto,
} from '../../utils/mediaUpload';
import {
  applyLogoCropAndRefit,
  buildDynamicLogoTargets,
  clampLogoCrop,
  clampLogoOffset,
  DEFAULT_SERVICE_LOGO_ADJUSTMENT,
  DEFAULT_SERVICE_LOGO_CROP,
  filterLogoTargets,
  fitDimensionsToAspectRatio,
  normalizeLogoRotation,
  normalizeServiceLogoAdjustment,
  resizeLogoAdjustment,
  stepLogoRotation,
  stepLogoZoom,
  updateLogoDimension,
  validateServiceLogoFile,
  type ServiceLogoTargetOption,
} from '../../utils/serviceLogoUtils';
import { AdjustedServiceLogo } from '../AdjustedServiceLogo';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots } from '../Loaders';
import { ServiceIcon } from '../ServiceIcon';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
} from './PhotoLockControls';

interface AdminServiceLogoManagerProps {
  services: ServiceItem[];
  settings: SiteSettings;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

type EditorStageMode = 'move' | 'crop';

function loadFileNaturalDimensions(
  previewUrl: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || 512,
        height: img.naturalHeight || 512,
      });
    };
    img.onerror = () => resolve({ width: 512, height: 512 });
    img.src = previewUrl;
  });
}

export const AdminServiceLogoManager: React.FC<AdminServiceLogoManagerProps> = ({
  services,
  settings,
  onLockedPhotosUpdated,
}) => {
  const { withLoading } = useLoading();
  const { serviceLogosById } = useServiceLogos();

  const categories = useMemo(
    () => normalizeCategoryConfigList(settings.categories),
    [settings.categories]
  );

  const allTargets = useMemo(
    () => buildDynamicLogoTargets(services, categories),
    [services, categories]
  );

  const [targetFilter, setTargetFilter] = useState<'all' | ServiceLogoTargetType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');

  const filteredTargets = useMemo(
    () => filterLogoTargets(allTargets, searchQuery, targetFilter),
    [allTargets, searchQuery, targetFilter]
  );

  useEffect(() => {
    if (allTargets.length === 0) return;
    if (!selectedTargetId || !allTargets.some((t) => t.targetId === selectedTargetId)) {
      setSelectedTargetId(allTargets[0].targetId);
    }
  }, [allTargets, selectedTargetId]);

  const selectedTarget: ServiceLogoTargetOption | null = useMemo(
    () => allTargets.find((t) => t.targetId === selectedTargetId) || allTargets[0] || null,
    [allTargets, selectedTargetId]
  );

  const savedRecord: ServiceLogoRecord | null = selectedTarget
    ? serviceLogosById[selectedTarget.targetId] || null
    : null;

  // Editor Draft State
  const [customName, setCustomName] = useState('');
  const [draftLogoUrl, setDraftLogoUrl] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingBlobUrl, setPendingBlobUrl] = useState<string | null>(null);
  const [adj, setAdj] = useState<ServiceLogoAdjustment>({
    ...DEFAULT_SERVICE_LOGO_ADJUSTMENT,
  });
  const [stageMode, setStageMode] = useState<EditorStageMode>('move');
  const [transparentChecker, setTransparentChecker] = useState(true);

  const [saving, setSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
    stageWidth: number;
    stageHeight: number;
  } | null>(null);

  // Sync draft state when switching selected service/category or when Firestore updates
  useEffect(() => {
    if (!selectedTarget) return;
    setCustomName(selectedTarget.displayName);
    if (pendingBlobUrl) {
      URL.revokeObjectURL(pendingBlobUrl);
      setPendingBlobUrl(null);
    }
    setPendingFile(null);
    setUploadPct(0);
    setFeedback(null);

    const existing = serviceLogosById[selectedTarget.targetId];
    if (existing) {
      setDraftLogoUrl(existing.logoUrl);
      setAdj(normalizeServiceLogoAdjustment(existing));
    } else {
      setDraftLogoUrl('');
      setAdj({ ...DEFAULT_SERVICE_LOGO_ADJUSTMENT });
    }
    // Intentionally sync on target switch or when saved record ID/URL changes remotely
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTarget?.targetId, savedRecord?.logoUrl]);

  useEffect(() => {
    return () => {
      if (pendingBlobUrl) {
        URL.revokeObjectURL(pendingBlobUrl);
      }
    };
  }, [pendingBlobUrl]);

  const [localLockedPhotos, setLocalLockedPhotos] = useState<PhotoLockMap>(() =>
    normalizeLockedPhotosMap(settings.lockedPhotos)
  );

  useEffect(() => {
    setLocalLockedPhotos(normalizeLockedPhotosMap(settings.lockedPhotos));
  }, [settings.lockedPhotos]);

  const activePreviewUrl = pendingBlobUrl || draftLogoUrl;
  const hasLogoInDraft = Boolean(activePreviewUrl);
  const selectedLockKey = selectedTarget ? serviceLogoLockKey(selectedTarget.targetId) : '';
  const isSelectedLogoLocked = Boolean(
    selectedLockKey && isPhotoLocked(localLockedPhotos, selectedLockKey)
  );
  const selectedLockUrl = savedRecord?.logoUrl || draftLogoUrl || '';

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedTarget) return;
    if (isSelectedLogoLocked) {
      setFeedback({
        type: 'error',
        text: formatPhotoLockedWarning(`${selectedTarget.displayName} logo`),
      });
      return;
    }

    const validationError = validateServiceLogoFile(file);
    if (validationError) {
      setFeedback({ type: 'error', text: validationError });
      return;
    }

    if (pendingBlobUrl) {
      URL.revokeObjectURL(pendingBlobUrl);
    }
    const nextBlob = URL.createObjectURL(file);
    setPendingFile(file);
    setPendingBlobUrl(nextBlob);
    setFeedback(null);

    const dims = await loadFileNaturalDimensions(nextBlob);
    const fitted = fitDimensionsToAspectRatio(84, dims.width, dims.height, DEFAULT_SERVICE_LOGO_CROP);
    setAdj({
      ...DEFAULT_SERVICE_LOGO_ADJUSTMENT,
      naturalWidth: dims.width,
      naturalHeight: dims.height,
      widthPercent: fitted.widthPercent,
      heightPercent: fitted.heightPercent,
      aspectLocked: true,
      crop: { ...DEFAULT_SERVICE_LOGO_CROP },
    });
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageMode !== 'move' || !hasLogoInDraft || !stageRef.current) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: adj.offsetX,
      startOffsetY: adj.offsetY,
      stageWidth: Math.max(120, rect.width),
      stageHeight: Math.max(120, rect.height),
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragOriginRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dxPct = ((e.clientX - drag.startClientX) / drag.stageWidth) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / drag.stageHeight) * 100;
    setAdj((prev) => ({
      ...prev,
      offsetX: clampLogoOffset(drag.startOffsetX + dxPct),
      offsetY: clampLogoOffset(drag.startOffsetY + dyPct),
    }));
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current?.pointerId === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      dragOriginRef.current = null;
    }
  };

  const handleResetAdjustments = () => {
    const fitted = fitDimensionsToAspectRatio(
      84,
      adj.naturalWidth,
      adj.naturalHeight,
      DEFAULT_SERVICE_LOGO_CROP
    );
    setAdj({
      ...DEFAULT_SERVICE_LOGO_ADJUSTMENT,
      naturalWidth: adj.naturalWidth,
      naturalHeight: adj.naturalHeight,
      widthPercent: fitted.widthPercent,
      heightPercent: fitted.heightPercent,
      aspectLocked: true,
      crop: { ...DEFAULT_SERVICE_LOGO_CROP },
    });
    setFeedback({
      type: 'success',
      text: 'લોગોની ગોઠવણ રીસેટ થઈ ગઈ છે (Adjustments reset — save to apply).',
    });
  };

  const handleSave = async () => {
    if (!selectedTarget) return;
    const trimmedName = customName.trim();
    if (!trimmedName) {
      setFeedback({
        type: 'error',
        text: 'કૃપા કરીને ગુજરાતી, English અથવા કોઈપણ ભાષામાં સર્વિસનું નામ લખો.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      await withLoading(async () => {
        // 1. Update custom display name if changed
        if (trimmedName !== selectedTarget.displayName.trim()) {
          await updateTargetDisplayName({
            targetType: selectedTarget.targetType,
            targetId: selectedTarget.targetId,
            nextName: trimmedName,
            services,
            settings,
          });
        }

        // 2. Upload new/replacement logo if a local file is staged
        const previousStoredUrl = savedRecord?.logoUrl || '';
        let finalLogoUrl = draftLogoUrl;

        if (pendingFile) {
          if (isSelectedLogoLocked) {
            throw new Error(formatPhotoLockedWarning(`${selectedTarget.displayName} logo`));
          }
          setUploadPct(5);
          const uploaded = await uploadAdminWebsitePhoto({
            file: pendingFile,
            folder: 'service-logos',
            onProgress: (pct) => setUploadPct(pct),
          });
          finalLogoUrl = uploaded.url;
        }

        if (finalLogoUrl) {
          const nextRecord: ServiceLogoRecord = {
            targetId: selectedTarget.targetId,
            targetType: selectedTarget.targetType,
            serviceName: trimmedName,
            logoUrl: finalLogoUrl,
            ...normalizeServiceLogoAdjustment(adj),
          };
          await saveServiceLogoRecord(nextRecord);
          setDraftLogoUrl(finalLogoUrl);

          if (pendingBlobUrl) {
            URL.revokeObjectURL(pendingBlobUrl);
            setPendingBlobUrl(null);
          }
          setPendingFile(null);

          // Clean up previous Storage object if replaced and no longer referenced
          if (previousStoredUrl && previousStoredUrl !== finalLogoUrl) {
            const remainingMap = { ...serviceLogosById, [selectedTarget.targetId]: nextRecord };
            if (
              shouldDeleteStorageMediaUrl(previousStoredUrl, settings, services, remainingMap)
            ) {
              await deleteAdminWebsitePhoto(previousStoredUrl).catch(() => undefined);
            }
          }
        }
      }, 'ફેરફાર સેવ થઈ રહ્યા છે (Saving logo & service settings)...');

      setUploadPct(0);
      setFeedback({
        type: 'success',
        text: `"${trimmedName}" માટે લોગો અને ફેરફાર લાઇવ વેબસાઇટ પર સેવ થઈ ગયા છે!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'લોગો સેવ કરવામાં ભૂલ આવી. કૃપા કરીને ફરી પ્રયાસ કરો.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedTarget) return;
    if (isSelectedLogoLocked) {
      setDeleteConfirmOpen(false);
      setFeedback({
        type: 'error',
        text: formatPhotoLockedWarning(`${selectedTarget.displayName} logo`),
      });
      return;
    }
    const oldUrl = savedRecord?.logoUrl || draftLogoUrl;
    setDeleting(true);
    setFeedback(null);

    try {
      await withLoading(async () => {
        if (savedRecord) {
          await deleteServiceLogoRecord(selectedTarget.targetId);
        }
        if (oldUrl) {
          const nextMap = { ...serviceLogosById };
          delete nextMap[selectedTarget.targetId];
          if (shouldDeleteStorageMediaUrl(oldUrl, settings, services, nextMap)) {
            await deleteAdminWebsitePhoto(oldUrl).catch(() => undefined);
          }
        }
      }, 'લોગો ડિલીટ થઈ રહ્યો છે...');

      if (pendingBlobUrl) {
        URL.revokeObjectURL(pendingBlobUrl);
        setPendingBlobUrl(null);
      }
      setPendingFile(null);
      setDraftLogoUrl('');
      setAdj({ ...DEFAULT_SERVICE_LOGO_ADJUSTMENT });
      setDeleteConfirmOpen(false);
      setFeedback({
        type: 'success',
        text: `"${selectedTarget.displayName}" નો લોગો સફળતાપૂર્વક ડિલીટ થઈ ગયો છે.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'લોગો ડિલીટ કરવામાં સમસ્યા આવી.'),
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleAspectLock = () => {
    setAdj((prev) => {
      const nextLocked = !prev.aspectLocked;
      if (!nextLocked) {
        return { ...prev, aspectLocked: false };
      }
      const dims = fitDimensionsToAspectRatio(
        Math.max(prev.widthPercent, prev.heightPercent, 40),
        prev.naturalWidth,
        prev.naturalHeight,
        prev.crop
      );
      return {
        ...prev,
        aspectLocked: true,
        widthPercent: dims.widthPercent,
        heightPercent: dims.heightPercent,
      };
    });
  };

  const previewRecord: ServiceLogoRecord | null =
    selectedTarget && activePreviewUrl
      ? {
          targetId: selectedTarget.targetId,
          targetType: selectedTarget.targetType,
          serviceName: customName || selectedTarget.displayName,
          logoUrl: activePreviewUrl,
          ...adj,
        }
      : null;

  const configuredCount = Object.keys(serviceLogosById).length;

  return (
    <div
      data-testid="service-logo-manager"
      className="space-y-5 font-sans"
    >
      {/* Hidden File Picker Supporting Mobile Gallery & Desktop (PNG, JPG, JPEG, WEBP, Transparent PNG) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        data-testid="service-logo-file-input"
        onChange={handleSelectFile}
        className="hidden"
      />

      {/* iOS-Style Elevated Glass Header */}
      <div className="rounded-[28px] bg-white/95 backdrop-blur-xl border border-[#ACC0ED]/80 p-5 sm:p-6 shadow-[0_12px_34px_rgba(18,27,48,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-widest text-[#4975B9]">
            <Sparkles className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
            <span>Universal Dynamic System · સર્વ સર્વિસ માટે</span>
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#121B30] tracking-tight">
            SERVICE LOGO MANAGER
          </h2>
          <p className="text-xs sm:text-sm text-[#121B30]/75">
            સર્વિસ પસંદ કરો, લોગો ઉમેરો, સાઇઝ/ઝૂમ/ક્રોપ/રોટેશન સેટ કરો — દરેક વર્તમાન અને નવી સર્વિસ માટે આપમેળે લાઇવ થાય છે.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-3.5 py-2 rounded-2xl bg-[#EEF3FC] border border-[#ACC0ED] text-xs font-bold text-[#121B30] tabular-nums">
            {allTargets.length} Total Targets · {configuredCount} Custom Logos
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="service-logo-feedback"
          className={`rounded-2xl p-3.5 text-xs sm:text-sm font-semibold flex items-center gap-2 border shadow-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' && <Check className="w-4 h-4 shrink-0 text-emerald-600" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Dynamic Service & Homepage Card Picker (સર્વિસ પસંદ કરો) */}
        <section
          aria-label="સર્વિસ પસંદ કરો"
          className="lg:col-span-4 rounded-[28px] bg-white border border-[#ACC0ED]/80 p-4 sm:p-5 shadow-[0_10px_28px_rgba(18,27,48,0.07)] space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-extrabold text-base text-[#121B30]">
                સર્વિસ પસંદ કરો
              </h3>
              <p className="text-[11px] text-[#121B30]/65">
                Select ANY Firebase service or homepage card ({filteredTargets.length})
              </p>
            </div>
            <Layers className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
          </div>

          {/* iOS Segmented Control */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#EEF3FC] border border-[#ACC0ED]/60">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'service' as const, label: `Services (${services.length})` },
              { id: 'category' as const, label: `Cards (${categories.length})` },
            ].map((tab) => {
              const active = targetFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTargetFilter(tab.id)}
                  className={`min-h-[38px] px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-[#121B30] shadow-sm'
                      : 'text-[#121B30]/70 hover:text-[#121B30]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search Input (Gujarati / English / ID) */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="સર્વિસ શોધો (Gujarati / English)..."
              aria-label="Search service or category"
              className="w-full h-11 pl-10 pr-3 rounded-2xl bg-[#F5F8FE] border border-[#ACC0ED]/80 text-xs sm:text-sm text-[#121B30] placeholder:text-[#121B30]/45 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
            />
          </div>

          {/* Scrollable Dynamic Service List */}
          <div
            data-testid="service-logo-target-list"
            className="space-y-2 max-h-[360px] lg:max-h-[620px] overflow-y-auto pr-1"
          >
            {filteredTargets.length === 0 ? (
              <p className="text-xs text-[#121B30]/60 text-center py-6">
                કોઈ સર્વિસ મળી નથી. સર્વિસ ઉમેરો એટલે અહીં આપમેળે દેખાશે.
              </p>
            ) : (
              filteredTargets.map((item) => {
                const isSelected = selectedTarget?.targetId === item.targetId;
                const hasCustom = Boolean(serviceLogosById[item.targetId]);
                const isItemLocked = isPhotoLocked(
                  localLockedPhotos,
                  serviceLogoLockKey(item.targetId)
                );
                return (
                  <button
                    key={`${item.targetType}:${item.targetId}`}
                    type="button"
                    data-testid={`logo-target-${item.targetId}`}
                    onClick={() => setSelectedTargetId(item.targetId)}
                    className={`w-full min-h-[58px] p-2.5 rounded-2xl border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                      isSelected
                        ? isItemLocked
                          ? 'bg-[#121B30] text-white border-amber-400 ring-2 ring-amber-300/60 shadow-md'
                          : 'bg-[#121B30] text-white border-[#121B30] shadow-md'
                        : isItemLocked
                          ? 'bg-amber-50/70 hover:bg-amber-50 text-[#121B30] border-amber-400'
                          : 'bg-[#F8FAFF] hover:bg-[#EEF3FC] text-[#121B30] border-[#ACC0ED]/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="shrink-0">
                        {item.targetType === 'category' && item.categoryRef ? (
                          <CategoryLogo category={item.categoryRef} size="xs" disableAnimation />
                        ) : item.serviceRef ? (
                          <ServiceIcon service={item.serviceRef} size="sm" />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold truncate">
                          {item.displayName}
                        </p>
                        <p
                          className={`text-[10px] truncate ${
                            isSelected ? 'text-[#ACC0ED]' : 'text-[#121B30]/60'
                          }`}
                        >
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isItemLocked && (
                        <span
                          aria-label="Locked logo"
                          title="Locked — Unlock to edit or delete"
                          className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-amber-500 text-white shadow-xs"
                        >
                          <Lock className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                          hasCustom
                            ? isSelected
                              ? 'bg-[#41D181] text-[#121B30]'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : isSelected
                              ? 'bg-white/15 text-white/90'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {hasCustom ? 'Custom' : 'Default'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: iOS-Style Editor, Interactive Stage & Live Card Preview */}
        <section className="lg:col-span-8 space-y-5">
          {!selectedTarget ? (
            <div className="rounded-[28px] bg-white border border-[#ACC0ED] p-8 text-center text-sm text-[#121B30]/70">
              સર્વિસ પસંદ કરો.
            </div>
          ) : (
            <div
              className={`rounded-[28px] border p-4 sm:p-6 shadow-[0_12px_34px_rgba(18,27,48,0.08)] space-y-5 transition-colors ${
                isSelectedLogoLocked
                  ? LOCKED_CARD_CLASS
                  : 'bg-white border-[#ACC0ED]/80'
              }`}
            >
              {/* Top Bar: Custom Multilingual Name + Lock / Upload / Replace / Delete */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#ACC0ED]/50">
                <div className="flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="slm-custom-name"
                      className="block text-xs font-extrabold text-[#4975B9]"
                    >
                      સર્વિસનું નામ · Service Name (Gujarati / English / Any Language)
                    </label>
                    {selectedLockUrl && (
                      <PhotoLockBadge locked={isSelectedLogoLocked} />
                    )}
                  </div>
                  <input
                    id="slm-custom-name"
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="દા.ત. લગ્ન કંકોત્રી અથવા Instagram Post"
                    maxLength={80}
                    className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F8FE] border border-[#ACC0ED] text-sm font-bold text-[#121B30] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
                  />
                  <p className="text-[11px] text-[#121B30]/55 font-mono-tabular">
                    ID: {selectedTarget.targetId} · Type:{' '}
                    {selectedTarget.targetType === 'category' ? 'Homepage Card' : 'Service Card'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedLockUrl && (
                    <PhotoLockToggleButton
                      lockKey={selectedLockKey}
                      url={selectedLockUrl}
                      locked={isSelectedLogoLocked}
                      label={`${selectedTarget.displayName} logo`}
                      onError={(text) => setFeedback({ type: 'error', text })}
                      onChanged={(nextLocks, isNowLocked) => {
                        const normalized = normalizeLockedPhotosMap(nextLocks);
                        setLocalLockedPhotos(normalized);
                        onLockedPhotosUpdated?.(normalized);
                        setFeedback({
                          type: 'success',
                          text: isNowLocked
                            ? `"${selectedTarget.displayName}" logo locked permanently.`
                            : `"${selectedTarget.displayName}" logo unlocked.`,
                        });
                      }}
                    />
                  )}
                  <button
                    type="button"
                    data-testid="logo-upload-replace-btn"
                    disabled={isSelectedLogoLocked}
                    title={
                      isSelectedLogoLocked
                        ? 'Unlock this logo before replacing'
                        : undefined
                    }
                    onClick={() => {
                      if (isSelectedLogoLocked) {
                        setFeedback({
                          type: 'error',
                          text: formatPhotoLockedWarning(`${selectedTarget.displayName} logo`),
                        });
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#4975B9] hover:bg-[#3A63A4] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm cursor-pointer active:scale-[0.98] transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {hasLogoInDraft ? (
                      <>
                        <Upload className="w-4 h-4" aria-hidden="true" />
                        <span>લોગો બદલો</span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="w-4 h-4" aria-hidden="true" />
                        <span>લોગો ઉમેરો</span>
                      </>
                    )}
                  </button>

                  {hasLogoInDraft && (
                    <button
                      type="button"
                      data-testid="logo-delete-btn"
                      disabled={isSelectedLogoLocked}
                      title={
                        isSelectedLogoLocked
                          ? 'Unlock this logo before deleting'
                          : undefined
                      }
                      onClick={() => {
                        if (isSelectedLogoLocked) {
                          setFeedback({
                            type: 'error',
                            text: formatPhotoLockedWarning(`${selectedTarget.displayName} logo`),
                          });
                          return;
                        }
                        setDeleteConfirmOpen(true);
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>લોગો ડિલીટ કરો</span>
                    </button>
                  )}
                </div>
              </div>
              {isSelectedLogoLocked && (
                <p className="text-[11px] font-bold text-amber-900 bg-amber-100/90 border border-amber-300 rounded-xl px-3 py-2">
                  આ લોગો Locked છે — બદલવા અથવા ડિલીટ કરવા માટે પહેલા Unlock બટન દબાવો.
                </p>
              )}

              {/* Upload Progress */}
              {saving && uploadPct > 0 && uploadPct < 100 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold text-[#4975B9]">
                    <span>Firebase Storage Upload...</span>
                    <span>{uploadPct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#EEF3FC] overflow-hidden">
                    <div
                      className="h-full bg-[#4975B9] transition-all duration-200"
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Interactive Editor Workspace + Live Card Preview */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                {/* Interactive Canvas / Drag & Crop Stage */}
                <div className="md:col-span-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#121B30]">
                      લોગો એડજસ્ટ કરો
                    </span>

                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EEF3FC] border border-[#ACC0ED]/60">
                      <button
                        type="button"
                        onClick={() => setStageMode('move')}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                          stageMode === 'move'
                            ? 'bg-white text-[#121B30] shadow-xs'
                            : 'text-[#121B30]/70'
                        }`}
                      >
                        <Move className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>લોગો ખસેડો</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStageMode('crop')}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                          stageMode === 'crop'
                            ? 'bg-white text-[#121B30] shadow-xs'
                            : 'text-[#121B30]/70'
                        }`}
                      >
                        <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ક્રોપ કરો</span>
                      </button>
                    </div>
                  </div>

                  {/* Interactive Touch & Pointer Preview Box */}
                  <div
                    ref={stageRef}
                    data-testid="logo-editor-stage"
                    onPointerDown={handleStagePointerDown}
                    onPointerMove={handleStagePointerMove}
                    onPointerUp={handleStagePointerUp}
                    onPointerCancel={handleStagePointerUp}
                    className={`relative aspect-square w-full max-w-[320px] mx-auto rounded-[28px] border-2 border-[#4975B9]/40 overflow-hidden select-none shadow-inner ${
                      stageMode === 'move' && hasLogoInDraft
                        ? 'cursor-grab active:cursor-grabbing touch-none'
                        : ''
                    } ${
                      transparentChecker
                        ? 'bg-[radial-gradient(#CBD5E1_1px,transparent_1px)] [background-size:14px_14px] bg-white'
                        : 'bg-[#121B30]'
                    }`}
                  >
                    {!hasLogoInDraft ? (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-6 text-center cursor-pointer hover:bg-[#EEF3FC]/60 transition-colors"
                      >
                        <span className="w-16 h-16 rounded-3xl bg-[#EEF3FC] border border-[#ACC0ED] flex items-center justify-center text-[#4975B9]">
                          <ImagePlus className="w-8 h-8" aria-hidden="true" />
                        </span>
                        <span className="text-sm font-extrabold text-[#121B30]">
                          લોગો ઉમેરો
                        </span>
                        <span className="text-[11px] text-[#121B30]/65">
                          PNG, Transparent PNG, JPG, JPEG, WEBP (Mobile / Computer)
                        </span>
                      </button>
                    ) : stageMode === 'crop' ? (
                      <div className="relative w-full h-full flex items-center justify-center p-4 bg-[#121B30]/10">
                        <div className="relative w-full h-full flex items-center justify-center">
                          <img
                            src={activePreviewUrl}
                            alt="Crop source"
                            draggable={false}
                            className="max-w-full max-h-full object-contain select-none pointer-events-none"
                          />
                          {/* Visual Crop Window Overlay */}
                          <div
                            aria-hidden="true"
                            className="absolute border-2 border-[#41D181] bg-[#41D181]/10 shadow-[0_0_0_9999px_rgba(18,27,48,0.45)] pointer-events-none rounded-lg"
                            style={{
                              left: `${adj.crop.x * 100}%`,
                              top: `${adj.crop.y * 100}%`,
                              width: `${adj.crop.width * 100}%`,
                              height: `${adj.crop.height * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <AdjustedServiceLogo
                        logoUrl={activePreviewUrl}
                        adjustment={adj}
                        alt={customName || selectedTarget.displayName}
                      />
                    )}
                  </div>

                  {/* Background Checker / Dark Toggle + Drag Helper */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#121B30]/70">
                    <span>
                      {stageMode === 'move'
                        ? 'ટચ અથવા માઉસથી લોગોને કોઈપણ જગ્યાએ ખસેડો'
                        : 'નીચેના સ્લાઇડરથી ક્રોપ એરિયા સેટ કરો'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTransparentChecker((v) => !v)}
                      className="px-2.5 py-1 rounded-lg bg-[#EEF3FC] border border-[#ACC0ED] font-bold text-[#121B30] cursor-pointer"
                    >
                      BG: {transparentChecker ? 'Transparent Grid' : 'Dark Navy'}
                    </button>
                  </div>

                  {/* Live Storefront Card Preview BEFORE Saving */}
                  <div className="rounded-2xl bg-[#F5F8FE] border border-[#ACC0ED] p-3.5 space-y-2.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4975B9]">
                      Live Preview · સેવ કર્યા પહેલા પ્રીવ્યૂ
                    </p>
                    <div className="rounded-2xl bg-white border border-[#ACC0ED]/80 p-3 flex items-center gap-3 shadow-xs">
                      {selectedTarget.targetType === 'category' && selectedTarget.categoryRef ? (
                        <CategoryLogo
                          category={{
                            ...selectedTarget.categoryRef,
                            name: customName || selectedTarget.displayName,
                          }}
                          logoOverride={previewRecord}
                          size="medium"
                          disableAnimation
                        />
                      ) : selectedTarget.serviceRef ? (
                        <ServiceIcon
                          service={{
                            ...selectedTarget.serviceRef,
                            name: customName || selectedTarget.displayName,
                          }}
                          logoOverride={previewRecord}
                          size="md"
                        />
                      ) : null}
                      <div className="min-w-0">
                        <p className="font-display font-extrabold text-sm text-[#121B30] truncate">
                          {customName || selectedTarget.displayName}
                        </p>
                        <p className="text-[11px] text-[#121B30]/60 truncate">
                          {selectedTarget.subtitle}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Panel: Touch-Friendly iOS Adjustment Controls */}
                <div className="md:col-span-6 space-y-4">
                  {/* Size Quick Buttons (સાઇઝ નાની કરો / સાઇઝ મોટી કરો) & Aspect Lock */}
                  <div className="rounded-2xl bg-[#F8FAFF] border border-[#ACC0ED]/70 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#121B30]">
                        સાઇઝ અને પહોળાઈ/ઊંચાઈ (Size, Width &amp; Height)
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleAspectLock}
                        className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                          adj.aspectLocked
                            ? 'bg-[#121B30] text-white border-[#121B30]'
                            : 'bg-white text-[#121B30] border-[#ACC0ED]'
                        }`}
                      >
                        {adj.aspectLocked ? (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{adj.aspectLocked ? 'Aspect Locked' : 'Free Ratio'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        onClick={() => setAdj((prev) => resizeLogoAdjustment(prev, -8))}
                        className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-[#EEF3FC] border border-[#ACC0ED] text-xs font-bold text-[#121B30] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Minimize2 className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                        <span>સાઇઝ નાની કરો</span>
                      </button>
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        onClick={() => setAdj((prev) => resizeLogoAdjustment(prev, 8))}
                        className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-[#EEF3FC] border border-[#ACC0ED] text-xs font-bold text-[#121B30] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Maximize2 className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                        <span>સાઇઝ મોટી કરો</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between text-[11px] font-semibold text-[#121B30]">
                          <span>Width (પહોળાઈ)</span>
                          <span className="font-mono-tabular">{adj.widthPercent}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={160}
                          step={1}
                          disabled={!hasLogoInDraft}
                          value={adj.widthPercent}
                          onChange={(e) =>
                            setAdj((prev) =>
                              updateLogoDimension(prev, 'width', Number(e.target.value))
                            )
                          }
                          className="w-full accent-[#4975B9] cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] font-semibold text-[#121B30]">
                          <span>Height (ઊંચાઈ)</span>
                          <span className="font-mono-tabular">{adj.heightPercent}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={160}
                          step={1}
                          disabled={!hasLogoInDraft}
                          value={adj.heightPercent}
                          onChange={(e) =>
                            setAdj((prev) =>
                              updateLogoDimension(prev, 'height', Number(e.target.value))
                            )
                          }
                          className="w-full accent-[#4975B9] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Zoom & Rotate Controls */}
                  <div className="rounded-2xl bg-[#F8FAFF] border border-[#ACC0ED]/70 p-3.5 space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-extrabold text-[#121B30]">
                        <span>ઝૂમ (Zoom In / Out)</span>
                        <span className="font-mono-tabular text-[#4975B9]">
                          {adj.zoom.toFixed(2)}x
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!hasLogoInDraft}
                          aria-label="Zoom out"
                          onClick={() => setAdj((prev) => stepLogoZoom(prev, -0.15))}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center text-[#121B30] hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <input
                          type="range"
                          min={0.4}
                          max={3.0}
                          step={0.05}
                          disabled={!hasLogoInDraft}
                          value={adj.zoom}
                          onChange={(e) =>
                            setAdj((prev) => ({
                              ...prev,
                              zoom: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-[#4975B9] cursor-pointer"
                        />
                        <button
                          type="button"
                          disabled={!hasLogoInDraft}
                          aria-label="Zoom in"
                          onClick={() => setAdj((prev) => stepLogoZoom(prev, 0.15))}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center text-[#121B30] hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#ACC0ED]/50">
                      <div className="flex items-center justify-between text-xs font-extrabold text-[#121B30]">
                        <span>રોટેટ (Rotate)</span>
                        <span className="font-mono-tabular text-[#4975B9]">
                          {adj.rotation}°
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!hasLogoInDraft}
                          aria-label="Rotate left 90 degrees"
                          onClick={() => setAdj((prev) => stepLogoRotation(prev, -90))}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center text-[#121B30] hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          disabled={!hasLogoInDraft}
                          value={adj.rotation}
                          onChange={(e) =>
                            setAdj((prev) => ({
                              ...prev,
                              rotation: normalizeLogoRotation(Number(e.target.value)),
                            }))
                          }
                          className="flex-1 accent-[#4975B9] cursor-pointer"
                        />
                        <button
                          type="button"
                          disabled={!hasLogoInDraft}
                          aria-label="Rotate right 90 degrees"
                          onClick={() => setAdj((prev) => stepLogoRotation(prev, 90))}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center text-[#121B30] hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Position Nudge Pad (લોગો ખસેડો) */}
                  <div className="rounded-2xl bg-[#F8FAFF] border border-[#ACC0ED]/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-extrabold text-[#121B30]">
                      <span>લોગો ખસેડો (Position X / Y)</span>
                      <span className="font-mono-tabular text-[11px] text-[#4975B9]">
                        X: {adj.offsetX}% · Y: {adj.offsetY}%
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        aria-label="Move left"
                        onClick={() =>
                          setAdj((prev) => ({
                            ...prev,
                            offsetX: clampLogoOffset(prev.offsetX - 4),
                          }))
                        }
                        className="min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        aria-label="Move up"
                        onClick={() =>
                          setAdj((prev) => ({
                            ...prev,
                            offsetY: clampLogoOffset(prev.offsetY - 4),
                          }))
                        }
                        className="min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        onClick={() => setAdj((prev) => ({ ...prev, offsetX: 0, offsetY: 0 }))}
                        className="min-h-[44px] rounded-xl bg-[#EEF3FC] border border-[#ACC0ED] text-[11px] font-bold text-[#121B30] cursor-pointer disabled:opacity-50"
                      >
                        Center
                      </button>
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        aria-label="Move down"
                        onClick={() =>
                          setAdj((prev) => ({
                            ...prev,
                            offsetY: clampLogoOffset(prev.offsetY + 4),
                          }))
                        }
                        className="min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!hasLogoInDraft}
                        aria-label="Move right"
                        onClick={() =>
                          setAdj((prev) => ({
                            ...prev,
                            offsetX: clampLogoOffset(prev.offsetX + 4),
                          }))
                        }
                        className="min-h-[44px] rounded-xl bg-white border border-[#ACC0ED] flex items-center justify-center hover:bg-[#EEF3FC] cursor-pointer disabled:opacity-50"
                      >
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Crop Sliders & Presets (ક્રોપ કરો) */}
                  <div className="rounded-2xl bg-[#F8FAFF] border border-[#ACC0ED]/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#121B30]">
                        ક્રોપ કરો (Crop Image)
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!hasLogoInDraft}
                          onClick={() =>
                            setAdj((prev) => applyLogoCropAndRefit(prev, DEFAULT_SERVICE_LOGO_CROP))
                          }
                          className="px-2 py-1 rounded-lg bg-white border border-[#ACC0ED] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Full
                        </button>
                        <button
                          type="button"
                          disabled={!hasLogoInDraft}
                          onClick={() =>
                            setAdj((prev) =>
                              applyLogoCropAndRefit(prev, {
                                x: 0.12,
                                y: 0.12,
                                width: 0.76,
                                height: 0.76,
                              })
                            )
                          }
                          className="px-2 py-1 rounded-lg bg-white border border-[#ACC0ED] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Tight
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                      <div>
                        <span className="font-semibold text-[#121B30]">
                          Left ({Math.round(adj.crop.x * 100)}%)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={0.8}
                          step={0.01}
                          disabled={!hasLogoInDraft}
                          value={adj.crop.x}
                          onChange={(e) => {
                            const nextX = Number(e.target.value);
                            setAdj((prev) =>
                              applyLogoCropAndRefit(
                                prev,
                                clampLogoCrop({
                                  ...prev.crop,
                                  x: nextX,
                                  width: Math.min(prev.crop.width, 1 - nextX),
                                })
                              )
                            );
                          }}
                          className="w-full accent-[#4975B9] cursor-pointer"
                        />
                      </div>
                      <div>
                        <span className="font-semibold text-[#121B30]">
                          Top ({Math.round(adj.crop.y * 100)}%)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={0.8}
                          step={0.01}
                          disabled={!hasLogoInDraft}
                          value={adj.crop.y}
                          onChange={(e) => {
                            const nextY = Number(e.target.value);
                            setAdj((prev) =>
                              applyLogoCropAndRefit(
                                prev,
                                clampLogoCrop({
                                  ...prev.crop,
                                  y: nextY,
                                  height: Math.min(prev.crop.height, 1 - nextY),
                                })
                              )
                            );
                          }}
                          className="w-full accent-[#4975B9] cursor-pointer"
                        />
                      </div>
                      <div>
                        <span className="font-semibold text-[#121B30]">
                          Crop W ({Math.round(adj.crop.width * 100)}%)
                        </span>
                        <input
                          type="range"
                          min={0.15}
                          max={1}
                          step={0.01}
                          disabled={!hasLogoInDraft}
                          value={adj.crop.width}
                          onChange={(e) =>
                            setAdj((prev) =>
                              applyLogoCropAndRefit(prev, {
                                ...prev.crop,
                                width: Number(e.target.value),
                              })
                            )
                          }
                          className="w-full accent-[#4975B9] cursor-pointer"
                        />
                      </div>
                      <div>
                        <span className="font-semibold text-[#121B30]">
                          Crop H ({Math.round(adj.crop.height * 100)}%)
                        </span>
                        <input
                          type="range"
                          min={0.15}
                          max={1}
                          step={0.01}
                          disabled={!hasLogoInDraft}
                          value={adj.crop.height}
                          onChange={(e) =>
                            setAdj((prev) =>
                              applyLogoCropAndRefit(prev, {
                                ...prev.crop,
                                height: Number(e.target.value),
                              })
                            )
                          }
                          className="w-full accent-[#4975B9] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Action Bar: Save / Replace / Reset / Delete */}
              <div className="pt-4 border-t border-[#ACC0ED]/60 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="logo-reset-btn"
                    disabled={!hasLogoInDraft || saving}
                    onClick={handleResetAdjustments}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#EEF3FC] hover:bg-[#ACC0ED]/50 border border-[#ACC0ED] text-xs font-bold text-[#121B30] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white hover:bg-[#EEF3FC] border border-[#ACC0ED] text-xs font-bold text-[#121B30] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                    <span>{hasLogoInDraft ? 'લોગો બદલો' : 'લોગો ઉમેરો'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="logo-save-btn"
                  disabled={saving}
                  onClick={handleSave}
                  className="min-h-[46px] px-6 py-2.5 rounded-2xl bg-[#121B30] hover:bg-[#4975B9] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60 transition-all active:scale-[0.98]"
                >
                  {saving ? (
                    <BouncingDots size="sm" variant="white" label="સેવ થઈ રહ્યું છે..." />
                  ) : (
                    <>
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>ફેરફાર સેવ કરો</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Delete Confirmation Modal */}
      <AdminDeleteConfirmModal
        open={deleteConfirmOpen}
        title="લોગો ડિલીટ કરો?"
        itemName={customName || selectedTarget?.displayName || 'Custom Logo'}
        itemTypeLabel={selectedTarget?.targetType === 'category' ? 'Homepage Card Logo' : 'Service Logo'}
        description={
          selectedTarget
            ? `શું તમે "${customName || selectedTarget.displayName}" નો કસ્ટમ લોગો કાયમી ડિલીટ કરવા માંગો છો? તે પછી ડિફોલ્ટ આઇકોન/ફોટો દેખાશે.`
            : ''
        }
        imageUrl={activePreviewUrl}
        confirmLabel="લોગો ડિલીટ કરો"
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeleteConfirmOpen(false);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
