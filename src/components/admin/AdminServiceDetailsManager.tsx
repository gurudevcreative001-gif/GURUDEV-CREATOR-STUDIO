import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  ImagePlus,
  Images,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { upsertService } from '../../services/firebaseService';
import type {
  PhotoLockMap,
  ServiceDiscountType,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { shouldDeleteStorageMediaUrl } from '../../utils/adminMediaCleanup';
import {
  normalizeCategoryConfigList,
  resolveServiceCategoryId,
} from '../../utils/categoryUtils';
import {
  deleteAdminWebsitePhoto,
  formatStorageUploadError,
  uploadAdminWebsitePhoto,
  uploadMultipleMediaFiles,
  validateImageFileForUpload,
  type BatchUploadItemState,
} from '../../utils/mediaUpload';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import { formatPriceINR } from '../../utils/orderUtils';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  normalizeLockedPhotosMap,
  servicePhotoLockKey,
} from '../../utils/photoLockUtils';
import {
  calculateServicePricing,
  normalizeServiceDiscountFields,
  validateServicePricingInput,
} from '../../utils/pricing';
import {
  getServiceGalleryPhotos,
  MAX_SERVICE_FEATURES,
  MAX_SERVICE_PHOTOS,
  moveGalleryPhoto,
  parseServiceFeaturesInput,
  removeGalleryPhoto,
  replaceGalleryPhoto,
  sanitizeServiceFeatures,
  setPrimaryGalleryPhoto,
  syncServicePhotosAndCover,
} from '../../utils/serviceDetailsUtils';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { ServiceIcon } from '../ServiceIcon';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import { AdminSavePreviewModal } from './AdminSavePreviewModal';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
} from './PhotoLockControls';

interface AdminServiceDetailsManagerProps {
  services: ServiceItem[];
  settings: SiteSettings;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

type DetailsPhotoPreview =
  | {
      mode: 'add';
      file: File;
      previewUrl: string;
      uploading: boolean;
      percent: number;
      error: string | null;
    }
  | {
      mode: 'replace';
      targetIdx: number;
      file: File;
      previewUrl: string;
      uploading: boolean;
      percent: number;
      error: string | null;
    };

export const AdminServiceDetailsManager: React.FC<AdminServiceDetailsManagerProps> = ({
  services,
  settings,
  onLockedPhotosUpdated,
}) => {
  const { withLoading } = useLoading();

  const liveCategories = useMemo(
    () => normalizeCategoryConfigList(settings.categories),
    [settings.categories]
  );

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [localLockedPhotos, setLocalLockedPhotos] = useState<PhotoLockMap>(() =>
    normalizeLockedPhotosMap(settings.lockedPhotos)
  );

  useEffect(() => {
    setLocalLockedPhotos(normalizeLockedPhotosMap(settings.lockedPhotos));
  }, [settings.lockedPhotos]);

  // Editable service draft fields
  const [nameInput, setNameInput] = useState('');
  const [categoryIdInput, setCategoryIdInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [turnaroundInput, setTurnaroundInput] = useState('24 hrs');
  const [enabledInput, setEnabledInput] = useState(true);
  const [photosList, setPhotosList] = useState<string[]>([]);
  const [featuresList, setFeaturesList] = useState<string[]>([]);
  const [newFeatureInput, setNewFeatureInput] = useState('');
  const [bulkFeaturesInput, setBulkFeaturesInput] = useState('');
  const [showBulkFeatures, setShowBulkFeatures] = useState(false);

  // Pricing & discount inputs
  const [priceInput, setPriceInput] = useState('0');
  const [offerEnabledInput, setOfferEnabledInput] = useState(false);
  const [discountTypeInput, setDiscountTypeInput] = useState<ServiceDiscountType>('none');
  const [discountValueInput, setDiscountValueInput] = useState('0');
  const [customOfferInput, setCustomOfferInput] = useState('');
  const [offerStartInput, setOfferStartInput] = useState('');
  const [offerEndInput, setOfferEndInput] = useState('');

  // Upload & Save state
  const [batchUploads, setBatchUploads] = useState<BatchUploadItemState[]>([]);
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [replaceProgress, setReplaceProgress] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [pendingDeletePhotoIdx, setPendingDeletePhotoIdx] = useState<number | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<DetailsPhotoPreview | null>(null);
  const [detailsPreviewOpen, setDetailsPreviewOpen] = useState(false);

  const multiUploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdxRef = useRef<number | null>(null);
  const latestPhotosRef = useRef<string[]>(photosList);
  const photoWriteQueueRef = useRef<Promise<void>>(Promise.resolve());

  const sortedAllServices = useMemo(
    () => [...services].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
    [services]
  );

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedAllServices.filter((svc) => {
      const catId = resolveServiceCategoryId(svc, liveCategories);
      if (categoryFilter !== 'ALL' && catId !== categoryFilter) {
        return false;
      }
      if (q) {
        const catName =
          liveCategories.find((c) => c.id === catId)?.name || svc.category || '';
        const match =
          svc.name.toLowerCase().includes(q) ||
          svc.description.toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [sortedAllServices, categoryFilter, searchQuery, liveCategories]);

  // Select first available service automatically
  useEffect(() => {
    if (sortedAllServices.length === 0) return;
    if (!selectedServiceId || !sortedAllServices.some((s) => s.id === selectedServiceId)) {
      setSelectedServiceId(sortedAllServices[0].id);
    }
  }, [sortedAllServices, selectedServiceId]);

  const activeService = useMemo(
    () => sortedAllServices.find((s) => s.id === selectedServiceId) || null,
    [sortedAllServices, selectedServiceId]
  );

  // Hydrate editor form whenever the selected service changes (and not dirty)
  const hydrateEditorFromService = (svc: ServiceItem) => {
    const resolvedCatId = resolveServiceCategoryId(svc, liveCategories);
    const normPricing = normalizeServiceDiscountFields(svc);
    const initialPhotos = getServiceGalleryPhotos(svc);
    const initialFeatures =
      svc.features && svc.features.length > 0
        ? sanitizeServiceFeatures(svc.features)
        : sanitizeServiceFeatures(svc.deliverables);

    setNameInput(svc.name || '');
    setCategoryIdInput(resolvedCatId);
    setDescriptionInput(svc.description || '');
    setTurnaroundInput(svc.turnaround || '24 hrs');
    setEnabledInput(svc.enabled !== false && svc.isActive !== false);
    setPhotosList(initialPhotos);
    latestPhotosRef.current = initialPhotos;
    setFeaturesList(initialFeatures);
    setNewFeatureInput('');
    setBulkFeaturesInput('');
    setShowBulkFeatures(false);

    setPriceInput(String(normPricing.price));
    setOfferEnabledInput(normPricing.offerEnabled);
    setDiscountTypeInput(normPricing.discountType);
    setDiscountValueInput(String(normPricing.discountValue));
    setCustomOfferInput(
      normPricing.customOfferPrice === null ? '' : String(normPricing.customOfferPrice)
    );
    setOfferStartInput(normPricing.offerStartDate || '');
    setOfferEndInput(normPricing.offerEndDate || '');
    setBatchUploads([]);
    setDirty(false);
    setFeedback(null);
  };

  useEffect(() => {
    latestPhotosRef.current = photosList;
  }, [photosList]);

  useEffect(() => {
    if (activeService) {
      hydrateEditorFromService(activeService);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeService?.id]);

  // Keep photosList synced when Firestore updates externally and no unsaved edits exist
  useEffect(() => {
    if (!activeService || dirty || isUploadingAny) return;
    const remotePhotos = getServiceGalleryPhotos(activeService);
    if (JSON.stringify(remotePhotos) !== JSON.stringify(latestPhotosRef.current)) {
      latestPhotosRef.current = remotePhotos;
      setPhotosList(remotePhotos);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeService?.photos, activeService?.imageUrl]);

  const isUploadingAny =
    batchUploads.some((item) => item.status === 'uploading' || item.status === 'queued') ||
    replacingIndex !== null;

  const livePricingPreview = useMemo(() => {
    if (!activeService) return null;
    return calculateServicePricing(
      {
        ...activeService,
        price: Number(priceInput) || 0,
        offerEnabled: offerEnabledInput,
        discountType: discountTypeInput,
        discountValue: Number(discountValueInput) || 0,
        customOfferPrice: customOfferInput === '' ? null : Number(customOfferInput) || 0,
        offerStartDate: offerStartInput,
        offerEndDate: offerEndInput,
      },
      settings
    );
  }, [
    activeService,
    priceInput,
    offerEnabledInput,
    discountTypeInput,
    discountValueInput,
    customOfferInput,
    offerStartInput,
    offerEndInput,
    settings,
  ]);

  const handleSelectService = (svc: ServiceItem) => {
    setSelectedServiceId(svc.id);
    hydrateEditorFromService(svc);
  };

  const enqueueServicePhotoSave = (
    targetService: ServiceItem,
    computeNextPhotos: (currentPhotos: string[]) => string[],
    successMessage?: string
  ): Promise<boolean> => {
    const run = async (): Promise<boolean> => {
      const nextPhotos = computeNextPhotos(latestPhotosRef.current);
      const syncedMedia = syncServicePhotosAndCover(nextPhotos);
      latestPhotosRef.current = syncedMedia.photos;
      setPhotosList(syncedMedia.photos);

      try {
        await upsertService(
          {
            ...targetService,
            id: targetService.id,
            serviceId: targetService.id,
            imageUrl: syncedMedia.imageUrl,
            photos: syncedMedia.photos,
          },
          liveCategories
        );
        if (successMessage) {
          setFeedback({ type: 'success', text: successMessage });
        }
        return true;
      } catch (err) {
        setFeedback({
          type: 'error',
          text: formatFirestoreUiError(
            err,
            'Photo uploaded, but saving to Firebase failed. Tap "Save All Changes" to retry.'
          ),
        });
        setDirty(true);
        return false;
      }
    };

    const resultPromise = photoWriteQueueRef.current.then(run, run);
    photoWriteQueueRef.current = resultPromise.then(
      () => undefined,
      () => undefined
    );
    return resultPromise;
  };

  const handleMultiPhotoUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !activeService) return;
    const targetService = activeService;
    const remainingSlots = Math.max(0, MAX_SERVICE_PHOTOS - latestPhotosRef.current.length);
    if (remainingSlots <= 0) {
      setFeedback({
        type: 'error',
        text: `Maximum ${MAX_SERVICE_PHOTOS} photos reached for this service. Delete or replace an existing photo first.`,
      });
      return;
    }

    const selectedFiles = Array.from(fileList).slice(0, remainingSlots);
    setFeedback(null);

    if (selectedFiles.length === 1) {
      const file = selectedFiles[0];
      const validationErr = validateImageFileForUpload(file);
      if (validationErr) {
        setFeedback({ type: 'error', text: validationErr });
        return;
      }
      let previewUrl = '';
      try {
        previewUrl = URL.createObjectURL(file);
      } catch {
        // Ignore preview URL creation failure
      }
      setPhotoPreview({
        mode: 'add',
        file,
        previewUrl,
        uploading: false,
        percent: 0,
        error: null,
      });
      return;
    }

    let persistedCount = 0;
    const results = await uploadMultipleMediaFiles({
      files: selectedFiles,
      folder: 'services',
      concurrency: 2,
      onItemUpdate: (item) => {
        setBatchUploads((prev) => {
          const exists = prev.some((p) => p.id === item.id);
          if (!exists) return [...prev, item];
          return prev.map((p) => (p.id === item.id ? item : p));
        });
      },
      onItemSuccess: async (item) => {
        if (!item.url) return;
        const ok = await enqueueServicePhotoSave(targetService, (prev) =>
          syncServicePhotosAndCover([...prev, item.url!]).photos
        );
        if (ok) {
          persistedCount += 1;
        }
      },
    });

    const successCount = results.filter((r) => r.status === 'done' && r.url).length;
    const failedItems = results.filter((r) => r.status === 'error');
    if (successCount > 0 && failedItems.length === 0) {
      setFeedback({
        type: 'success',
        text:
          persistedCount > 0
            ? `${persistedCount} photo(s) uploaded and synced live to Firebase!`
            : `${successCount} photo(s) uploaded! Click "Save All Changes" to sync.`,
      });
    } else if (failedItems.length > 0) {
      setFeedback({
        type: 'error',
        text:
          failedItems[0]?.error ||
          `${failedItems.length} photo(s) failed to upload. Please check connection and retry.`,
      });
    }
  };

  const handleRetryBatchItem = async (failedItem: BatchUploadItemState) => {
    if (!activeService) return;
    const targetService = activeService;
    setFeedback(null);
    setBatchUploads((prev) =>
      prev.map((item) =>
        item.id === failedItem.id ? { ...item, status: 'uploading', progress: 5, error: undefined } : item
      )
    );

    try {
      const res = await uploadAdminWebsitePhoto({
        file: failedItem.file,
        folder: 'services',
        maxWidth: 900,
        onProgress: (pct) => {
          setBatchUploads((prev) =>
            prev.map((item) => (item.id === failedItem.id ? { ...item, progress: pct } : item))
          );
        },
      });

      const ok = await enqueueServicePhotoSave(targetService, (prev) =>
        syncServicePhotosAndCover([...prev, res.url]).photos
      );

      setBatchUploads((prev) =>
        prev.map((item) =>
          item.id === failedItem.id ? { ...item, status: 'done', progress: 100, url: res.url } : item
        )
      );

      if (ok) {
        setFeedback({
          type: 'success',
          text: 'Retried and saved photo live to Firebase!',
        });
      }
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setBatchUploads((prev) =>
        prev.map((item) =>
          item.id === failedItem.id ? { ...item, status: 'error', progress: 0, error: msg } : item
        )
      );
      setFeedback({
        type: 'error',
        text: msg,
      });
    }
  };

  const handleTriggerReplacePhoto = (index: number) => {
    if (isUploadingAny || !activeService) return;
    const targetUrl = latestPhotosRef.current[index];
    if (targetUrl && isPhotoLocked(localLockedPhotos, servicePhotoLockKey(activeService.id, targetUrl))) {
      setFeedback({
        type: 'error',
        text: formatPhotoLockedWarning(`Photo #${index + 1}`),
      });
      return;
    }
    replaceTargetIdxRef.current = index;
    replaceInputRef.current?.click();
  };

  const handleReplacePhotoFile = (fileList: FileList | null) => {
    const file = fileList && fileList[0];
    const targetIdx = replaceTargetIdxRef.current;
    replaceTargetIdxRef.current = null;
    if (!file || targetIdx === null || !activeService) return;
    const targetUrl = latestPhotosRef.current[targetIdx];
    if (targetUrl && isPhotoLocked(localLockedPhotos, servicePhotoLockKey(activeService.id, targetUrl))) {
      setFeedback({
        type: 'error',
        text: formatPhotoLockedWarning(`Photo #${targetIdx + 1}`),
      });
      return;
    }

    const validationErr = validateImageFileForUpload(file);
    if (validationErr) {
      setFeedback({ type: 'error', text: validationErr });
      return;
    }

    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore preview URL creation failure
    }

    setFeedback(null);
    setPhotoPreview({
      mode: 'replace',
      targetIdx,
      file,
      previewUrl,
      uploading: false,
      percent: 0,
      error: null,
    });
  };

  const closePhotoPreviewModal = () => {
    if (photoPreview?.uploading) return;
    if (photoPreview?.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreview.previewUrl);
    }
    setPhotoPreview(null);
  };

  const handleConfirmPhotoPreview = async () => {
    if (!photoPreview || !activeService || photoPreview.uploading) return;
    const targetService = activeService;

    setPhotoPreview((prev) => (prev ? { ...prev, uploading: true, percent: 6, error: null } : null));
    if (photoPreview.mode === 'replace') {
      setReplacingIndex(photoPreview.targetIdx);
      setReplaceProgress(6);
    }

    try {
      const oldUrl =
        photoPreview.mode === 'replace'
          ? latestPhotosRef.current[photoPreview.targetIdx]
          : undefined;
      const res = await uploadAdminWebsitePhoto({
        file: photoPreview.file,
        folder: 'services',
        maxWidth: 900,
        onProgress: (pct) => {
          setPhotoPreview((prev) => (prev ? { ...prev, percent: pct } : null));
          if (photoPreview.mode === 'replace') setReplaceProgress(pct);
        },
      });

      if (photoPreview.mode === 'replace') {
        const nextPhotos = replaceGalleryPhoto(
          latestPhotosRef.current,
          photoPreview.targetIdx,
          res.url
        );
        const saved = await enqueueServicePhotoSave(
          targetService,
          (prev) => replaceGalleryPhoto(prev, photoPreview.targetIdx, res.url),
          `Photo #${photoPreview.targetIdx + 1} replaced and saved live to Firebase!`
        );
        const updatedServicesList = services.map((s) =>
          s.id === targetService.id
            ? { ...s, photos: nextPhotos, imageUrl: nextPhotos[0] || '' }
            : s
        );
        if (
          saved &&
          oldUrl &&
          oldUrl !== res.url &&
          shouldDeleteStorageMediaUrl(oldUrl, settings, updatedServicesList)
        ) {
          void deleteAdminWebsitePhoto(oldUrl);
        }
      } else {
        await enqueueServicePhotoSave(
          targetService,
          (prev) => syncServicePhotosAndCover([...prev, res.url]).photos,
          'Photo uploaded and saved live to Firebase!'
        );
      }

      if (photoPreview.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreview.previewUrl);
      }
      setPhotoPreview(null);
    } catch (err) {
      const message = formatStorageUploadError(err);
      setPhotoPreview((prev) =>
        prev ? { ...prev, uploading: false, percent: 0, error: message } : null
      );
      setFeedback({ type: 'error', text: message });
    } finally {
      setReplacingIndex(null);
      setReplaceProgress(0);
    }
  };

  const handleMovePhoto = (index: number, direction: -1 | 1) => {
    if (!activeService) return;
    void enqueueServicePhotoSave(
      activeService,
      (prev) => moveGalleryPhoto(prev, index, direction),
      'Photo order updated and saved live!'
    );
  };

  const handleSetPrimaryPhoto = (index: number) => {
    if (!activeService) return;
    void enqueueServicePhotoSave(
      activeService,
      (prev) => setPrimaryGalleryPhoto(prev, index),
      'Primary cover photo updated and saved live!'
    );
  };

  const handleDeletePhoto = (index: number) => {
    if (!activeService) return;
    const targetUrl = latestPhotosRef.current[index];
    if (targetUrl && isPhotoLocked(localLockedPhotos, servicePhotoLockKey(activeService.id, targetUrl))) {
      setFeedback({
        type: 'error',
        text: formatPhotoLockedWarning(`Photo #${index + 1}`),
      });
      return;
    }
    setPendingDeletePhotoIdx(index);
  };

  const handleConfirmDeletePhoto = async () => {
    if (pendingDeletePhotoIdx === null || !activeService || deletingPhoto) return;
    const index = pendingDeletePhotoIdx;
    const targetUrl = latestPhotosRef.current[index];
    if (targetUrl && isPhotoLocked(localLockedPhotos, servicePhotoLockKey(activeService.id, targetUrl))) {
      setPendingDeletePhotoIdx(null);
      setFeedback({
        type: 'error',
        text: formatPhotoLockedWarning(`Photo #${index + 1}`),
      });
      return;
    }
    setDeletingPhoto(true);

    try {
      const nextPhotos = removeGalleryPhoto(latestPhotosRef.current, index);
      const ok = await enqueueServicePhotoSave(
        activeService,
        (prev) => removeGalleryPhoto(prev, index),
        'Service photo removed permanently and synced live!'
      );
      const updatedServicesList = services.map((s) =>
        s.id === activeService.id
          ? { ...s, photos: nextPhotos, imageUrl: nextPhotos[0] || '' }
          : s
      );
      if (
        ok &&
        targetUrl &&
        shouldDeleteStorageMediaUrl(targetUrl, settings, updatedServicesList)
      ) {
        await deleteAdminWebsitePhoto(targetUrl);
      }
      setPendingDeletePhotoIdx(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to remove service photo.'),
      });
    } finally {
      setDeletingPhoto(false);
    }
  };

  const handleAddFeature = () => {
    const clean = newFeatureInput.trim();
    if (!clean) return;
    if (featuresList.length >= MAX_SERVICE_FEATURES) {
      setFeedback({
        type: 'error',
        text: `Maximum ${MAX_SERVICE_FEATURES} features allowed per service.`,
      });
      return;
    }
    setFeaturesList((prev) => sanitizeServiceFeatures([...prev, clean]));
    setNewFeatureInput('');
    setDirty(true);
  };

  const handleApplyBulkFeatures = () => {
    const parsed = parseServiceFeaturesInput(bulkFeaturesInput);
    if (parsed.length === 0) return;
    setFeaturesList((prev) => sanitizeServiceFeatures([...prev, ...parsed]));
    setBulkFeaturesInput('');
    setShowBulkFeatures(false);
    setDirty(true);
  };

  const handleUpdateFeatureAt = (idx: number, nextVal: string) => {
    setFeaturesList((prev) => prev.map((item, i) => (i === idx ? nextVal : item)));
    setDirty(true);
  };

  const handleMoveFeature = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= featuresList.length) return;
    const next = [...featuresList];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setFeaturesList(next);
    setDirty(true);
  };

  const handleDeleteFeature = (idx: number) => {
    setFeaturesList((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  };

  const validateDetailsDraft = (): boolean => {
    if (!activeService) return false;
    if (isUploadingAny) {
      setFeedback({
        type: 'error',
        text: 'Please wait until all photo uploads finish before saving.',
      });
      return false;
    }

    const cleanName = nameInput.trim();
    const cleanDesc = descriptionInput.trim();
    if (!cleanName || !cleanDesc) {
      setFeedback({
        type: 'error',
        text: 'Service title and full description are required.',
      });
      return false;
    }

    const pricingValidation = validateServicePricingInput({
      serviceName: cleanName,
      price: priceInput,
      offerEnabled: offerEnabledInput,
      discountType: discountTypeInput,
      discountValue: discountValueInput,
      customOfferPrice: customOfferInput === '' ? null : customOfferInput,
      offerStartDate: offerStartInput,
      offerEndDate: offerEndInput,
    });

    if (!pricingValidation.valid) {
      setFeedback({
        type: 'error',
        text: pricingValidation.firstError || 'Please verify price and discount fields.',
      });
      return false;
    }
    return true;
  };

  const commitSaveChanges = async () => {
    if (!activeService || !validateDetailsDraft()) return;
    const cleanName = nameInput.trim();
    const cleanDesc = descriptionInput.trim();
    const matchedCat = liveCategories.find((c) => c.id === categoryIdInput);
    const syncedMedia = syncServicePhotosAndCover(photosList);
    const cleanFeatures = sanitizeServiceFeatures(featuresList);
    const normalizedPricing = normalizeServiceDiscountFields({
      price: Number(priceInput),
      offerEnabled: offerEnabledInput,
      discountType: discountTypeInput,
      discountValue: Number(discountValueInput) || 0,
      customOfferPrice: customOfferInput === '' ? null : Number(customOfferInput),
      offerStartDate: offerStartInput,
      offerEndDate: offerEndInput,
    });

    setSaving(true);
    setFeedback(null);

    try {
      await withLoading(async () => {
        await upsertService(
          {
            ...activeService,
            id: activeService.id,
            serviceId: activeService.id,
            name: cleanName,
            serviceName: cleanName,
            categoryId: categoryIdInput || resolveServiceCategoryId(activeService, liveCategories),
            category: matchedCat?.name || activeService.category,
            description: cleanDesc,
            turnaround: turnaroundInput.trim() || '24 hrs',
            enabled: enabledInput,
            isActive: enabledInput,
            status: enabledInput ? 'active' : 'inactive',
            imageUrl: syncedMedia.imageUrl,
            photos: syncedMedia.photos,
            features: cleanFeatures,
            deliverables:
              cleanFeatures.length > 0
                ? cleanFeatures.slice(0, 8)
                : activeService.deliverables || ['High-Res Output'],
            ...normalizedPricing,
            originalPrice: normalizedPricing.price,
          },
          liveCategories
        );
        setPhotosList(syncedMedia.photos);
        setFeaturesList(cleanFeatures);
        setDetailsPreviewOpen(false);
        setDirty(false);
        setFeedback({
          type: 'success',
          text: `All Changes Saved Successfully — "${cleanName}" synced live across the website.`,
        });
      }, 'Saving service details & photos...');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to save service changes to Firestore.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitSaveChanges();
  };

  const handleOpenDetailsPreview = () => {
    if (!validateDetailsDraft()) return;
    setFeedback(null);
    setDetailsPreviewOpen(true);
  };

  return (
    <div className="space-y-5" data-testid="admin-service-details-manager">
      {/* Header */}
      <div className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#4975B9]">
            <Images className="w-4 h-4 gd-svg-blink-glow" aria-hidden="true" />
            <span>Service Gallery, Features &amp; Pricing Control</span>
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#000000]">
            SERVICE DETAILS MANAGER
          </h2>
          <p className="text-xs sm:text-sm text-[#000000]/75">
            Select any service from any category, upload &amp; reorder multiple photos, edit description, delivery time, features, and prices — synced live to customers.
          </p>
        </div>

        {activeService && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {dirty && !saving && (
              <span className="px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold">
                Unsaved Changes
              </span>
            )}
            <button
              type="button"
              disabled={saving || isUploadingAny}
              onClick={handleOpenDetailsPreview}
              data-testid="sdm-preview-btn-top"
              className="gd-glow-btn-blue px-4 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
              <span>Preview Before Saving</span>
            </button>
            <button
              type="button"
              disabled={saving || isUploadingAny}
              onClick={() => void commitSaveChanges()}
              data-testid="sdm-save-btn-top"
              className="gd-glow-btn-royal px-5 py-3 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0 shadow-md"
            >
              {saving ? (
                <BouncingDots size="xs" variant="white" label="Saving..." />
              ) : (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{dirty ? 'Save All Changes *' : 'Save All Changes'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl px-4 py-3 border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-[#41D181]/20 border-[#41D181] text-[#000000]'
          }`}
        >
          {feedback.type === 'success' && (
            <CheckCircle2 className="w-5 h-5 text-[#2EBB6C] shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: All Categories & Service Selector */}
        <aside className="xl:col-span-4 bg-white border border-[#ACC0ED] rounded-2xl p-4 space-y-3.5 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm sm:text-base text-[#000000]">
              Select Service ({filteredServices.length})
            </h3>
            <span className="text-[11px] font-bold text-[#4975B9]">
              All Categories
            </span>
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter services by category"
            className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-xs sm:text-sm font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
          >
            <option value="ALL">All Categories ({sortedAllServices.length})</option>
            {liveCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[#4975B9] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search service name..."
              aria-label="Search service name"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-xs sm:text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
          </div>

          <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
            {filteredServices.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                No services match your filter.
              </p>
            ) : (
              filteredServices.map((svc) => {
                const isSelected = svc.id === selectedServiceId;
                const catId = resolveServiceCategoryId(svc, liveCategories);
                const catObj = liveCategories.find((c) => c.id === catId);
                const photosCount = getServiceGalleryPhotos(svc).length;
                const svcPricing = calculateServicePricing(svc, settings);

                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => handleSelectService(svc)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#4975B9] border-[#4975B9] text-white shadow-sm'
                        : 'bg-white border-[#ACC0ED]/70 hover:border-[#4975B9] hover:bg-[#ACC0ED]/20 text-[#000000]'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-[#ACC0ED]/60 bg-white flex items-center justify-center">
                      {photosCount > 0 ? (
                        <SafeImage
                          src={getServiceGalleryPhotos(svc)[0]}
                          alt={svc.name}
                          className="w-full h-full"
                        />
                      ) : (
                        <ServiceIcon service={svc} size="sm" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-xs sm:text-sm truncate">{svc.name}</p>
                      <div
                        className={`flex flex-wrap items-center gap-1.5 text-[10px] mt-0.5 ${
                          isSelected ? 'text-[#DBE6FB]' : 'text-slate-600'
                        }`}
                      >
                        <span className="truncate max-w-[120px]">
                          {catObj?.name || svc.category}
                        </span>
                        <span>·</span>
                        <span className="font-mono-tabular font-bold">
                          {svcPricing.finalOfferPrice > 0
                            ? formatPriceINR(svcPricing.finalOfferPrice)
                            : 'Quote'}
                        </span>
                        <span>·</span>
                        <span className="font-semibold">
                          {photosCount} {photosCount === 1 ? 'photo' : 'photos'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT COLUMN: Service Details, Photos, Features & Pricing Form */}
        {activeService ? (
          <form
            onSubmit={handleSaveChanges}
            className="xl:col-span-8 space-y-5"
          >
            {/* 1. SERVICE PHOTO GALLERY MANAGER */}
            <section className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] flex items-center gap-2">
                    <Images className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                    <span>
                      Service Photos ({photosList.length} / {MAX_SERVICE_PHOTOS})
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600">
                    Upload sample photos for the customer View Details gallery. Photo #1 shows first in the popup.
                  </p>
                </div>

                <div>
                  <input
                    ref={multiUploadInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      void handleMultiPhotoUpload(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      void handleReplacePhotoFile(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isUploadingAny || photosList.length >= MAX_SERVICE_PHOTOS}
                    onClick={() => multiUploadInputRef.current?.click()}
                    data-testid="sdm-upload-photos-btn"
                    className="gd-glow-btn-royal px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-55"
                  >
                    <ImagePlus className="w-4 h-4" aria-hidden="true" />
                    <span>Upload Multiple Photos</span>
                  </button>
                </div>
              </div>

              {/* Active Upload Progress List */}
              {batchUploads.length > 0 && (
                <div className="space-y-2 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4975B9]">
                    Studio Media Upload Progress
                  </p>
                  <div className="space-y-1.5">
                    {batchUploads.map((item) => (
                      <div key={item.id} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-[#000000]">
                            {item.fileName}
                          </span>
                          <span
                            className={`font-mono-tabular font-bold ${
                              item.status === 'error'
                                ? 'text-rose-600'
                                : item.status === 'done'
                                  ? 'text-[#2EBB6C]'
                                  : 'text-[#4975B9]'
                            }`}
                          >
                            {item.status === 'error' ? 'Failed' : `${item.progress}%`}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white overflow-hidden border border-[#ACC0ED]/60">
                          <div
                            className={`h-full transition-all duration-200 ${
                              item.status === 'error'
                                ? 'bg-rose-500'
                                : item.status === 'done'
                                  ? 'bg-[#41D181]'
                                  : 'bg-[#4975B9]'
                            }`}
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                        {item.error && (
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <p className="text-[11px] text-rose-600 font-medium">{item.error}</p>
                            <button
                              type="button"
                              onClick={() => void handleRetryBatchItem(item)}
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
                </div>
              )}

              {/* Photo Cards Grid */}
              {photosList.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-[#ACC0ED] bg-[#ACC0ED]/10 p-6 text-center space-y-2">
                  <Upload className="w-8 h-8 text-[#4975B9] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-bold text-[#000000]">
                    No service photos uploaded yet
                  </p>
                  <p className="text-xs text-slate-600">
                    Upload one or more photos above to show rich previews in the customer View Details gallery.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {photosList.map((url, idx) => {
                    const isPrimary = idx === 0;
                    const isReplacingThis = replacingIndex === idx;
                    const lockKey = servicePhotoLockKey(activeService.id, url);
                    const isLocked = isPhotoLocked(localLockedPhotos, lockKey);

                    return (
                      <div
                        key={`${url}-${idx}`}
                        className={`rounded-2xl border p-2.5 space-y-2.5 transition-all ${
                          isLocked
                            ? LOCKED_CARD_CLASS
                            : isPrimary
                              ? 'bg-white border-[#4975B9] ring-2 ring-[#4975B9]/20'
                              : 'bg-white border-[#ACC0ED]'
                        }`}
                      >
                        <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-slate-100 border border-[#ACC0ED]/60">
                          <SafeImage
                            src={url}
                            alt={`${nameInput || activeService.name} photo ${idx + 1}`}
                            className="w-full h-full"
                          />
                          <span
                            className={`absolute top-2 left-2 px-2 py-0.5 rounded-lg text-[10px] font-extrabold shadow-xs ${
                              isPrimary
                                ? 'bg-[#4975B9] text-white'
                                : 'bg-[#121B30]/80 text-white'
                            }`}
                          >
                            {isPrimary ? 'Primary #1' : `#${idx + 1}`}
                          </span>
                          <div className="absolute top-2 right-2">
                            <PhotoLockBadge locked={isLocked} />
                          </div>
                          {isReplacingThis && (
                            <div className="absolute inset-0 bg-[#121B30]/75 text-white flex flex-col items-center justify-center gap-1 text-xs font-bold">
                              <span>Replacing {replaceProgress}%</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <PhotoLockToggleButton
                            lockKey={lockKey}
                            url={url}
                            locked={isLocked}
                            label={`Photo #${idx + 1}`}
                            compact
                            onError={(text) => setFeedback({ type: 'error', text })}
                            onChanged={(nextLocks, isNowLocked) => {
                              const normalized = normalizeLockedPhotosMap(nextLocks);
                              setLocalLockedPhotos(normalized);
                              onLockedPhotosUpdated?.(normalized);
                              setFeedback({
                                type: 'success',
                                text: isNowLocked
                                  ? `Photo #${idx + 1} locked permanently.`
                                  : `Photo #${idx + 1} unlocked.`,
                              });
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0 || isUploadingAny}
                              onClick={() => handleMovePhoto(idx, -1)}
                              aria-label={`Move photo ${idx + 1} left`}
                              className="p-1.5 rounded-lg border border-[#ACC0ED] text-[#121B30] hover:bg-[#ACC0ED]/35 disabled:opacity-40 cursor-pointer"
                              title="Move Earlier"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === photosList.length - 1 || isUploadingAny}
                              onClick={() => handleMovePhoto(idx, 1)}
                              aria-label={`Move photo ${idx + 1} right`}
                              className="p-1.5 rounded-lg border border-[#ACC0ED] text-[#121B30] hover:bg-[#ACC0ED]/35 disabled:opacity-40 cursor-pointer"
                              title="Move Later"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            {!isPrimary && (
                              <button
                                type="button"
                                disabled={isUploadingAny}
                                onClick={() => handleSetPrimaryPhoto(idx)}
                                className="px-2 py-1 rounded-lg bg-[#ACC0ED]/30 border border-[#ACC0ED] text-[10px] font-bold text-[#121B30] hover:bg-[#4975B9] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                title="Set as Primary Photo #1"
                              >
                                <Star className="w-3 h-3" aria-hidden="true" />
                                <span>Primary</span>
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isUploadingAny || isLocked}
                              title={
                                isLocked
                                  ? 'Unlock this photo before replacing'
                                  : 'Replace photo'
                              }
                              onClick={() => handleTriggerReplacePhoto(idx)}
                              className="px-2 py-1 rounded-lg border border-[#4975B9]/40 text-[10px] font-bold text-[#4975B9] hover:bg-[#4975B9] hover:text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <RefreshCw className="w-3 h-3" aria-hidden="true" />
                              <span>Replace</span>
                            </button>
                            <button
                              type="button"
                              disabled={isUploadingAny || isLocked}
                              title={
                                isLocked
                                  ? 'Unlock this photo before deleting'
                                  : 'Delete photo'
                              }
                              onClick={() => handleDeletePhoto(idx)}
                              aria-label={`Delete photo ${idx + 1}`}
                              className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. TITLE, CATEGORY, DELIVERY & FULL DESCRIPTION */}
            <section className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                  <span>Service Title, Delivery &amp; Full Description</span>
                </h3>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#000000] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabledInput}
                    onChange={(e) => {
                      setEnabledInput(e.target.checked);
                      setDirty(true);
                    }}
                    className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                  />
                  <span>{enabledInput ? 'Visible on Website' : 'Hidden on Website'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#000000]/80">
                    Service Title
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#000000]/80">
                    Category
                  </label>
                  <select
                    value={categoryIdInput}
                    onChange={(e) => {
                      setCategoryIdInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  >
                    {liveCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-bold text-[#000000]/80 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                    <span>Delivery Time</span>
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={turnaroundInput}
                    onChange={(e) => {
                      setTurnaroundInput(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="e.g. 24 hrs, 2-3 Days, Same Day"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-[#000000]/80">
                      Full Service Description
                    </label>
                    <span className="font-mono-tabular text-[11px] text-slate-500">
                      {descriptionInput.length} / 2000
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    required
                    maxLength={2000}
                    value={descriptionInput}
                    onChange={(e) => {
                      setDescriptionInput(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Describe deliverables, style, formats, revisions, and what the customer receives..."
                    className="w-full p-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] leading-relaxed focus:outline-none focus:border-[#4975B9]"
                  />
                </div>
              </div>
            </section>

            {/* 3. INCLUDED FEATURES & BENEFITS */}
            <section className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                    <span>
                      Included Features &amp; Benefits ({featuresList.length} /{' '}
                      {MAX_SERVICE_FEATURES})
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600">
                    Shown inside the View Details popup with checkmarks.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowBulkFeatures((s) => !s)}
                  className="text-xs font-bold text-[#4975B9] hover:underline cursor-pointer"
                >
                  {showBulkFeatures ? 'Close Bulk Add' : '+ Bulk Paste List'}
                </button>
              </div>

              {showBulkFeatures && (
                <div className="rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3 space-y-2">
                  <textarea
                    rows={3}
                    value={bulkFeaturesInput}
                    onChange={(e) => setBulkFeaturesInput(e.target.value)}
                    placeholder="Paste features separated by new lines or commas..."
                    className="w-full p-2.5 rounded-xl bg-white border border-[#ACC0ED] text-xs sm:text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBulkFeatures}
                    className="gd-glow-btn-blue px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Add Features from List
                  </button>
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={200}
                  value={newFeatureInput}
                  onChange={(e) => setNewFeatureInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddFeature();
                    }
                  }}
                  placeholder="Add a feature or benefit (e.g. Full HD 1080p Output)..."
                  className="flex-1 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
                <button
                  type="button"
                  onClick={handleAddFeature}
                  disabled={!newFeatureInput.trim() || featuresList.length >= MAX_SERVICE_FEATURES}
                  className="gd-glow-btn-blue px-4 h-10 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>

              {featuresList.length > 0 && (
                <ul className="space-y-2">
                  {featuresList.map((feat, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-[#2EBB6C] shrink-0" aria-hidden="true" />
                      <input
                        type="text"
                        maxLength={200}
                        value={feat}
                        onChange={(e) => handleUpdateFeatureAt(idx, e.target.value)}
                        aria-label={`Feature ${idx + 1}`}
                        className="flex-1 h-9 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs sm:text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                      />
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveFeature(idx, -1)}
                        aria-label={`Move feature ${idx + 1} up`}
                        className="p-1.5 rounded-lg border border-[#ACC0ED] text-[#121B30] hover:bg-[#ACC0ED]/35 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === featuresList.length - 1}
                        onClick={() => handleMoveFeature(idx, 1)}
                        aria-label={`Move feature ${idx + 1} down`}
                        className="p-1.5 rounded-lg border border-[#ACC0ED] text-[#121B30] hover:bg-[#ACC0ED]/35 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFeature(idx)}
                        aria-label={`Delete feature ${idx + 1}`}
                        className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 4. PRICING & DISCOUNT SETTINGS */}
            <section className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] flex items-center gap-2">
                  <Tag className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                  <span>Original Price, Discount &amp; Final Price</span>
                </h3>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#000000] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={offerEnabledInput}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setOfferEnabledInput(checked);
                      if (checked && discountTypeInput === 'none') {
                        setDiscountTypeInput('fixed');
                      }
                      setDirty(true);
                    }}
                    className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                  />
                  <span>Enable Service Offer</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#000000]/80">
                    Original Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={priceInput}
                    onChange={(e) => {
                      setPriceInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] font-mono-tabular text-sm font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#000000]/80">
                    Discount Type
                  </label>
                  <select
                    value={discountTypeInput}
                    onChange={(e) => {
                      const nextType = e.target.value as ServiceDiscountType;
                      setDiscountTypeInput(nextType);
                      if (nextType !== 'none') {
                        setOfferEnabledInput(true);
                      }
                      setDirty(true);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  >
                    <option value="none">No Discount</option>
                    <option value="fixed">Fixed Discount (₹)</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="custom_price">Custom Final Price (₹)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  {discountTypeInput === 'custom_price' ? (
                    <>
                      <label className="text-xs font-bold text-[#4975B9]">
                        Custom Offer Price (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        value={customOfferInput}
                        onChange={(e) => {
                          setCustomOfferInput(e.target.value);
                          setDirty(true);
                        }}
                        placeholder="e.g. 199"
                        className="w-full h-10 px-3 rounded-xl bg-white border border-[#4975B9] font-mono-tabular text-sm font-bold text-[#4975B9] focus:outline-none"
                      />
                    </>
                  ) : (
                    <>
                      <label className="text-xs font-bold text-[#000000]/80">
                        {discountTypeInput === 'percentage'
                          ? 'Discount Percentage (%)'
                          : 'Discount Amount (₹)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={discountTypeInput === 'percentage' ? 100 : undefined}
                        disabled={discountTypeInput === 'none'}
                        value={discountValueInput}
                        onChange={(e) => {
                          setDiscountValueInput(e.target.value);
                          setDirty(true);
                        }}
                        className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] font-mono-tabular text-sm font-bold text-[#000000] focus:outline-none focus:border-[#4975B9] disabled:bg-slate-50 disabled:text-slate-400"
                      />
                    </>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#000000]/80">
                    Offer Start Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={offerStartInput}
                    onChange={(e) => {
                      setOfferStartInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#000000]/80">
                    Offer End Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={offerEndInput}
                    onChange={(e) => {
                      setOfferEndInput(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                {livePricingPreview && (
                  <div className="rounded-xl bg-[#ACC0ED]/25 border border-[#4975B9]/35 px-3.5 py-2 flex flex-col justify-center">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Customer Final Price
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-tabular text-lg font-extrabold text-[#000000]">
                        {formatPriceINR(livePricingPreview.finalOfferPrice)}
                      </span>
                      {livePricingPreview.discountAmount > 0 && (
                        <span className="text-xs font-bold text-[#2EBB6C]">
                          (-{formatPriceINR(livePricingPreview.discountAmount)} ·{' '}
                          {livePricingPreview.discountPercentage}% OFF)
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#ACC0ED]/60">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                  <span>
                    Service ID: <code className="font-mono-tabular font-bold text-[#121B30]">{activeService.id}</code>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={saving || isUploadingAny}
                    onClick={handleOpenDetailsPreview}
                    data-testid="sdm-preview-btn-bottom"
                    className="gd-glow-btn-blue px-4 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                    <span>Preview Before Saving</span>
                  </button>
                  <button
                    type="submit"
                    disabled={saving || isUploadingAny}
                    data-testid="sdm-save-btn-bottom"
                    className="gd-glow-btn-royal px-6 py-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-md"
                  >
                    {saving ? (
                      <BouncingDots size="xs" variant="white" label="Saving..." />
                    ) : (
                      <>
                        <Save className="w-4 h-4" aria-hidden="true" />
                        <span>Save All Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </section>
          </form>
        ) : (
          <div className="xl:col-span-8 bg-white border border-[#ACC0ED] rounded-2xl p-8 text-center">
            <CategoryLogo category={liveCategories[0]} size="md" />
            <p className="text-sm font-bold text-[#000000] mt-3">
              Select a service on the left to manage its photos and details.
            </p>
          </div>
        )}
      </div>

      <AdminSavePreviewModal
        open={Boolean(photoPreview)}
        title={
          photoPreview?.mode === 'replace'
            ? `Replace Photo #${photoPreview.targetIdx + 1}`
            : 'Add Service Gallery Photo'
        }
        subtitle={
          activeService?.name
            ? `Preview photo for "${activeService.name}" before saving permanently.`
            : undefined
        }
        file={photoPreview?.file || null}
        previewUrl={photoPreview?.previewUrl}
        isContain={false}
        uploading={Boolean(photoPreview?.uploading)}
        progressPercent={photoPreview?.percent || 0}
        error={photoPreview?.error || null}
        confirmLabel={
          photoPreview?.mode === 'replace'
            ? 'Confirm & Replace Photo'
            : 'Confirm & Upload Photo'
        }
        onCancel={closePhotoPreviewModal}
        onConfirm={handleConfirmPhotoPreview}
      />

      <AdminSavePreviewModal
        open={Boolean(detailsPreviewOpen && activeService)}
        title={`View Details Preview: ${nameInput || activeService?.name || ''}`}
        subtitle="Review customer-facing details, gallery cover, features, and pricing before publishing live."
        previewUrl={resolveAssetUrl(photosList[0])}
        isContain={false}
        uploading={saving}
        confirmLabel="Confirm & Save All Changes"
        onCancel={() => {
          if (!saving) setDetailsPreviewOpen(false);
        }}
        onConfirm={commitSaveChanges}
      >
        {activeService && livePricingPreview && (
          <div className="rounded-2xl bg-[#EEF3FC] border border-[#ACC0ED] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#4975B9]">
                  {liveCategories.find((c) => c.id === categoryIdInput)?.name ||
                    activeService.category}
                  {' · '}
                  {turnaroundInput || '24 hrs'}
                  {' · '}
                  {photosList.length} photo(s)
                </p>
                <h4 className="font-display font-bold text-base text-[#000000]">
                  {nameInput}
                </h4>
              </div>
              <div className="text-right shrink-0">
                <span className="font-mono-tabular font-extrabold text-base text-[#000000]">
                  {formatPriceINR(livePricingPreview.finalOfferPrice)}
                </span>
                {livePricingPreview.discountAmount > 0 && (
                  <p className="text-[10px] font-bold text-[#2EBB6C]">
                    {livePricingPreview.discountPercentage}% OFF
                  </p>
                )}
              </div>
            </div>
            <p className="text-xs text-[#000000]/80 leading-relaxed">{descriptionInput}</p>
            {featuresList.length > 0 && (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#121B30] font-semibold">
                {featuresList.slice(0, 8).map((feat, i) => (
                  <li key={i} className="flex items-center gap-1.5 truncate">
                    <Check className="w-3.5 h-3.5 text-[#2EBB6C] shrink-0" aria-hidden="true" />
                    <span className="truncate">{feat}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </AdminSavePreviewModal>

      <AdminDeleteConfirmModal
        open={pendingDeletePhotoIdx !== null}
        title="Delete Service Photo?"
        itemName={
          pendingDeletePhotoIdx !== null
            ? `${nameInput || activeService?.name || 'Service'} — Photo #${pendingDeletePhotoIdx + 1}`
            : ''
        }
        itemTypeLabel="Service Photo"
        description="This will remove this photo from the service gallery and permanently delete unused Storage files. Other photos remain untouched."
        imageUrl={
          pendingDeletePhotoIdx !== null ? photosList[pendingDeletePhotoIdx] : undefined
        }
        deleting={deletingPhoto}
        onCancel={() => {
          if (!deletingPhoto) setPendingDeletePhotoIdx(null);
        }}
        onConfirm={handleConfirmDeletePhoto}
      />
    </div>
  );
};
