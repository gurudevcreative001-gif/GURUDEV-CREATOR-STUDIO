import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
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
  WebsiteGalleryItem,
  WebsiteSectionPhotos,
  WebsiteSliderItem,
} from '../../types/design';
import {
  clearDeletedUrlFromBackups,
  shouldDeleteStorageMediaUrl,
} from '../../utils/adminMediaCleanup';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { normalizeCategoryConfigList } from '../../utils/categoryUtils';
import {
  cleanGalleryItems,
  removeGalleryImageById,
} from '../../utils/galleryUtils';
import {
  deleteAdminWebsitePhoto,
  fetchAdminMediaStorageStatus,
  formatStorageUploadError,
  preloadAndVerifyImageUrl,
  uploadAdminWebsiteMedia,
  uploadAdminWebsitePhoto,
  uploadMultipleMediaFiles,
  type AdminMediaFolder,
  type BatchUploadItemState,
  type MediaStorageStatus,
} from '../../utils/mediaUpload';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  applySlotUrlWithBackup,
  getPersistedSlotUrl,
  restoreSlotFromBackup,
} from '../../utils/permanentMediaUtils';
import { OFFICIAL_OWNER_EMAIL, OFFICIAL_OWNER_NAME } from '../../utils/profileUtils';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import { AdminSavePreviewModal } from './AdminSavePreviewModal';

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

type PendingPreviewAction =
  | {
      kind: 'slot-file';
      slotKey: string;
      folder: AdminMediaFolder;
      label: string;
      file: File;
      previewUrl: string;
      isContain?: boolean;
      error: string | null;
    }
  | {
      kind: 'slot-url';
      slotKey: string;
      label: string;
      url: string;
      isContain?: boolean;
      error: string | null;
    }
  | {
      kind: 'slider-add-file';
      file: File;
      previewUrl: string;
      title: string;
      subtitle: string;
      error: string | null;
    }
  | {
      kind: 'slider-add-url';
      url: string;
      title: string;
      subtitle: string;
      error: string | null;
    }
  | {
      kind: 'slider-change-file';
      slideId: string;
      slideLabel: string;
      prevUrl: string;
      file: File;
      previewUrl: string;
      error: string | null;
    }
  | {
      kind: 'gallery-add-file';
      file: File;
      previewUrl: string;
      title: string;
      category: string;
      error: string | null;
    }
  | {
      kind: 'gallery-add-url';
      url: string;
      title: string;
      category: string;
      error: string | null;
    }
  | {
      kind: 'gallery-change-file';
      galleryId: string;
      galleryLabel: string;
      prevUrl: string;
      file: File;
      previewUrl: string;
      error: string | null;
    };

type DeleteConfirmTarget =
  | {
      kind: 'slot';
      slotKey: string;
      label: string;
      imageUrl: string;
    }
  | {
      kind: 'slider';
      slideId: string;
      label: string;
      imageUrl: string;
    }
  | {
      kind: 'gallery';
      galleryId: string;
      label: string;
      imageUrl: string;
    };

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
    categories: normalizeCategoryConfigList(raw.categories, { allowLegacyVideoUpgrade: false }),
  };
}

export const AdminWebsitePhotosPanel: React.FC<AdminWebsitePhotosPanelProps> = ({
  settings,
  services = [],
}) => {
  const { startLoading, stopLoading } = useLoading();
  const [formSettings, setFormSettings] = useState<SiteSettings>(() =>
    normalizeFormSettings(settings)
  );
  const latestSettingsRef = useRef<SiteSettings>(formSettings);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Concurrent per-slot upload states
  const [slotUploads, setSlotUploads] = useState<Record<string, SlotUploadStatus>>({});
  const [sliderBatchItems, setSliderBatchItems] = useState<BatchUploadItemState[]>([]);
  const [galleryBatchItems, setGalleryBatchItems] = useState<BatchUploadItemState[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add Slider Photo Form
  const [newSliderTitle, setNewSliderTitle] = useState('');
  const [newSliderSubtitle, setNewSliderSubtitle] = useState('');
  const [newSliderUrl, setNewSliderUrl] = useState('');

  // Add Website Showcase Gallery Photo Form
  const [newGalleryTitle, setNewGalleryTitle] = useState('');
  const [newGalleryCategory, setNewGalleryCategory] = useState('Poster Design');
  const [newGalleryUrl, setNewGalleryUrl] = useState('');

  // Preview Before Saving & Delete Confirmation Modals
  const [pendingPreview, setPendingPreview] = useState<PendingPreviewAction | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmTarget | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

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
  const galleryList = useMemo(
    () => cleanGalleryItems(formSettings.galleryImages),
    [formSettings.galleryImages]
  );
  const categoriesList = useMemo(
    () => normalizeCategoryConfigList(formSettings.categories, { allowLegacyVideoUpgrade: false }),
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
        setErrorMsg(formatFirestoreUiError(err, 'Failed to save photo URL to Firestore.'));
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

  const safelyPurgeStorageUrl = async (url: string, nextSettings: SiteSettings) => {
    if (!shouldDeleteStorageMediaUrl(url, nextSettings, services)) return;
    await deleteAdminWebsitePhoto(url);
  };

  const openFilePreview = (
    file: File,
    build: (previewUrl: string) => PendingPreviewAction
  ) => {
    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore object URL fallback
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setPreviewProgress(0);
    setPendingPreview(build(previewUrl));
  };

  const handleClosePreview = () => {
    if (previewBusy) return;
    if (pendingPreview && 'previewUrl' in pendingPreview && pendingPreview.previewUrl) {
      URL.revokeObjectURL(pendingPreview.previewUrl);
    }
    setPendingPreview(null);
    setPreviewProgress(0);
  };

  const handleConfirmPreview = async () => {
    if (!pendingPreview || previewBusy) return;
    setPreviewBusy(true);
    setPreviewProgress(5);
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingPreview((prev) => (prev ? { ...prev, error: null } : prev));

    try {
      if (pendingPreview.kind === 'slot-file') {
        const { file, folder, slotKey, label } = pendingPreview;
        const prevUrl = getPersistedSlotUrl(latestSettingsRef.current, slotKey);
        const res = await uploadAdminWebsiteMedia({
          file,
          folder,
          kind: 'photo',
          onProgress: (pct) => setPreviewProgress(pct),
        });
        setPreviewProgress(100);
        const saved = await enqueueSiteMutation(
          (current) => applySlotUrlWithBackup(current, slotKey, res.url).nextSettings,
          `${label} uploaded and saved permanently!`,
          `Saving ${label}...`
        );
        if (!saved) throw new Error('Photo uploaded, but saving record to Firebase failed.');
        setUrlInputs((prev) => ({ ...prev, [slotKey]: res.url }));
        if (prevUrl && prevUrl !== res.url) {
          void safelyPurgeStorageUrl(prevUrl, latestSettingsRef.current);
        }
      } else if (pendingPreview.kind === 'slot-url') {
        const { slotKey, label, url } = pendingPreview;
        const prevUrl = getPersistedSlotUrl(latestSettingsRef.current, slotKey);
        const ok = await preloadAndVerifyImageUrl(url);
        if (!ok) {
          throw new Error(`The URL for ${label} could not load a valid photo.`);
        }
        const saved = await enqueueSiteMutation(
          (current) => applySlotUrlWithBackup(current, slotKey, url).nextSettings,
          `${label} URL verified and saved permanently!`
        );
        if (!saved) throw new Error('Failed to save URL to Firebase.');
        setUrlInputs((prev) => ({ ...prev, [slotKey]: url }));
        if (prevUrl && prevUrl !== url) {
          void safelyPurgeStorageUrl(prevUrl, latestSettingsRef.current);
        }
      } else if (pendingPreview.kind === 'slider-add-file') {
        const { file, title, subtitle } = pendingPreview;
        const res = await uploadAdminWebsiteMedia({
          file,
          folder: 'slider',
          kind: 'photo',
          onProgress: (pct) => setPreviewProgress(pct),
        });
        const cleanTitle =
          title.trim() ||
          file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60) ||
          'Featured Studio Showcase';
        const nextSlide: WebsiteSliderItem = {
          id: `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          title: cleanTitle,
          subtitle: subtitle.trim(),
          imageUrl: res.url,
          linkUrl: '#services',
          enabled: true,
          displayOrder: (latestSettingsRef.current.sliderImages?.length || 0) + 1,
        };
        const saved = await enqueueSiteMutation(
          (current) => ({
            ...current,
            sliderImages: [...cleanSliderItems(current.sliderImages), nextSlide],
          }),
          `Added slider banner "${cleanTitle}" live!`
        );
        if (!saved) throw new Error('Failed to save slider photo to Firebase.');
        setNewSliderTitle('');
        setNewSliderSubtitle('');
        setNewSliderUrl('');
      } else if (pendingPreview.kind === 'slider-add-url') {
        const { url, title, subtitle } = pendingPreview;
        const ok = await preloadAndVerifyImageUrl(url);
        if (!ok) throw new Error('Slider URL could not load a valid photo.');
        const cleanTitle = title.trim() || 'Featured Studio Showcase';
        const nextSlide: WebsiteSliderItem = {
          id: `slide-${Date.now().toString(36)}`,
          title: cleanTitle,
          subtitle: subtitle.trim(),
          imageUrl: url,
          linkUrl: '#services',
          enabled: true,
          displayOrder: (latestSettingsRef.current.sliderImages?.length || 0) + 1,
        };
        const saved = await enqueueSiteMutation(
          (current) => ({
            ...current,
            sliderImages: [...cleanSliderItems(current.sliderImages), nextSlide],
          }),
          `Added slider photo "${cleanTitle}" live!`
        );
        if (!saved) throw new Error('Failed to save slider photo URL to Firebase.');
        setNewSliderTitle('');
        setNewSliderSubtitle('');
        setNewSliderUrl('');
      } else if (pendingPreview.kind === 'slider-change-file') {
        const { slideId, slideLabel, prevUrl, file } = pendingPreview;
        const res = await uploadAdminWebsiteMedia({
          file,
          folder: 'slider',
          kind: 'photo',
          onProgress: (pct) => setPreviewProgress(pct),
        });
        const saved = await enqueueSiteMutation(
          (current) => ({
            ...current,
            sliderImages: cleanSliderItems(current.sliderImages).map((s) =>
              s.id === slideId ? { ...s, imageUrl: res.url } : s
            ),
          }),
          `Updated photo for ${slideLabel} live!`
        );
        if (!saved) throw new Error('Failed to save updated slider photo to Firebase.');
        if (prevUrl && prevUrl !== res.url) {
          void safelyPurgeStorageUrl(prevUrl, latestSettingsRef.current);
        }
      } else if (pendingPreview.kind === 'gallery-add-file') {
        const { file, title, category } = pendingPreview;
        const res = await uploadAdminWebsiteMedia({
          file,
          folder: 'gallery',
          kind: 'photo',
          onProgress: (pct) => setPreviewProgress(pct),
        });
        const cleanTitle =
          title.trim() ||
          file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60) ||
          'Studio Showcase';
        const nextItem: WebsiteGalleryItem = {
          id: `gal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          title: cleanTitle,
          category: category.trim() || 'Portfolio',
          imageUrl: res.url,
          enabled: true,
          displayOrder: (latestSettingsRef.current.galleryImages?.length || 0) + 1,
        };
        const saved = await enqueueSiteMutation(
          (current) => ({
            ...current,
            galleryImages: [...cleanGalleryItems(current.galleryImages), nextItem],
          }),
          `Added "${cleanTitle}" to Website Gallery & synced live!`
        );
        if (!saved) throw new Error('Failed to save gallery photo to Firebase.');
        setNewGalleryTitle('');
        setNewGalleryUrl('');
      } else if (pendingPreview.kind === 'gallery-add-url') {
        const { url, title, category } = pendingPreview;
        const ok = await preloadAndVerifyImageUrl(url);
        if (!ok) throw new Error('Gallery photo URL could not load a valid image.');
        const cleanTitle = title.trim() || 'Studio Showcase';
        const nextItem: WebsiteGalleryItem = {
          id: `gal-${Date.now().toString(36)}`,
          title: cleanTitle,
          category: category.trim() || 'Portfolio',
          imageUrl: url,
          enabled: true,
          displayOrder: (latestSettingsRef.current.galleryImages?.length || 0) + 1,
        };
        const saved = await enqueueSiteMutation(
          (current) => ({
            ...current,
            galleryImages: [...cleanGalleryItems(current.galleryImages), nextItem],
          }),
          `Added "${cleanTitle}" to Website Gallery & synced live!`
        );
        if (!saved) throw new Error('Failed to save gallery photo URL to Firebase.');
        setNewGalleryTitle('');
        setNewGalleryUrl('');
      } else if (pendingPreview.kind === 'gallery-change-file') {
        const { galleryId, galleryLabel, prevUrl, file } = pendingPreview;
        const res = await uploadAdminWebsiteMedia({
          file,
          folder: 'gallery',
          kind: 'photo',
          onProgress: (pct) => setPreviewProgress(pct),
        });
        const saved = await enqueueSiteMutation(
          (current) => ({
            ...current,
            galleryImages: cleanGalleryItems(current.galleryImages).map((g) =>
              g.id === galleryId ? { ...g, imageUrl: res.url } : g
            ),
          }),
          `Updated photo for "${galleryLabel}" live!`
        );
        if (!saved) throw new Error('Failed to update gallery photo in Firebase.');
        if (prevUrl && prevUrl !== res.url) {
          void safelyPurgeStorageUrl(prevUrl, latestSettingsRef.current);
        }
      }

      if ('previewUrl' in pendingPreview && pendingPreview.previewUrl) {
        URL.revokeObjectURL(pendingPreview.previewUrl);
      }
      setPendingPreview(null);
      setPreviewProgress(0);
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setPendingPreview((prev) => (prev ? { ...prev, error: msg } : prev));
      setErrorMsg(msg);
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingTarget) return;
    setDeletingTarget(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (deleteTarget.kind === 'slot') {
        const { slotKey, label, imageUrl } = deleteTarget;
        const ok = await enqueueSiteMutation((current) => {
          const applied = applySlotUrlWithBackup(current, slotKey, '').nextSettings;
          return {
            ...applied,
            mediaBackups: clearDeletedUrlFromBackups(applied.mediaBackups, imageUrl),
          };
        }, `Deleted ${label} permanently.`);
        if (ok) {
          setUrlInputs((prev) => ({ ...prev, [slotKey]: '' }));
          await safelyPurgeStorageUrl(imageUrl, latestSettingsRef.current);
        }
      } else if (deleteTarget.kind === 'slider') {
        const { slideId, label, imageUrl } = deleteTarget;
        const ok = await enqueueSiteMutation(
          (current) => ({
            ...current,
            sliderImages: cleanSliderItems(current.sliderImages).filter((s) => s.id !== slideId),
          }),
          `Deleted ${label} permanently.`
        );
        if (ok) {
          await safelyPurgeStorageUrl(imageUrl, latestSettingsRef.current);
        }
      } else if (deleteTarget.kind === 'gallery') {
        const { galleryId, label, imageUrl } = deleteTarget;
        const ok = await enqueueSiteMutation(
          (current) => ({
            ...current,
            galleryImages: removeGalleryImageById(current.galleryImages, galleryId),
          }),
          `Deleted gallery photo "${label}" permanently.`
        );
        if (ok) {
          await safelyPurgeStorageUrl(imageUrl, latestSettingsRef.current);
        }
      }
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to delete website photo.'));
    } finally {
      setDeletingTarget(false);
    }
  };

  // Automatic retry helper if inline slot upload error occurred previously
  const handleAutoSlotUpload = async (params: {
    file: File;
    folder: AdminMediaFolder;
    slotKey: string;
    label: string;
  }) => {
    const { file, folder, slotKey, label } = params;
    if (slotUploads[slotKey]?.uploading) return;
    const prevUrl = getPersistedSlotUrl(latestSettingsRef.current, slotKey);
    setSlotUploads((prev) => ({
      ...prev,
      [slotKey]: { percent: 4, uploading: true },
    }));
    try {
      const res = await uploadAdminWebsiteMedia({
        file,
        folder,
        kind: 'photo',
        onProgress: (pct) => {
          setSlotUploads((prev) => ({
            ...prev,
            [slotKey]: { percent: pct, uploading: true },
          }));
        },
      });
      const saved = await enqueueSiteMutation(
        (current) => applySlotUrlWithBackup(current, slotKey, res.url).nextSettings,
        `${label} uploaded and saved permanently!`
      );
      if (saved) {
        setUrlInputs((prev) => ({ ...prev, [slotKey]: res.url }));
        if (prevUrl && prevUrl !== res.url) {
          void safelyPurgeStorageUrl(prevUrl, latestSettingsRef.current);
        }
      }
      setSlotUploads((prev) => {
        const copy = { ...prev };
        delete copy[slotKey];
        return copy;
      });
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setSlotUploads((prev) => ({
        ...prev,
        [slotKey]: { percent: 0, uploading: false, error: msg, failedFile: file },
      }));
      setErrorMsg(`${label}: ${msg}`);
    }
  };

  const handleApplyUrlInput = async (
    slotKey: string,
    label: string,
    isContain?: boolean
  ) => {
    const raw = (urlInputs[slotKey] ?? '').trim();
    if (!raw) {
      const existing = getPersistedSlotUrl(latestSettingsRef.current, slotKey);
      if (existing) {
        setDeleteTarget({ kind: 'slot', slotKey, label, imageUrl: existing });
      }
      return;
    }
    const token = startLoading('Validating photo preview...');
    setErrorMsg(null);
    try {
      const ok = await preloadAndVerifyImageUrl(raw);
      if (!ok) {
        setErrorMsg(`The URL for ${label} could not load a valid photo.`);
        return;
      }
      setPendingPreview({
        kind: 'slot-url',
        slotKey,
        label,
        url: raw,
        isContain,
        error: null,
      });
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

  const handleAddSlidersByUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (files.length === 1) {
      const file = files[0];
      openFilePreview(file, (previewUrl) => ({
        kind: 'slider-add-file',
        file,
        previewUrl,
        title: newSliderTitle,
        subtitle: newSliderSubtitle,
        error: null,
      }));
      return;
    }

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

  const handleRetrySliderItem = async (failedItem: BatchUploadItemState) => {
    setErrorMsg(null);
    setSliderBatchItems((prev) =>
      prev.map((item) =>
        item.id === failedItem.id ? { ...item, status: 'uploading', progress: 5, error: undefined } : item
      )
    );
    try {
      const res = await uploadAdminWebsitePhoto({
        file: failedItem.file,
        folder: 'slider',
        onProgress: (pct: number) => {
          setSliderBatchItems((prev) =>
            prev.map((item) => (item.id === failedItem.id ? { ...item, progress: pct } : item))
          );
        },
      });

      const nextSlide: WebsiteSliderItem = {
        id: `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        title:
          failedItem.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60) ||
          'Featured Studio Showcase',
        subtitle: '',
        imageUrl: res.url,
        linkUrl: '#services',
        enabled: true,
        displayOrder: (latestSettingsRef.current.sliderImages?.length || 0) + 1,
      };

      await enqueueSiteMutation(
        (current) => ({
          ...current,
          sliderImages: [...cleanSliderItems(current.sliderImages), nextSlide],
        }),
        `Uploaded & published slider photo live!`
      );

      setSliderBatchItems((prev) =>
        prev.map((item) =>
          item.id === failedItem.id ? { ...item, status: 'done', progress: 100, url: res.url } : item
        )
      );
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setSliderBatchItems((prev) =>
        prev.map((item) =>
          item.id === failedItem.id ? { ...item, status: 'error', progress: 0, error: msg } : item
        )
      );
      setErrorMsg(msg);
    }
  };

  const handlePreviewSliderByUrl = async (e: React.FormEvent) => {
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
    setErrorMsg(null);
    setPendingPreview({
      kind: 'slider-add-url',
      url: raw,
      title: newSliderTitle,
      subtitle: newSliderSubtitle,
      error: null,
    });
  };

  const handleAddGalleryByUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (files.length === 1) {
      const file = files[0];
      openFilePreview(file, (previewUrl) => ({
        kind: 'gallery-add-file',
        file,
        previewUrl,
        title: newGalleryTitle,
        category: newGalleryCategory,
        error: null,
      }));
      return;
    }

    const fileArray = Array.from(files);
    setErrorMsg(null);
    setStatusMsg(null);
    const baseTitle = newGalleryTitle.trim();
    const baseCat = newGalleryCategory.trim() || 'Portfolio';

    let uploadedCount = 0;
    const results = await uploadMultipleMediaFiles({
      files: fileArray,
      folder: 'gallery',
      concurrency: 3,
      onItemUpdate: (updated) => {
        setGalleryBatchItems((prev) => {
          const exists = prev.some((item) => item.id === updated.id);
          if (!exists) return [...prev, updated];
          return prev.map((item) => (item.id === updated.id ? updated : item));
        });
      },
      onItemSuccess: async (item) => {
        if (!item.url) return;
        const itemTitle =
          baseTitle ||
          item.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60) ||
          'Studio Design';
        const nextGal: WebsiteGalleryItem = {
          id: `gal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          title: itemTitle,
          category: baseCat,
          imageUrl: item.url,
          enabled: true,
          displayOrder: (latestSettingsRef.current.galleryImages?.length || 0) + 1,
        };
        uploadedCount += 1;
        await enqueueSiteMutation(
          (current) => ({
            ...current,
            galleryImages: [...cleanGalleryItems(current.galleryImages), nextGal],
          }),
          `Uploaded ${uploadedCount} gallery photo${uploadedCount > 1 ? 's' : ''} live!`
        );
      },
    });

    if (results.every((r) => r.status === 'done')) {
      setNewGalleryTitle('');
      setNewGalleryUrl('');
      window.setTimeout(() => setGalleryBatchItems([]), 2500);
    }
  };

  const handlePreviewGalleryByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newGalleryUrl.trim();
    if (!raw) {
      setErrorMsg('Upload a showcase photo or paste an image URL.');
      return;
    }
    const ok = await preloadAndVerifyImageUrl(raw);
    if (!ok) {
      setErrorMsg('Gallery photo URL could not load a valid image.');
      return;
    }
    setErrorMsg(null);
    setPendingPreview({
      kind: 'gallery-add-url',
      url: raw,
      title: newGalleryTitle,
      category: newGalleryCategory,
      error: null,
    });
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
              </div>
              <p className="text-xs text-[#000000]/70 mt-0.5">{config.subtitle}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {backupUrl && !isSlotBusy && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleRestoreBackupSlot(config.slotKey, config.title)}
                  title="Restore previous backed-up image"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4975B9] hover:text-[#000000] cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Restore</span>
                </button>
              )}
              {persistedUrl && !isSlotBusy && (
                <button
                  type="button"
                  disabled={saving}
                  data-testid={`slot-delete-btn-${config.slotKey}`}
                  onClick={() =>
                    setDeleteTarget({
                      kind: 'slot',
                      slotKey: config.slotKey,
                      label: config.title,
                      imageUrl: persistedUrl,
                    })
                  }
                  aria-label={`Delete ${config.title}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </div>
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
                    openFilePreview(selected, (previewUrl) => ({
                      kind: 'slot-file',
                      slotKey: config.slotKey,
                      folder: config.folder,
                      label: config.title,
                      file: selected,
                      previewUrl,
                      isContain: config.isContain,
                      error: null,
                    }));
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
                onClick={() => void handleApplyUrlInput(config.slotKey, config.title, config.isContain)}
                className="gd-glow-btn-blue h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Preview</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const previewModalTitle = pendingPreview
    ? pendingPreview.kind === 'slot-file' || pendingPreview.kind === 'slot-url'
      ? pendingPreview.label
      : pendingPreview.kind === 'slider-add-file' || pendingPreview.kind === 'slider-add-url'
        ? 'New Home Slider Photo'
        : pendingPreview.kind === 'slider-change-file'
          ? `Replace ${pendingPreview.slideLabel}`
          : pendingPreview.kind === 'gallery-add-file' || pendingPreview.kind === 'gallery-add-url'
            ? 'New Website Showcase Gallery Photo'
            : `Replace "${pendingPreview.galleryLabel}"`
    : '';

  const previewModalUrl = pendingPreview
    ? 'previewUrl' in pendingPreview
      ? pendingPreview.previewUrl
      : pendingPreview.url
    : undefined;

  const previewModalFile =
    pendingPreview && 'file' in pendingPreview ? pendingPreview.file : undefined;

  return (
    <div className="space-y-6 pb-8">
      <div className="gd-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#4975B9] text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Permanent Website Photo Management System</span>
            </div>
            <h3 className="font-display font-bold text-xl text-[#000000] mt-0.5">
              Manage Brand Logos, Owner Photo, Banners &amp; Showcase Gallery
            </h3>
            <p className="text-xs sm:text-sm text-[#000000]/75 mt-1">
              Preview every photo before saving, upload permanently to Firebase Storage, and safely delete individual photos with confirmation.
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

      {/* Primary Website & Official Owner Slots */}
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

      {/* Category Card Logos */}
      <div className="gd-card rounded-2xl p-5 space-y-3">
        <div>
          <h4 className="font-display font-bold text-lg text-[#000000]">
            Category Card Logos ({categoriesList.length})
          </h4>
          <p className="text-xs text-[#000000]/70">
            Upload, preview before saving, replace, or delete any category logo from Gallery, Photos, or Files.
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
                            openFilePreview(selected, (previewUrl) => ({
                              kind: 'slot-file',
                              slotKey,
                              folder: 'categories',
                              label: `${cat.name} logo`,
                              file: selected,
                              previewUrl,
                              isContain: true,
                              error: null,
                            }));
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
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'slot',
                            slotKey,
                            label: `${cat.name} Logo`,
                            imageUrl: String(cat.logoUrl || '').trim(),
                          })
                        }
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

      {/* Homepage Featured Slider Manager */}
      <div className="gd-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-display font-bold text-lg text-[#000000]">
              Home Page Slider Photos ({sliderList.length})
            </h4>
            <p className="text-xs text-[#000000]/70">
              Preview before saving or select multiple banners at once to publish live to the Homepage carousel.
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
                {item.error && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="text-[10px] text-rose-600 font-medium">{item.error}</p>
                    <button
                      type="button"
                      onClick={() => void handleRetrySliderItem(item)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 hover:bg-rose-200 text-rose-800 text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-3 h-3 text-rose-700" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handlePreviewSliderByUrl}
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
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Preview &amp; Add</span>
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

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <label className="gd-glow-btn-blue h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Change Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const selected = e.target.files?.[0];
                          if (selected) {
                            openFilePreview(selected, (previewUrl) => ({
                              kind: 'slider-change-file',
                              slideId: slide.id,
                              slideLabel: `Slide #${idx + 1}`,
                              prevUrl: slide.imageUrl,
                              file: selected,
                              previewUrl,
                              error: null,
                            }));
                          }
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistSiteUpdate(formSettings, `Saved Slide #${idx + 1} details.`)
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
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'slider',
                          slideId: slide.id,
                          label: slide.title || `Slide #${idx + 1}`,
                          imageUrl: slide.imageUrl,
                        })
                      }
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

      {/* Studio Showcase Gallery Photos (Displayed live on Home Page) */}
      <div className="gd-card rounded-2xl p-5 space-y-4" data-testid="admin-website-gallery-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-display font-bold text-lg text-[#000000]">
              Website Showcase Gallery Photos ({galleryList.length} / 60)
            </h4>
            <p className="text-xs text-[#000000]/70">
              Add sample design photos to display live in the Home Page Showcase Gallery. Delete or replace any photo anytime.
            </p>
          </div>
          <label
            data-testid="admin-gallery-upload-btn"
            className="gd-glow-btn-royal px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add New Photo</span>
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => {
                void handleAddGalleryByUpload(e.target.files);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
        </div>

        {galleryBatchItems.length > 0 && (
          <div className="space-y-2 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3">
            {galleryBatchItems.map((item) => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-[#000000] truncate pr-2">{item.fileName}</span>
                  <span className="font-mono-tabular text-[#4975B9]">
                    {item.status === 'done'
                      ? '100% Saved'
                      : item.status === 'error'
                        ? item.error || 'Failed'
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
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handlePreviewGalleryByUrl}
          className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-[#ACC0ED]"
        >
          <input
            type="text"
            value={newGalleryTitle}
            onChange={(e) => setNewGalleryTitle(e.target.value)}
            placeholder="Photo title (e.g. Diwali Offer Poster)"
            className="md:col-span-4 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
          />
          <input
            type="text"
            value={newGalleryCategory}
            onChange={(e) => setNewGalleryCategory(e.target.value)}
            placeholder="Category tag (e.g. Instagram)"
            className="md:col-span-3 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
          />
          <input
            type="text"
            value={newGalleryUrl}
            onChange={(e) => setNewGalleryUrl(e.target.value)}
            placeholder="Or paste photo URL..."
            className="md:col-span-3 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
          />
          <button
            type="submit"
            disabled={saving}
            className="md:col-span-2 gd-glow-btn-blue h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Preview &amp; Add</span>
          </button>
        </form>

        {galleryList.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {galleryList.map((gal, idx) => (
              <div
                key={gal.id}
                data-testid={`admin-gallery-card-${gal.id}`}
                className="rounded-2xl bg-[#ACC0ED]/15 border border-[#ACC0ED] overflow-hidden flex flex-col"
              >
                <div className="h-40 bg-[#ACC0ED]/25 relative">
                  <SafeImage
                    src={gal.imageUrl}
                    alt={gal.title || `Gallery #${idx + 1}`}
                    className="w-full h-full object-cover"
                    fallbackLabel={gal.title || 'Gallery Photo'}
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#121B30]/90 border border-[#ACC0ED]/40 text-white text-[10px] font-bold">
                    #{idx + 1}
                  </span>
                </div>
                <div className="p-3 space-y-2 bg-white">
                  <input
                    type="text"
                    value={gal.title}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        galleryImages: galleryList.map((g) =>
                          g.id === gal.id ? { ...g, title: e.target.value } : g
                        ),
                      }))
                    }
                    placeholder="Photo title"
                    className="w-full min-w-0 h-9 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-bold text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                  />
                  <input
                    type="text"
                    value={gal.category}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        galleryImages: galleryList.map((g) =>
                          g.id === gal.id ? { ...g, category: e.target.value } : g
                        ),
                      }))
                    }
                    placeholder="Category label"
                    className="w-full min-w-0 h-9 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <label className="gd-glow-btn-blue h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Change Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const selected = e.target.files?.[0];
                          if (selected) {
                            openFilePreview(selected, (previewUrl) => ({
                              kind: 'gallery-change-file',
                              galleryId: gal.id,
                              galleryLabel: gal.title || `Photo #${idx + 1}`,
                              prevUrl: gal.imageUrl,
                              file: selected,
                              previewUrl,
                              error: null,
                            }));
                          }
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistSiteUpdate(
                          formSettings,
                          `Saved gallery details for "${gal.title || `Photo #${idx + 1}`}".`
                        )
                      }
                      className="gd-glow-btn-whatsapp h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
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
                            galleryImages: cleanGalleryItems(current.galleryImages).map((g) =>
                              g.id === gal.id ? { ...g, enabled: !g.enabled } : g
                            ),
                          }),
                          `Gallery photo "${gal.title}" ${gal.enabled ? 'hidden' : 'visible'}.`
                        )
                      }
                      className={`h-8 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        gal.enabled
                          ? 'bg-[#ACC0ED]/35 border-[#4975B9] text-[#000000]'
                          : 'bg-slate-100 border-slate-200 text-[#000000]/65'
                      }`}
                    >
                      {gal.enabled ? 'Visible' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      data-testid={`admin-gallery-delete-${gal.id}`}
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'gallery',
                          galleryId: gal.id,
                          label: gal.title || `Gallery Photo #${idx + 1}`,
                          imageUrl: gal.imageUrl,
                        })
                      }
                      aria-label={`Delete gallery photo ${gal.title || idx + 1}`}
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

      {/* Preview Before Saving Modal */}
      <AdminSavePreviewModal
        open={Boolean(pendingPreview)}
        title={previewModalTitle}
        subtitle="Review how your photo looks before uploading and saving live on the website."
        file={previewModalFile}
        previewUrl={previewModalUrl}
        isContain={
          pendingPreview && 'isContain' in pendingPreview ? pendingPreview.isContain : false
        }
        uploading={previewBusy}
        progressPercent={previewProgress}
        error={pendingPreview?.error}
        onCancel={handleClosePreview}
        onConfirm={() => void handleConfirmPreview()}
      />

      {/* Delete Confirmation Modal */}
      <AdminDeleteConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.label || 'Photo'}?`}
        itemName={deleteTarget?.label || 'Website Photo'}
        itemTypeLabel={
          deleteTarget?.kind === 'slider'
            ? 'Slider Banner'
            : deleteTarget?.kind === 'gallery'
              ? 'Gallery Photo'
              : 'Website Photo'
        }
        imageUrl={deleteTarget?.imageUrl}
        description="This permanently deletes the photo record from Firestore and removes its stored file from Firebase Storage if unused elsewhere, without affecting any other website photos."
        deleting={deletingTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
