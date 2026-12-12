import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ImagePlus,
  Images,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { updateSiteSettings } from '../../services/firebaseService';
import type {
  ServiceItem,
  SiteSettings,
  WebsiteSectionPhotos,
  WebsiteSliderItem,
} from '../../types/design';
import { normalizeCategoryConfigList } from '../../utils/categoryUtils';
import { cleanGalleryItems } from '../../utils/galleryUtils';
import {
  deleteAdminWebsitePhoto,
  fetchAdminMediaStorageStatus,
  formatStorageUploadError,
  preloadAndVerifyImageUrl,
  uploadAdminWebsiteMedia,
  uploadMultipleMediaFiles,
  type AdminMediaFolder,
  type BatchUploadItemState,
  type MediaStorageStatus,
} from '../../utils/mediaUpload';
import {
  applySlotUrlWithBackup,
  getPersistedSlotUrl,
  restoreSlotFromBackup,
} from '../../utils/permanentMediaUtils';
import { OFFICIAL_OWNER_EMAIL, OFFICIAL_OWNER_NAME } from '../../utils/profileUtils';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';

interface AdminWebsitePhotosPanelProps {
  mode?: 'website-photos';
  settings: SiteSettings;
  services?: ServiceItem[];
}

interface SlotUploadStatus {
  percent: number;
  uploading: boolean;
  previewUrl?: string;
  error?: string;
  failedFile?: File;
}

function cleanSliderItems(items: WebsiteSliderItem[] | undefined): WebsiteSliderItem[] {
  if (!Array.isArray(items)) return [];
  return [...items]
    .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
    .map((item, idx) => ({
      id: String(item.id || `slide-${idx + 1}`).slice(0, 64),
      title: String(item.title || '').trim().slice(0, 100),
      subtitle: String(item.subtitle || '').trim().slice(0, 180),
      imageUrl: String(item.imageUrl || '').trim().slice(0, 1000),
      linkUrl: String(item.linkUrl || '').trim().slice(0, 300),
      enabled: item.enabled !== false,
      displayOrder: idx + 1,
    }));
}

function cleanSectionPhotos(photos: WebsiteSectionPhotos | undefined): WebsiteSectionPhotos {
  return {
    aboutImageUrl: String(photos?.aboutImageUrl || '').trim().slice(0, 1000),
    whatsappBannerUrl: String(photos?.whatsappBannerUrl || '').trim().slice(0, 1000),
    categoryFallbackUrl: String(photos?.categoryFallbackUrl || '').trim().slice(0, 1000),
  };
}

function normalizeFormSettings(raw: SiteSettings): SiteSettings {
  return {
    ...raw,
    sliderImages: cleanSliderItems(raw.sliderImages),
    galleryImages: cleanGalleryItems(raw.galleryImages),
    sectionPhotos: cleanSectionPhotos(raw.sectionPhotos),
    categories: normalizeCategoryConfigList(raw.categories),
  };
}

export const AdminWebsitePhotosPanel: React.FC<AdminWebsitePhotosPanelProps> = ({
  settings,
}) => {
  const { startLoading, stopLoading } = useLoading();
  const [formSettings, setFormSettings] = useState<SiteSettings>(() =>
    normalizeFormSettings(settings)
  );
  const latestSettingsRef = useRef<SiteSettings>(formSettings);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Concurrent per-slot upload states (supports simultaneous photo uploads with 0–100% progress)
  const [slotUploads, setSlotUploads] = useState<Record<string, SlotUploadStatus>>({});
  const [sliderBatchItems, setSliderBatchItems] = useState<BatchUploadItemState[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add Slider Photo Form
  const [newSliderTitle, setNewSliderTitle] = useState('');
  const [newSliderSubtitle, setNewSliderSubtitle] = useState('');
  const [newSliderUrl, setNewSliderUrl] = useState('');

  const [urlInputs, setUrlInputs] = useState<Record<string, string>>({});
  const [storageStatus, setStorageStatus] = useState<MediaStorageStatus | null>(null);
  const [probingStorage, setProbingStorage] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAdminMediaStorageStatus(false).then((status) => {
      if (active && status) {
        setStorageStatus(status);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTestR2Connection = async () => {
    if (probingStorage) return;
    setProbingStorage(true);
    try {
      const status = await fetchAdminMediaStorageStatus(true);
      setStorageStatus(status);
    } finally {
      setProbingStorage(false);
    }
  };

  useEffect(() => {
    const normalized = normalizeFormSettings(settings);
    latestSettingsRef.current = normalized;
    setFormSettings(normalized);
  }, [settings]);

  const sliderList = useMemo(
    () => cleanSliderItems(formSettings.sliderImages),
    [formSettings.sliderImages]
  );
  const categoriesList = useMemo(
    () => normalizeCategoryConfigList(formSettings.categories),
    [formSettings.categories]
  );

  // Serialized Firestore settings update so parallel uploads never overwrite each other
  const enqueueSiteMutation = (
    mutator: (current: SiteSettings) => SiteSettings,
    message: string,
    loadingLabel = 'Saving photo to website...'
  ): Promise<boolean> => {
    const run = async (): Promise<boolean> => {
      const token = startLoading(loadingLabel);
      setSaving(true);
      setErrorMsg(null);
      try {
        const nextNormalized = normalizeFormSettings(mutator(latestSettingsRef.current));
        await updateSiteSettings(nextNormalized);
        latestSettingsRef.current = nextNormalized;
        setFormSettings(nextNormalized);
        if (message) {
          setStatusMsg(message);
        }
        return true;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save photo URL to Firestore.');
        return false;
      } finally {
        setSaving(false);
        stopLoading(token);
      }
    };

    const resultPromise = writeQueueRef.current.then(run, run);
    writeQueueRef.current = resultPromise.then(
      () => undefined,
      () => undefined
    );
    return resultPromise;
  };

  const persistSiteUpdate = (
    nextSettings: SiteSettings,
    message: string,
    loadingLabel = 'Saving website photos...'
  ) => enqueueSiteMutation(() => nextSettings, message, loadingLabel);

  // Automatic Upload & Immediate Save for Permanent Slots & Category Logos
  const handleAutoSlotUpload = async (params: {
    file: File;
    folder: AdminMediaFolder;
    slotKey: string;
    label: string;
  }) => {
    const { file, folder, slotKey, label } = params;
    if (slotUploads[slotKey]?.uploading) return;

    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore object URL fallback
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setSlotUploads((prev) => ({
      ...prev,
      [slotKey]: { percent: 2, uploading: true, previewUrl },
    }));

    try {
      const res = await uploadAdminWebsiteMedia({
        file,
        folder,
        kind: 'photo',
        onProgress: (pct) => {
          setSlotUploads((prev) => ({
            ...prev,
            [slotKey]: {
              ...(prev[slotKey] || { previewUrl }),
              percent: pct,
              uploading: true,
            },
          }));
        },
      });

      setSlotUploads((prev) => ({
        ...prev,
        [slotKey]: {
          ...(prev[slotKey] || { previewUrl }),
          percent: 100,
          uploading: true,
        },
      }));

      const saved = await enqueueSiteMutation(
        (current) => applySlotUrlWithBackup(current, slotKey, res.url).nextSettings,
        `${label} uploaded (100%) and saved live automatically!`,
        `Saving ${label}...`
      );

      if (saved) {
        setUrlInputs((prev) => ({ ...prev, [slotKey]: res.url }));
      }

      setSlotUploads((prev) => {
        const next = { ...prev };
        if (next[slotKey]?.previewUrl) {
          URL.revokeObjectURL(next[slotKey].previewUrl!);
        }
        delete next[slotKey];
        return next;
      });
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setSlotUploads((prev) => ({
        ...prev,
        [slotKey]: {
          percent: 0,
          uploading: false,
          previewUrl,
          error: msg,
          failedFile: file,
        },
      }));
      setErrorMsg(`${label}: ${msg}`);
    }
  };

  const handleApplyUrlInput = async (slotKey: string, label: string) => {
    const raw = (urlInputs[slotKey] ?? '').trim();
    const token = startLoading('Updating photo URL...');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (raw) {
        const ok = await preloadAndVerifyImageUrl(raw);
        if (!ok) {
          setErrorMsg(`The URL for ${label} could not load a valid photo.`);
          return;
        }
      }
      await enqueueSiteMutation(
        (current) => applySlotUrlWithBackup(current, slotKey, raw).nextSettings,
        raw ? `${label} URL verified and saved live!` : `Cleared ${label}.`
      );
    } finally {
      stopLoading(token);
    }
  };

  const handleRestoreBackupSlot = async (slotKey: string, label: string) => {
    const backupUrl = String(latestSettingsRef.current.mediaBackups?.[slotKey] || '').trim();
    if (!backupUrl || saving) return;

    await enqueueSiteMutation(
      (current) => restoreSlotFromBackup(current, slotKey) || current,
      `Restored previous ${label} from backup!`
    );
  };

  const handleDirectMediaUpload = async (params: {
    files: FileList | null;
    folder: AdminMediaFolder;
    slotKey: string;
    onUploaded: (url: string) => Promise<void> | void;
  }) => {
    const file = params.files?.[0];
    if (!file || slotUploads[params.slotKey]?.uploading) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setSlotUploads((prev) => ({
      ...prev,
      [params.slotKey]: { percent: 3, uploading: true },
    }));

    try {
      const res = await uploadAdminWebsiteMedia({
        file,
        folder: params.folder,
        kind: 'photo',
        onProgress: (pct) => {
          setSlotUploads((prev) => ({
            ...prev,
            [params.slotKey]: { percent: pct, uploading: true },
          }));
        },
      });
      setSlotUploads((prev) => ({
        ...prev,
        [params.slotKey]: { percent: 100, uploading: true },
      }));
      await params.onUploaded(res.url);
      setSlotUploads((prev) => {
        const copy = { ...prev };
        delete copy[params.slotKey];
        return copy;
      });
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setSlotUploads((prev) => ({
        ...prev,
        [params.slotKey]: {
          percent: 0,
          uploading: false,
          error: msg,
          failedFile: file,
        },
      }));
      setErrorMsg(msg);
    }
  };

  const handleAddSlidersByUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    setErrorMsg(null);
    setStatusMsg(null);

    const baseTitle = newSliderTitle.trim();
    const baseSubtitle = newSliderSubtitle.trim();

    let uploadedCount = 0;
    const results = await uploadMultipleMediaFiles({
      files: fileArray,
      folder: 'slider',
      concurrency: 3,
      onItemUpdate: (updated) => {
        setSliderBatchItems((prev) => {
          const exists = prev.some((item) => item.id === updated.id);
          if (!exists) return [...prev, updated];
          return prev.map((item) => (item.id === updated.id ? updated : item));
        });
      },
      onItemSuccess: async (item) => {
        if (!item.url) return;
        const slideTitle =
          baseTitle ||
          item.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60) ||
          'Featured Studio Showcase';
        const nextSlide: WebsiteSliderItem = {
          id: `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          title: slideTitle,
          subtitle: baseSubtitle,
          imageUrl: item.url,
          linkUrl: '#services',
          enabled: true,
          displayOrder: (latestSettingsRef.current.sliderImages?.length || 0) + 1,
        };
        uploadedCount += 1;
        await enqueueSiteMutation(
          (current) => ({
            ...current,
            sliderImages: [...cleanSliderItems(current.sliderImages), nextSlide],
          }),
          `Uploaded & published ${uploadedCount} slider banner${uploadedCount > 1 ? 's' : ''} live!`
        );
      },
    });

    if (results.every((r) => r.status === 'done')) {
      setNewSliderTitle('');
      setNewSliderSubtitle('');
      setNewSliderUrl('');
      window.setTimeout(() => setSliderBatchItems([]), 2500);
    }
  };

  const handleAddSliderByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newSliderUrl.trim();
    if (!raw) {
      setErrorMsg('Upload a slider photo from gallery or paste an image URL.');
      return;
    }
    const ok = await preloadAndVerifyImageUrl(raw);
    if (!ok) {
      setErrorMsg('Slider URL could not load a valid photo.');
      return;
    }
    const title = newSliderTitle.trim() || 'Featured Studio Showcase';
    const nextSlide: WebsiteSliderItem = {
      id: `slide-${Date.now().toString(36)}`,
      title,
      subtitle: newSliderSubtitle.trim(),
      imageUrl: raw,
      linkUrl: '#services',
      enabled: true,
      displayOrder: sliderList.length + 1,
    };
    await enqueueSiteMutation(
      (current) => ({
        ...current,
        sliderImages: [...cleanSliderItems(current.sliderImages), nextSlide],
      }),
      `Added slider photo "${title}".`
    );
    setNewSliderTitle('');
    setNewSliderSubtitle('');
    setNewSliderUrl('');
  };

  const renderSlotUploadFeedback = (
    slotKey: string,
    retryHandler?: (file: File) => void
  ) => {
    const state = slotUploads[slotKey];
    if (!state) return null;

    if (state.uploading) {
      return (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#000000]">
            <BouncingDots size="xs" variant="brand" label={`Uploading ${state.percent}%`} />
            <span className="font-mono-tabular font-extrabold text-[#4975B9]">{state.percent}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#ACC0ED]/35 overflow-hidden border border-[#ACC0ED]">
            <div
              className="h-full bg-[#4975B9] transition-all duration-150"
              style={{ width: `${Math.max(5, state.percent)}%` }}
            />
          </div>
        </div>
      );
    }

    if (state.error) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5 text-[11px]">
          <span className="text-rose-700 font-medium">{state.error}</span>
          {state.failedFile && retryHandler && (
            <button
              type="button"
              onClick={() => retryHandler(state.failedFile!)}
              className="inline-flex items-center gap-1 font-bold text-[#000000] hover:text-[#4975B9] hover:underline cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3 text-[#4975B9]" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      );
    }

    return null;
  };

  const renderAutoUploadSlot = (config: {
    slotKey: string;
    title: string;
    subtitle: string;
    folder: AdminMediaFolder;
    previewAspectClass?: string;
    icon: React.ReactNode;
    isContain?: boolean;
  }) => {
    const persistedUrl = getPersistedSlotUrl(formSettings, config.slotKey);
    const uploadState = slotUploads[config.slotKey];
    const displayUrl = uploadState?.previewUrl || persistedUrl;
    const backupUrl = String(formSettings.mediaBackups?.[config.slotKey] || '').trim();
    const urlDraftValue = urlInputs[config.slotKey] ?? persistedUrl;
    const isSlotBusy = Boolean(uploadState?.uploading);

    return (
      <div className="gd-card rounded-2xl p-4 sm:p-5 space-y-3.5 flex flex-col justify-between transition-all">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#000000]">
                <span className="text-[#4975B9]">{config.icon}</span>
                <span>{config.title}</span>
                {isSlotBusy && (
                  <span className="px-2 py-0.5 rounded-md bg-[#ACC0ED]/35 border border-[#4975B9] text-[10px] font-extrabold text-[#4975B9]">
                    Auto-Saving...
                  </span>
                )}
              </div>
              <p className="text-xs text-[#000000]/70 mt-0.5">{config.subtitle}</p>
            </div>

            {backupUrl && !isSlotBusy && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRestoreBackupSlot(config.slotKey, config.title)}
                title="Restore previous backed-up image"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4975B9] hover:text-[#000000] cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Restore Previous</span>
              </button>
            )}
          </div>

          <div
            className={`rounded-xl overflow-hidden bg-[#ACC0ED]/20 border border-[#ACC0ED] flex items-center justify-center ${
              config.previewAspectClass || 'h-40'
            }`}
          >
            <SafeImage
              src={displayUrl}
              alt={config.title}
              className={`w-full h-full ${
                config.slotKey === 'paymentQr' && displayUrl
                  ? 'object-contain p-1.5 bg-white'
                  : config.isContain
                    ? 'object-contain p-2'
                    : 'object-cover'
              }`}
              fallbackLabel={`No ${config.title} uploaded`}
            />
          </div>

          {renderSlotUploadFeedback(config.slotKey, (retryFile) => {
            void handleAutoSlotUpload({
              file: retryFile,
              folder: config.folder,
              slotKey: config.slotKey,
              label: config.title,
            });
          })}
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex flex-col sm:flex-row gap-2">
            <label
              className={`gd-glow-btn-royal h-10 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                isSlotBusy ? 'opacity-70 pointer-events-none' : ''
              }`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>
                {isSlotBusy
                  ? `Uploading ${uploadState?.percent ?? 0}%`
                  : persistedUrl
                    ? 'Change Photo'
                    : 'Upload Photo'}
              </span>
              <input
                type="file"
                disabled={isSlotBusy}
                accept="image/*"
                onChange={(e) => {
                  const selected = e.target.files?.[0];
                  if (selected) {
                    void handleAutoSlotUpload({
                      file: selected,
                      folder: config.folder,
                      slotKey: config.slotKey,
                      label: config.title,
                    });
                  }
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>

            <div className="flex flex-1 gap-1.5 min-w-0">
              <input
                type="text"
                value={urlDraftValue}
                onChange={(e) =>
                  setUrlInputs((prev) => ({ ...prev, [config.slotKey]: e.target.value }))
                }
                placeholder="Or paste photo URL..."
                aria-label={`${config.title} URL`}
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
              <button
                type="button"
                disabled={saving || isSlotBusy}
                onClick={() => void handleApplyUrlInput(config.slotKey, config.title)}
                className="gd-glow-btn-blue h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Apply</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="gd-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[#4975B9] text-xs font-bold uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Automatic Fast Media Upload System</span>
                </div>
                <h3 className="font-display font-bold text-xl text-[#000000] mt-0.5">
                  Manage Brand Logos, Owner Photo &amp; Website Banners
                </h3>
                <p className="text-xs sm:text-sm text-[#000000]/75 mt-1">
                  Select any photo from mobile gallery or desktop to automatically optimize (WebP + resize), upload (0%–100%), and save live to Firebase with instant backup rollback.
                </p>
                {storageStatus && (
                  <div className="mt-1.5 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#000000]/65">
                      <span>
                        Active Media Storage:{' '}
                        <strong className="text-[#000000]">
                          {storageStatus.storageMode === 'firebase'
                            ? 'Firebase Storage Cloud'
                            : storageStatus.storageMode === 'r2'
                              ? `Cloudflare R2 Cloud${storageStatus.bucketName ? ` (${storageStatus.bucketName})` : ''}`
                              : 'Studio Server Storage'}
                        </strong>
                      </span>
                      {storageStatus.storageMode === 'r2' && (
                        <button
                          type="button"
                          disabled={probingStorage}
                          onClick={() => void handleTestR2Connection()}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ACC0ED]/30 border border-[#4975B9]/40 text-[10px] font-bold text-[#121B30] hover:bg-[#4975B9] hover:text-white cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${probingStorage ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>{probingStorage ? 'Testing R2...' : 'Test R2 Connection'}</span>
                        </button>
                      )}
                    </div>
                    {storageStatus.warnings.length > 0 && (
                      <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                        {storageStatus.warnings[0]}
                      </p>
                    )}
                    {storageStatus.probe && (
                      <p
                        className={`text-[11px] font-semibold rounded-lg px-2.5 py-1 border ${
                          storageStatus.probe.ok
                            ? 'text-[#000000] bg-[#41D181]/20 border-[#41D181]'
                            : 'text-rose-700 bg-rose-50 border-rose-200'
                        }`}
                      >
                        {storageStatus.probe.message}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {statusMsg && (
              <p className="text-xs font-semibold text-[#000000] bg-[#41D181]/20 border border-[#41D181] rounded-xl px-3 py-2 inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#000000]" aria-hidden="true" />
                <span>{statusMsg}</span>
              </p>
            )}
            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"
              >
                {errorMsg}
              </p>
            )}
          </div>

      {/* Primary Website & Official Owner Slots (Automatic Upload & Immediate Save) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {renderAutoUploadSlot({
          slotKey: 'brandLogo',
          title: 'Brand Logo',
          subtitle: 'Displayed in Header, Footer, Menu & Admin Console (object-contain).',
          folder: 'brand',
          previewAspectClass: 'h-36',
          isContain: true,
          icon: <Sparkles className="w-4 h-4" aria-hidden="true" />,
        })}

        {renderAutoUploadSlot({
          slotKey: 'ownerProfilePhoto',
          title: `Owner Profile Photo (${OFFICIAL_OWNER_NAME})`,
          subtitle: `Official Website Owner card only (${OFFICIAL_OWNER_EMAIL}).`,
          folder: 'owner',
          previewAspectClass: 'h-36',
          isContain: true,
          icon: <UserCheck className="w-4 h-4" aria-hidden="true" />,
        })}

        {renderAutoUploadSlot({
          slotKey: 'homeBanner',
          title: 'Home Page Hero Banner',
          subtitle: 'Featured studio banner photo shown on the main Homepage.',
          folder: 'banner',
          previewAspectClass: 'h-36',
          icon: <ImagePlus className="w-4 h-4" aria-hidden="true" />,
        })}

        {renderAutoUploadSlot({
          slotKey: 'aboutPhoto',
          title: 'About Studio Photo',
          subtitle: 'Displayed in the About Us section on the Homepage.',
          folder: 'sections',
          previewAspectClass: 'h-36',
          icon: <Images className="w-4 h-4" aria-hidden="true" />,
        })}

        {renderAutoUploadSlot({
          slotKey: 'whatsappBanner',
          title: 'WhatsApp Promo Banner Photo',
          subtitle: 'Shown inside the Custom / Direct WhatsApp Design Notice banner.',
          folder: 'sections',
          previewAspectClass: 'h-36',
          icon: <ImagePlus className="w-4 h-4" aria-hidden="true" />,
        })}

        {renderAutoUploadSlot({
          slotKey: 'paymentQr',
          title: 'UPI Payment QR Code Photo',
          subtitle: 'Shown to customers on Checkout & Scan & Pay page.',
          folder: 'qr',
          previewAspectClass: 'h-36',
          isContain: true,
          icon: <QrCode className="w-4 h-4" aria-hidden="true" />,
        })}

        {renderAutoUploadSlot({
          slotKey: 'categoryFallback',
          title: 'Category Card Fallback Photo',
          subtitle: 'Backup artwork for custom categories without a dedicated logo.',
          folder: 'sections',
          previewAspectClass: 'h-36',
          isContain: true,
          icon: <Images className="w-4 h-4" aria-hidden="true" />,
        })}
      </div>

      {/* Category Card Logos (Automatic Immediate Save + Backup/Restore + Delete) */}
      <div className="gd-card rounded-2xl p-5 space-y-3">
        <div>
          <h4 className="font-display font-bold text-lg text-[#000000]">
            Category Card Logos ({categoriesList.length})
          </h4>
          <p className="text-xs text-[#000000]/70">
            Upload, replace, or delete any custom PNG, JPG, JPEG, or WEBP logo from Gallery, Photos, or Files.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {categoriesList.map((cat) => {
            const slotKey = `categoryLogo:${cat.id}`;
            const uploadState = slotUploads[slotKey];
            const previewCat = uploadState?.previewUrl
              ? { ...cat, logoUrl: uploadState.previewUrl, iconKey: 'custom' as const }
              : cat;
            const hasBackup = Boolean(formSettings.mediaBackups?.[slotKey]);
            const isSlotBusy = Boolean(uploadState?.uploading);
            const hasLogo = Boolean(cat.logoUrl?.trim());

            return (
              <div
                key={cat.id}
                className="rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryLogo category={previewCat} size="md" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#000000] truncate">{cat.name}</p>
                      <p className="text-[10px] text-[#4975B9]">
                        {isSlotBusy
                          ? `Uploading ${uploadState?.percent ?? 0}%`
                          : hasLogo
                            ? 'Custom Logo Uploaded'
                            : 'No Custom Logo'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label
                      className={`gd-glow-btn-blue px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        isSlotBusy ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isSlotBusy
                          ? `${uploadState?.percent ?? 0}%`
                          : hasLogo
                            ? 'Change'
                            : 'Upload'}
                      </span>
                      <input
                        type="file"
                        disabled={isSlotBusy}
                        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => {
                          const selected = e.target.files?.[0];
                          if (selected) {
                            void handleAutoSlotUpload({
                              file: selected,
                              folder: 'categories',
                              slotKey,
                              label: `${cat.name} logo`,
                            });
                          }
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    {hasLogo && !isSlotBusy && (
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={`Delete ${cat.name} logo`}
                        onClick={async () => {
                          const prevUrl = String(cat.logoUrl || '').trim();
                          const ok = await enqueueSiteMutation(
                            (current) => applySlotUrlWithBackup(current, slotKey, '').nextSettings,
                            `Removed custom logo for ${cat.name}.`
                          );
                          if (ok && prevUrl) {
                            void deleteAdminWebsitePhoto(prevUrl);
                          }
                        }}
                        className="px-2 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-[11px] font-bold inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                {renderSlotUploadFeedback(slotKey, (retryFile) => {
                  void handleAutoSlotUpload({
                    file: retryFile,
                    folder: 'categories',
                    slotKey,
                    label: `${cat.name} logo`,
                  });
                })}
                {hasBackup && !isSlotBusy && (
                  <div className="flex items-center justify-end text-[11px] pt-1 border-t border-[#ACC0ED]">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleRestoreBackupSlot(slotKey, `${cat.name} logo`)}
                      className="font-bold text-[#4975B9] hover:text-[#000000] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Restore Previous</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Homepage Featured Slider Manager (Supports Multi-File Simultaneous Upload) */}
      <div className="gd-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-display font-bold text-lg text-[#000000]">
              Home Page Slider Photos ({sliderList.length})
            </h4>
            <p className="text-xs text-[#000000]/70">
              Select one or multiple promotional banners at once to optimize, upload, and publish live to the Homepage carousel.
            </p>
          </div>
          <label className="gd-glow-btn-royal px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span>Add Slider Photo(s)</span>
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => {
                void handleAddSlidersByUpload(e.target.files);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
        </div>

        {/* Simultaneous Multi-Upload Progress List */}
        {sliderBatchItems.length > 0 && (
          <div className="space-y-2 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3">
            {sliderBatchItems.map((item) => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-[#000000] truncate pr-2">{item.fileName}</span>
                  <span
                    className={`font-mono-tabular shrink-0 ${
                      item.status === 'error'
                        ? 'text-rose-600'
                        : item.status === 'done'
                          ? 'text-[#000000] font-bold'
                          : 'text-[#4975B9]'
                    }`}
                  >
                    {item.status === 'done'
                      ? '100% Saved'
                      : item.status === 'error'
                        ? 'Failed'
                        : `${item.progress}%`}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white overflow-hidden border border-[#ACC0ED]">
                  <div
                    className={`h-full transition-all duration-150 ${
                      item.status === 'error'
                        ? 'bg-rose-500'
                        : item.status === 'done'
                          ? 'bg-[#41D181]'
                          : 'bg-[#4975B9]'
                    }`}
                    style={{ width: `${Math.max(4, item.progress)}%` }}
                  />
                </div>
                {item.error && <p className="text-[10px] text-rose-600">{item.error}</p>}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddSliderByUrl}
          className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-[#ACC0ED]"
        >
          <input
            type="text"
            value={newSliderTitle}
            onChange={(e) => setNewSliderTitle(e.target.value)}
            placeholder="Slide headline (e.g. Festival Poster Pack)"
            className="md:col-span-4 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
          />
          <input
            type="text"
            value={newSliderSubtitle}
            onChange={(e) => setNewSliderSubtitle(e.target.value)}
            placeholder="Subtitle / Offer note"
            className="md:col-span-3 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
          />
          <input
            type="text"
            value={newSliderUrl}
            onChange={(e) => setNewSliderUrl(e.target.value)}
            placeholder="Or paste slider image URL..."
            className="md:col-span-3 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
          />
          <button
            type="submit"
            disabled={saving}
            className="md:col-span-2 gd-glow-btn-blue h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add URL</span>
          </button>
        </form>

        {sliderList.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {sliderList.map((slide, idx) => (
              <div
                key={slide.id}
                className="rounded-2xl bg-[#ACC0ED]/15 border border-[#ACC0ED] overflow-hidden flex flex-col"
              >
                <div className="h-36 bg-[#ACC0ED]/25 relative">
                  <SafeImage
                    src={slide.imageUrl}
                    alt={slide.title || `Slide #${idx + 1}`}
                    className="w-full h-full object-cover"
                    fallbackLabel={slide.title || 'Slider Photo'}
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#121B30]/90 border border-[#ACC0ED]/40 text-white text-[10px] font-bold">
                    Slide #{idx + 1}
                  </span>
                </div>
                <div className="p-3.5 space-y-2.5 bg-white">
                  <input
                    type="text"
                    value={slide.title}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        sliderImages: sliderList.map((s) =>
                          s.id === slide.id ? { ...s, title: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Slide title"
                    className="w-full min-w-0 h-9 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-bold text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
                  />
                  <input
                    type="text"
                    value={slide.subtitle}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        sliderImages: sliderList.map((s) =>
                          s.id === slide.id ? { ...s, subtitle: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Slide subtitle"
                    className="w-full min-w-0 h-9 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
                  />
                  {renderSlotUploadFeedback(`slide-${slide.id}`)}

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <label className="gd-glow-btn-blue h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Change Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const prevUrl = slide.imageUrl;
                          void handleDirectMediaUpload({
                            files: e.target.files,
                            folder: 'slider',
                            slotKey: `slide-${slide.id}`,
                            onUploaded: async (url) => {
                              await enqueueSiteMutation(
                                (current) => ({
                                  ...current,
                                  sliderImages: cleanSliderItems(current.sliderImages).map((s) =>
                                    s.id === slide.id ? { ...s, imageUrl: url } : s
                                  ),
                                }),
                                `Updated photo for Slide #${idx + 1}.`
                              );
                              if (prevUrl && prevUrl !== url) {
                                void deleteAdminWebsitePhoto(prevUrl);
                              }
                            },
                          });
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistSiteUpdate(formSettings, `Saved Slide #${idx + 1} text.`)
                      }
                      className="gd-glow-btn-whatsapp h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3 h-3" aria-hidden="true" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void enqueueSiteMutation(
                          (current) => ({
                            ...current,
                            sliderImages: cleanSliderItems(current.sliderImages).map((s) =>
                              s.id === slide.id ? { ...s, enabled: !s.enabled } : s
                            ),
                          }),
                          `Slide #${idx + 1} ${slide.enabled ? 'hidden' : 'enabled'}.`
                        )
                      }
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        slide.enabled
                          ? 'bg-[#ACC0ED]/35 border-[#4975B9] text-[#000000]'
                          : 'bg-slate-100 border-slate-200 text-[#000000]/65'
                      }`}
                    >
                      {slide.enabled ? 'Visible' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        void enqueueSiteMutation(
                          (current) => ({
                            ...current,
                            sliderImages: cleanSliderItems(current.sliderImages).filter(
                              (s) => s.id !== slide.id
                            ),
                          }),
                          `Removed Slide #${idx + 1}.`
                        );
                        void deleteAdminWebsitePhoto(slide.imageUrl);
                      }}
                      aria-label={`Delete slide ${idx + 1}`}
                      className="h-8 px-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer ml-auto transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
