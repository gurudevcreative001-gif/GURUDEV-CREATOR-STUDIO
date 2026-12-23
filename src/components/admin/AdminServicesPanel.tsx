import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { SEED_SERVICES } from '../../data/seedCatalog';
import {
  batchUpdateServiceOffers,
  deleteServiceItem,
  reorderServices,
  resetCatalogToDefaultPrices,
  updateSiteSettings,
  upsertService,
} from '../../services/firebaseService';
import type {
  OfferStatus,
  ServiceDiscountType,
  ServiceIconKey,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import { resolveAssetUrl } from '../../utils/assetUrl';
import {
  MAX_CUSTOM_SERVICES,
  countServicesByCategory,
  getCustomAddedServiceCount,
  hasDuplicateServiceInCategory,
  normalizeCategoryConfigList,
  PLATFORM_CATEGORY_IDS,
  resolveServiceCategoryId,
} from '../../utils/categoryUtils';
import { shouldDeleteStorageMediaUrl } from '../../utils/adminMediaCleanup';
import {
  deleteAdminWebsitePhoto,
  uploadAdminWebsitePhoto,
  validateImageFileForUpload,
} from '../../utils/mediaUpload';
import { formatPriceINR } from '../../utils/orderUtils';
import {
  calculateServicePricing,
  normalizeServiceDiscountFields,
  resolveStorewideOfferStatus,
  validateServicePricingInput,
} from '../../utils/pricing';
import {
  getServiceGalleryPhotos,
  syncServicePhotosAndCover,
} from '../../utils/serviceDetailsUtils';
import {
  type BulkPriceDraft,
  type StorewideDealDraft,
  createServicePriceBaselineMap,
  detectModifiedBulkServices,
  hasServicePriceOrOfferChanged,
  hasStorewideDealChanged,
  markBulkServicesSaved,
  normalizeStorewideDealValues,
  reconcileBulkPricingSnapshots,
  serviceToBulkPriceDraft,
  settingsToStorewideDealDraft,
} from '../../utils/bulkPricingChanges';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots } from '../Loaders';
import { inferServiceIconKey, SERVICE_ICON_OPTIONS, ServiceIcon } from '../ServiceIcon';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import { AdminSavePreviewModal } from './AdminSavePreviewModal';

interface AdminServicesPanelProps {
  services: ServiceItem[];
  settings?: SiteSettings;
  mode: 'services' | 'prices' | 'deals';
}

function getOfferStatusBadgeClass(status: OfferStatus): string {
  switch (status) {
    case 'active':
      return 'bg-[#41D181] text-[#000000] border-[#2EBB6C]';
    case 'scheduled':
      return 'bg-[#ACC0ED]/45 text-[#000000] border-[#4975B9]/40';
    case 'expired':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-[#ACC0ED]/25 text-[#000000]/70 border-[#ACC0ED]';
  }
}

type ServiceDeleteTarget =
  | { kind: 'service'; svc: ServiceItem }
  | { kind: 'gallery-photo'; index: number; photoUrl: string };

interface SinglePhotoPreviewState {
  file: File;
  previewUrl: string;
  uploading: boolean;
  percent: number;
  error: string | null;
}

export const AdminServicesPanel: React.FC<AdminServicesPanelProps> = ({
  services,
  settings,
  mode,
}) => {
  const { withLoading } = useLoading();
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [modalPriceInput, setModalPriceInput] = useState('150');
  const [modalDiscountInput, setModalDiscountInput] = useState('0');
  const [modalCustomOfferInput, setModalCustomOfferInput] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceImageUploadPct, setServiceImageUploadPct] = useState(0);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [failedServicePhotos, setFailedServicePhotos] = useState<File[] | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ServiceDeleteTarget | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [singlePhotoPreview, setSinglePhotoPreview] = useState<SinglePhotoPreviewState | null>(null);
  const [servicePreviewOpen, setServicePreviewOpen] = useState(false);

  // Storewide deals state + baseline snapshot (used in mode === 'deals')
  const [storewideBaseline, setStorewideBaseline] = useState<StorewideDealDraft>(() =>
    settingsToStorewideDealDraft(settings)
  );
  const [storewideDraft, setStorewideDraft] = useState<StorewideDealDraft>(() =>
    settingsToStorewideDealDraft(settings)
  );

  useEffect(() => {
    const nextRemote = settingsToStorewideDealDraft(settings);
    setStorewideBaseline((prevBase) => {
      setStorewideDraft((prevDraft) =>
        hasStorewideDealChanged(prevDraft, prevBase) ? prevDraft : nextRemote
      );
      return nextRemote;
    });
  }, [
    settings?.discountPercent,
    settings?.discountFlat,
    settings?.discountLabel,
    settings?.discountStartDate,
    settings?.discountEndDate,
  ]);

  // Bulk Price & Discount baseline snapshot + draft state synced cleanly from Firebase
  const [baselineServicesById, setBaselineServicesById] = useState<Record<string, BulkPriceDraft>>(
    () => createServicePriceBaselineMap(services)
  );
  const [bulkEdits, setBulkEdits] = useState<Record<string, BulkPriceDraft>>(() =>
    createServicePriceBaselineMap(services)
  );

  useEffect(() => {
    setBaselineServicesById((prevBase) => {
      let nextBase = prevBase;
      setBulkEdits((prevDrafts) => {
        const reconciled = reconcileBulkPricingSnapshots(services, prevBase, prevDrafts);
        nextBase = reconciled.baselineById;
        return reconciled.draftsById;
      });
      return nextBase;
    });
  }, [services]);

  const liveCategories = useMemo(
    () => normalizeCategoryConfigList(settings?.categories),
    [settings?.categories]
  );

  const seedServiceIds = useMemo(() => new Set(SEED_SERVICES.map((s) => s.id)), []);
  const customAddedCount = useMemo(
    () => getCustomAddedServiceCount(services, seedServiceIds),
    [services, seedServiceIds]
  );
  const isAtCustomServiceLimit = customAddedCount >= MAX_CUSTOM_SERVICES;
  const serviceCountsByCategory = useMemo(
    () => countServicesByCategory(services, liveCategories),
    [services, liveCategories]
  );

  const isVideoEditingSelected =
    mode === 'services' && categoryFilter === PLATFORM_CATEGORY_IDS.VIDEO_EDITING;

  const sortedServices = useMemo(() => {
    const allSorted = [...services].sort((a, b) => a.displayOrder - b.displayOrder);
    const q = serviceSearch.trim().toLowerCase();
    return allSorted.filter((svc) => {
      if (mode === 'services' && categoryFilter !== 'ALL') {
        if (resolveServiceCategoryId(svc, liveCategories) !== categoryFilter) {
          return false;
        }
      }
      if (q) {
        const matchName = svc.name.toLowerCase().includes(q);
        const matchCat = (svc.category || '').toLowerCase().includes(q);
        if (!matchName && !matchCat) return false;
      }
      return true;
    });
  }, [services, mode, categoryFilter, serviceSearch, liveCategories]);

  const videoEditingCategory = useMemo(
    () => liveCategories.find((c) => c.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING) || null,
    [liveCategories]
  );

  const modifiedServiceIds = useMemo(() => {
    const set = new Set<string>();
    for (const svc of services) {
      const base = baselineServicesById[svc.id] || serviceToBulkPriceDraft(svc);
      const draft = bulkEdits[svc.id] || base;
      if (hasServicePriceOrOfferChanged(draft, base)) {
        set.add(svc.id);
      }
    }
    return set;
  }, [services, bulkEdits, baselineServicesById]);

  const storewideModified = useMemo(
    () =>
      mode === 'deals' && Boolean(settings) && hasStorewideDealChanged(storewideDraft, storewideBaseline),
    [mode, settings, storewideDraft, storewideBaseline]
  );

  const hasUnsavedBulkChanges = modifiedServiceIds.size > 0 || storewideModified;

  const getDraftForService = (svc: ServiceItem): BulkPriceDraft => {
    return bulkEdits[svc.id] || baselineServicesById[svc.id] || serviceToBulkPriceDraft(svc);
  };

  const updateBulkDraft = (svc: ServiceItem, patch: Partial<BulkPriceDraft>) => {
    setFeedback(null);
    setBulkEdits((prev) => {
      const fallback = baselineServicesById[svc.id] || serviceToBulkPriceDraft(svc);
      return {
        ...prev,
        [svc.id]: {
          ...(prev[svc.id] || fallback),
          ...patch,
        },
      };
    });
  };

  const openNewService = () => {
    if (isAtCustomServiceLimit) {
      setFeedback({
        type: 'error',
        text: `Maximum limit of ${MAX_CUSTOM_SERVICES} custom added products/services reached. Edit or delete an existing custom item first.`,
      });
      return;
    }
    const maxOrder = services.reduce((acc, s) => Math.max(acc, s.displayOrder || 0), 0);
    const nextOrder = maxOrder + 1;
    const defaultCat =
      (categoryFilter !== 'ALL' && liveCategories.find((c) => c.id === categoryFilter)) ||
      liveCategories[0];
    setIsNew(true);
    setModalPriceInput('150');
    setModalDiscountInput('0');
    setModalCustomOfferInput('');
    setServiceImageUploadPct(0);
    setIsUploadingImage(false);
    setImageUploadError(null);
    setEditingService({
      id: `custom-service-${Date.now().toString(36)}`,
      name: '',
      categoryId: defaultCat?.id || 'cat-other-designing',
      category: defaultCat?.name || 'Other Designing Services',
      iconKey: isVideoEditingSelected ? 'video' : 'design',
      price: 150,
      discountType: 'none',
      discountValue: 0,
      customOfferPrice: null,
      offerEnabled: false,
      offerStartDate: '',
      offerEndDate: '',
      description: '',
      imageUrl: '',
      enabled: true,
      isActive: true,
      status: 'active',
      displayOrder: nextOrder,
      turnaround: '24 hrs',
      deliverables: isVideoEditingSelected
        ? ['Full HD MP4 Export', '2 Free Revisions']
        : ['High-Res PNG + PDF', '2 Free Revisions'],
    });
    setFeedback(null);
  };

  const openEditService = (svc: ServiceItem) => {
    const resolvedCatId = resolveServiceCategoryId(svc, liveCategories);
    const matchedCat = liveCategories.find((c) => c.id === resolvedCatId);
    const norm = normalizeServiceDiscountFields(svc);
    const galleryPhotos = getServiceGalleryPhotos(svc);
    setIsNew(false);
    setModalPriceInput(String(norm.price));
    setModalDiscountInput(String(norm.discountValue));
    setModalCustomOfferInput(norm.customOfferPrice === null ? '' : String(norm.customOfferPrice));
    setServiceImageUploadPct(0);
    setIsUploadingImage(false);
    setImageUploadError(null);
    setEditingService({
      ...svc,
      categoryId: resolvedCatId,
      category: matchedCat?.name || svc.category,
      iconKey: inferServiceIconKey(svc),
      photos: galleryPhotos,
      imageUrl: galleryPhotos[0] || '',
      status: svc.enabled ? 'active' : 'inactive',
      ...norm,
    });
    setFeedback(null);
  };


  const validateEditingServiceDraft = (): boolean => {
    if (!editingService) return false;
    if (isUploadingImage) {
      setFeedback({
        type: 'error',
        text: 'Photo upload is in progress. Please wait for it to reach 100% before saving.',
      });
      return false;
    }
    if (isNew && isAtCustomServiceLimit) {
      setFeedback({
        type: 'error',
        text: `Maximum limit of ${MAX_CUSTOM_SERVICES} custom added products/services reached.`,
      });
      return false;
    }
    if (!editingService.name.trim() || !editingService.description.trim()) {
      setFeedback({ type: 'error', text: 'Service name and description are required.' });
      return false;
    }

    const resolvedCatId =
      editingService.categoryId || resolveServiceCategoryId(editingService, liveCategories);
    if (
      hasDuplicateServiceInCategory(
        services,
        editingService.name,
        resolvedCatId,
        liveCategories,
        isNew ? undefined : editingService.id
      )
    ) {
      setFeedback({
        type: 'error',
        text: 'A service with this name already exists in the selected category.',
      });
      return false;
    }

    const validation = validateServicePricingInput({
      serviceName: editingService.name,
      price: modalPriceInput,
      offerEnabled: editingService.offerEnabled,
      discountType: editingService.discountType,
      discountValue: modalDiscountInput,
      customOfferPrice: modalCustomOfferInput === '' ? null : modalCustomOfferInput,
      offerStartDate: editingService.offerStartDate,
      offerEndDate: editingService.offerEndDate,
    });
    if (!validation.valid) {
      setFeedback({
        type: 'error',
        text: validation.firstError || 'Please enter a valid price and discount.',
      });
      return false;
    }
    return true;
  };

  const commitSaveService = async () => {
    if (!editingService || !validateEditingServiceDraft()) return;
    const resolvedCatId =
      editingService.categoryId || resolveServiceCategoryId(editingService, liveCategories);
    const matchedCat = liveCategories.find((c) => c.id === resolvedCatId);

    setSaving(true);
    try {
      await withLoading(async () => {
        const normalized = normalizeServiceDiscountFields({
          price: Number(modalPriceInput),
          offerEnabled: editingService.offerEnabled,
          discountType: editingService.discountType,
          discountValue: Number(modalDiscountInput) || 0,
          customOfferPrice: modalCustomOfferInput === '' ? null : Number(modalCustomOfferInput),
          offerStartDate: editingService.offerStartDate,
          offerEndDate: editingService.offerEndDate,
        });
        await upsertService(
          {
            ...editingService,
            categoryId: resolvedCatId,
            category: matchedCat?.name || editingService.category,
            isActive: Boolean(editingService.enabled),
            orderEnabled: editingService.orderEnabled !== false,
            specialOfferBadge: String(editingService.specialOfferBadge || '').trim().slice(0, 60),
            status: editingService.enabled ? 'active' : 'inactive',
            ...normalized,
            originalPrice: normalized.price,
          },
          liveCategories
        );
        setServicePreviewOpen(false);
        setEditingService(null);
        setFeedback({
          type: 'success',
          text: 'Product / service saved and synchronized live across website.',
        });
      }, 'Saving product/service...');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to save service.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitSaveService();
  };

  const handleOpenServiceSavePreview = () => {
    if (!validateEditingServiceDraft()) return;
    setFeedback(null);
    setServicePreviewOpen(true);
  };

  const handleToggleEnabled = async (svc: ServiceItem) => {
    const nextEnabled = !svc.enabled;
    setFeedback(null);
    try {
      await withLoading(
        () =>
          upsertService(
            {
              ...svc,
              enabled: nextEnabled,
              isActive: nextEnabled,
              status: nextEnabled ? 'active' : 'inactive',
            },
            liveCategories
          ),
        'Updating service status...'
      );
      setFeedback({
        type: 'success',
        text: `"${svc.name}" is now ${nextEnabled ? 'Active' : 'Inactive'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, `Failed to update status for "${svc.name}".`),
      });
    }
  };

  const handleToggleVideoEditingVisibility = async () => {
    if (!settings) return;
    const nextEnabled = !(videoEditingCategory?.enabled !== false);
    const nextCategories = liveCategories.map((cat) =>
      cat.id === PLATFORM_CATEGORY_IDS.VIDEO_EDITING ? { ...cat, enabled: nextEnabled } : cat
    );
    setSaving(true);
    try {
      await withLoading(async () => {
        await updateSiteSettings({
          ...settings,
          categories: nextCategories,
        });
        setFeedback({
          type: 'success',
          text: nextEnabled
            ? 'Video Editing Services card is now VISIBLE on the Home Screen.'
            : 'Video Editing Services card is now HIDDEN from the Home Screen.',
        });
      }, 'Updating visibility...');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to update Home Screen visibility.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleMoveService = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedServices.length || reordering) return;
    const moved = sortedServices[index];
    const swapPartner = sortedServices[targetIdx];
    const fullSorted = [...services].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    const fullIdxA = fullSorted.findIndex((s) => s.id === moved.id);
    const fullIdxB = fullSorted.findIndex((s) => s.id === swapPartner.id);
    if (fullIdxA < 0 || fullIdxB < 0) return;

    const reordered = [...fullSorted];
    [reordered[fullIdxA], reordered[fullIdxB]] = [reordered[fullIdxB], reordered[fullIdxA]];

    setReordering(true);
    try {
      await withLoading(() => reorderServices(reordered), 'Reordering services...');
      setFeedback({
        type: 'success',
        text: `Moved "${moved.name}" to position #${targetIdx + 1}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Could not reorder services right now.'),
      });
    } finally {
      setReordering(false);
    }
  };

  const handleDeleteService = (svc: ServiceItem) => {
    setFeedback(null);
    setDeleteTarget({ kind: 'service', svc });
  };

  const handleConfirmDeleteTarget = async () => {
    if (!deleteTarget || deletingTarget) return;
    setDeletingTarget(true);
    setFeedback(null);
    const safeSettings = (settings || { categories: liveCategories }) as SiteSettings;

    try {
      if (deleteTarget.kind === 'service') {
        const svc = deleteTarget.svc;
        const servicePhotos = getServiceGalleryPhotos(svc);
        const remainingServices = services.filter((s) => s.id !== svc.id);
        await withLoading(async () => {
          await deleteServiceItem(svc.id);
          for (const url of servicePhotos) {
            if (shouldDeleteStorageMediaUrl(url, safeSettings, remainingServices)) {
              void deleteAdminWebsitePhoto(url);
            }
          }
          setFeedback({
            type: 'success',
            text: `Deleted "${svc.name}" permanently from catalog and unused Storage.`,
          });
        }, 'Deleting service...');
      } else if (deleteTarget.kind === 'gallery-photo' && editingService) {
        const nextPhotos = [...(editingService.photos || [])];
        nextPhotos.splice(deleteTarget.index, 1);
        const synced = syncServicePhotosAndCover(nextPhotos);
        const updatedDraft = {
          ...editingService,
          photos: synced.photos,
          imageUrl: synced.imageUrl,
        };
        setEditingService(updatedDraft);

        let updatedServicesList = services;
        if (!isNew) {
          const baseSvc = services.find((s) => s.id === editingService.id);
          if (baseSvc) {
            const persistedSvc = {
              ...baseSvc,
              photos: synced.photos,
              imageUrl: synced.imageUrl,
            };
            await upsertService(persistedSvc, liveCategories);
            updatedServicesList = services.map((s) =>
              s.id === baseSvc.id ? persistedSvc : s
            );
          }
        }
        if (
          deleteTarget.photoUrl &&
          shouldDeleteStorageMediaUrl(deleteTarget.photoUrl, safeSettings, updatedServicesList)
        ) {
          void deleteAdminWebsitePhoto(deleteTarget.photoUrl);
        }
      }
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(
          err,
          deleteTarget.kind === 'service'
            ? `Failed to delete "${deleteTarget.svc.name}".`
            : 'Failed to delete gallery photo.'
        ),
      });
    } finally {
      setDeletingTarget(false);
    }
  };

  const closeSinglePhotoPreview = () => {
    if (singlePhotoPreview?.uploading) return;
    if (singlePhotoPreview?.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(singlePhotoPreview.previewUrl);
    }
    setSinglePhotoPreview(null);
  };

  const handleConfirmSinglePhotoUpload = async () => {
    if (!singlePhotoPreview || !editingService || singlePhotoPreview.uploading) return;
    setSinglePhotoPreview((prev) =>
      prev ? { ...prev, uploading: true, percent: 5, error: null } : null
    );
    setIsUploadingImage(true);
    setImageUploadError(null);

    try {
      const res = await uploadAdminWebsitePhoto({
        file: singlePhotoPreview.file,
        folder: 'services',
        maxWidth: 900,
        onProgress: (pct) => {
          setServiceImageUploadPct(pct);
          setSinglePhotoPreview((prev) => (prev ? { ...prev, percent: pct } : null));
        },
      });
      const nextPhotos = [...(editingService.photos || []), res.url].slice(0, 10);
      const synced = syncServicePhotosAndCover(nextPhotos);
      setEditingService({
        ...editingService,
        photos: synced.photos,
        imageUrl: synced.imageUrl,
      });

      if (!isNew) {
        const baseSvc = services.find((s) => s.id === editingService.id);
        if (baseSvc) {
          await upsertService(
            {
              ...baseSvc,
              photos: synced.photos,
              imageUrl: synced.imageUrl,
            },
            liveCategories
          );
        }
      }

      if (singlePhotoPreview.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(singlePhotoPreview.previewUrl);
      }
      setSinglePhotoPreview(null);
    } catch (err) {
      const msg = formatFirestoreUiError(err, 'Failed to upload gallery photo.');
      setSinglePhotoPreview((prev) =>
        prev ? { ...prev, uploading: false, percent: 0, error: msg } : null
      );
      setImageUploadError(msg);
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveStorewideOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const normalizedStore = normalizeStorewideDealValues(storewideDraft);
    if (!normalizedStore.valid) {
      setFeedback({
        type: 'error',
        text: normalizedStore.error || 'Please enter valid storewide deal values.',
      });
      return;
    }
    if (!hasStorewideDealChanged(storewideDraft, storewideBaseline)) {
      setFeedback({ type: 'success', text: 'All discounts and offers are up to date in Firebase.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await withLoading(async () => {
        await updateSiteSettings({
          ...settings,
          discountPercent: normalizedStore.discountPercent,
          discountFlat: normalizedStore.discountFlat,
          discountLabel: normalizedStore.discountLabel,
          discountStartDate: normalizedStore.discountStartDate,
          discountEndDate: normalizedStore.discountEndDate,
        });
        const nextSavedDraft = settingsToStorewideDealDraft({
          discountPercent: normalizedStore.discountPercent,
          discountFlat: normalizedStore.discountFlat,
          discountLabel: normalizedStore.discountLabel,
          discountStartDate: normalizedStore.discountStartDate,
          discountEndDate: normalizedStore.discountEndDate,
        });
        setStorewideBaseline(nextSavedDraft);
        setStorewideDraft(nextSavedDraft);
        setFeedback({
          type: 'success',
          text: 'Storewide / Festival Offer Saved Successfully',
        });
      }, 'Saving promotional offer...');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to update promotional offer.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAllPricesOrDeals = async () => {
    const detected = detectModifiedBulkServices(services, bulkEdits, baselineServicesById);
    if (detected.validationError) {
      setFeedback({
        type: 'error',
        text: detected.validationError,
      });
      return;
    }

    const storeChanged =
      mode === 'deals' &&
      Boolean(settings) &&
      hasStorewideDealChanged(storewideDraft, storewideBaseline);

    if (detected.changedServices.length === 0 && !storeChanged) {
      setFeedback({
        type: 'success',
        text: 'All prices and discounts are up to date in Firebase.',
      });
      return;
    }

    let normalizedStore: ReturnType<typeof normalizeStorewideDealValues> | null = null;
    if (storeChanged) {
      normalizedStore = normalizeStorewideDealValues(storewideDraft);
      if (!normalizedStore.valid) {
        setFeedback({
          type: 'error',
          text: normalizedStore.error || 'Please enter valid storewide deal values.',
        });
        return;
      }
    }

    setSaving(true);
    setFeedback(null);
    try {
      await withLoading(async () => {
        if (detected.changedServices.length > 0) {
          await batchUpdateServiceOffers(detected.changedServices, liveCategories);
          const updated = markBulkServicesSaved(
            detected.changedServices,
            baselineServicesById,
            bulkEdits
          );
          setBaselineServicesById(updated.baselineById);
          setBulkEdits(updated.draftsById);
        }

        if (storeChanged && settings && normalizedStore) {
          await updateSiteSettings({
            ...settings,
            discountPercent: normalizedStore.discountPercent,
            discountFlat: normalizedStore.discountFlat,
            discountLabel: normalizedStore.discountLabel,
            discountStartDate: normalizedStore.discountStartDate,
            discountEndDate: normalizedStore.discountEndDate,
          });
          const nextSavedStore = settingsToStorewideDealDraft({
            discountPercent: normalizedStore.discountPercent,
            discountFlat: normalizedStore.discountFlat,
            discountLabel: normalizedStore.discountLabel,
            discountStartDate: normalizedStore.discountStartDate,
            discountEndDate: normalizedStore.discountEndDate,
          });
          setStorewideBaseline(nextSavedStore);
          setStorewideDraft(nextSavedStore);
        }

        setFeedback({
          type: 'success',
          text: `All Changes Saved Successfully (${detected.changedServices.length}${storeChanged ? ' + storewide deal' : ''} updated in Firebase).`,
        });
      }, 'Saving...');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to save price & offer changes to Firebase.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmResetDefaultPrices = async () => {
    setSaving(true);
    try {
      await withLoading(async () => {
        const count = await resetCatalogToDefaultPrices(services);
        const resetMap = createServicePriceBaselineMap(
          services.map((svc) => {
            const seedMatch = SEED_SERVICES.find((s) => s.id === svc.id);
            return seedMatch ? { ...svc, price: seedMatch.price, originalPrice: seedMatch.price } : svc;
          })
        );
        setBaselineServicesById(resetMap);
        setBulkEdits(resetMap);
        setResetConfirmOpen(false);
        setFeedback({
          type: 'success',
          text: `Reset ${count} catalog services to default ₹150–₹800 prices in Firestore.`,
        });
      }, 'Resetting default prices...');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err, 'Failed to reset catalog prices.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const modalPricingPreview = editingService
    ? calculateServicePricing(
        {
          ...editingService,
          price: Number(modalPriceInput) || 0,
          discountValue: Number(modalDiscountInput) || 0,
          customOfferPrice:
            modalCustomOfferInput === '' ? null : Number(modalCustomOfferInput) || 0,
        },
        settings
      )
    : null;

  const storewideOfferStatus = useMemo(
    () =>
      resolveStorewideOfferStatus({
        discountPercent: Number(storewideDraft.discountPercent) || 0,
        discountFlat: Number(storewideDraft.discountFlat) || 0,
        discountStartDate: storewideDraft.discountStartDate,
        discountEndDate: storewideDraft.discountEndDate,
      }),
    [storewideDraft]
  );

  // ==========================================================
  // MODE: MANAGE PRICES OR MANAGE DEALS / OFFERS
  // ==========================================================
  if (mode === 'prices' || mode === 'deals') {
    const isDealsMode = mode === 'deals';
    return (
      <div className="space-y-5">
        {isDealsMode && settings && (
          <form onSubmit={handleSaveStorewideOffer} className="bg-white border border-[#ACC0ED] rounded-2xl p-5 space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="flex items-center gap-1.5 text-[#4975B9] text-xs font-bold uppercase tracking-wider">
                    <Percent className="w-4 h-4" aria-hidden="true" />
                    <span>Storewide, Festival &amp; Special Offer</span>
                  </span>
                  <span
                    data-testid="storewide-offer-status-badge"
                    className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${getOfferStatusBadgeClass(
                      storewideOfferStatus
                    )}`}
                  >
                    {storewideOfferStatus}
                  </span>
                </div>
                <h3 className="font-display font-bold text-xl text-[#000000]">
                  Manage Deals &amp; Promotional Offers
                </h3>
                <p className="text-xs text-[#000000]/70 mt-0.5">
                  Configure a festival, special, or storewide discount (0–100% or any flat ₹ amount, blank defaults to 0) applied across services without an individual offer.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving}
                data-testid="save-storewide-deal-btn"
                className="gd-glow-btn-royal px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
              >
                {saving ? (
                  <BouncingDots size="xs" variant="white" label="Saving..." />
                ) : (
                  <>
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>Save Storewide Deal</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]/75">
                  Storewide Discount % (0–100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="0"
                  data-testid="storewide-discount-percent-input"
                  value={storewideDraft.discountPercent}
                  onChange={(e) => {
                    setFeedback(null);
                    setStorewideDraft((prev) => ({ ...prev, discountPercent: e.target.value }));
                  }}
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]/75">
                  Flat Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="0"
                  data-testid="storewide-discount-flat-input"
                  value={storewideDraft.discountFlat}
                  onChange={(e) => {
                    setFeedback(null);
                    setStorewideDraft((prev) => ({ ...prev, discountFlat: e.target.value }));
                  }}
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]/75">
                  Festival / Offer Title
                </label>
                <input
                  type="text"
                  maxLength={80}
                  data-testid="storewide-discount-label-input"
                  value={storewideDraft.discountLabel}
                  onChange={(e) => {
                    setFeedback(null);
                    setStorewideDraft((prev) => ({ ...prev, discountLabel: e.target.value }));
                  }}
                  placeholder="e.g. Diwali Festival Offer"
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]/75">
                  Offer Start Date (Optional)
                </label>
                <input
                  type="date"
                  data-testid="storewide-discount-start-input"
                  value={storewideDraft.discountStartDate}
                  onChange={(e) => {
                    setFeedback(null);
                    setStorewideDraft((prev) => ({ ...prev, discountStartDate: e.target.value }));
                  }}
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]/75">
                  Offer End Date (Optional)
                </label>
                <input
                  type="date"
                  data-testid="storewide-discount-end-input"
                  value={storewideDraft.discountEndDate}
                  onChange={(e) => {
                    setFeedback(null);
                    setStorewideDraft((prev) => ({ ...prev, discountEndDate: e.target.value }));
                  }}
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
            </div>

            {/* Quick Festival & Special Offer Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#ACC0ED]/60">
              <span className="text-[11px] font-bold text-[#000000]/65 mr-1">
                Quick Offer Templates:
              </span>
              {[
                { label: 'Diwali Festival Offer', pct: '20', flat: '0' },
                { label: 'Navratri Special Offer', pct: '15', flat: '0' },
                { label: 'New Year Special Offer', pct: '25', flat: '0' },
                { label: 'Special Studio Offer', pct: '0', flat: '50' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setStorewideDraft((prev) => ({
                      ...prev,
                      discountLabel: preset.label,
                      discountPercent: preset.pct,
                      discountFlat: preset.flat,
                    }));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#ACC0ED]/30 hover:bg-[#4975B9] hover:text-white border border-[#4975B9]/30 text-[11px] font-bold text-[#121B30] transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setStorewideDraft({
                    discountPercent: '0',
                    discountFlat: '0',
                    discountLabel: '',
                    discountStartDate: '',
                    discountEndDate: '',
                  });
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 text-[11px] font-bold text-rose-700 transition-colors cursor-pointer"
              >
                Clear Storewide Offer
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-bold text-xl text-[#000000]">
                {isDealsMode
                  ? `Per-Service Offers & Scheduled Deals (${sortedServices.length})`
                  : `Manage Catalog Prices (${sortedServices.length})`}
              </h3>
              {saving ? (
                <span
                  data-testid="bulk-status-badge"
                  className="px-2.5 py-0.5 rounded-lg bg-[#4975B9]/15 border border-[#4975B9]/40 text-[#121B30] text-xs font-bold"
                >
                  Saving...
                </span>
              ) : hasUnsavedBulkChanges ? (
                <span
                  data-testid="bulk-status-badge"
                  className="px-2.5 py-0.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold"
                >
                  Unsaved Changes ({modifiedServiceIds.size + (storewideModified ? 1 : 0)})
                </span>
              ) : null}
            </div>
            <p className="text-xs sm:text-sm text-[#000000]/75">
              {isDealsMode
                ? 'Toggle individual service offers, select Fixed (₹), Percentage (%), or Custom Price, set schedule dates, and click Save All Deal Changes.'
                : 'Update base MRP prices across all products & services or restore standard studio pricing.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isDealsMode &&
              (!resetConfirmOpen ? (
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  disabled={saving}
                  className="gd-glow-btn-blue px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                  Reset Default Prices (₹150–₹800)
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 bg-[#ACC0ED]/35 border border-[#ACC0ED] px-3 py-1.5 rounded-xl">
                  <span className="text-xs text-[#000000] font-semibold">Reset catalog prices?</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleConfirmResetDefaultPrices}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setResetConfirmOpen(false)}
                    className="px-2 py-1 rounded-lg bg-white border border-[#ACC0ED] text-[#000000] text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ))}

            <button
              type="button"
              onClick={handleSaveAllPricesOrDeals}
              disabled={saving}
              data-testid="save-all-prices-btn"
              className="gd-glow-btn-royal px-5 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer shrink-0 shadow-sm"
            >
              {saving ? (
                <BouncingDots size="xs" variant="white" label="Saving..." />
              ) : (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{isDealsMode ? 'Save All Deal Changes' : 'Save All Price Changes'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3 shadow-xs">
          <div className="relative">
            <Search className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              placeholder="Filter services by name or category..."
              className="w-full min-w-0 h-10 pl-10 pr-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
          </div>
        </div>

        {feedback && (
          <p
            role={feedback.type === 'error' ? 'alert' : 'status'}
            data-testid="bulk-pricing-feedback"
            className={`text-xs font-semibold px-3 py-2 rounded-xl border ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-[#41D181]/20 border-[#41D181] text-[#000000]'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* Mobile Card View for Prices & Deals */}
        <div className="md:hidden space-y-3">
          {sortedServices.map((svc) => {
            const draft = getDraftForService(svc);
            const isModified = modifiedServiceIds.has(svc.id);
            const previewSvc: ServiceItem = {
              ...svc,
              price: Number(draft.price) || 0,
              offerEnabled: draft.offerEnabled,
              discountType: draft.discountType,
              discountValue: Number(draft.discountValue) || 0,
              customOfferPrice:
                draft.customOfferPrice === '' ? null : Number(draft.customOfferPrice),
              offerStartDate: draft.offerStartDate,
              offerEndDate: draft.offerEndDate,
            };
            const preview = calculateServicePricing(previewSvc, settings);
            const categoryLabel =
              liveCategories.find((c) => c.id === resolveServiceCategoryId(svc, liveCategories))
                ?.name || svc.category;

            return (
              <div
                key={`mobile-price-${svc.id}`}
                className={`bg-white border rounded-2xl p-4 space-y-3 shadow-[0_4px_14px_rgba(18,27,48,0.06)] ${
                  isModified ? 'border-amber-400 bg-amber-50/25' : 'border-[#ACC0ED]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#4975B9] truncate">
                      #{svc.displayOrder} · {categoryLabel}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="font-bold text-sm text-[#000000]">{svc.name}</h4>
                      {isModified && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                          Modified
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {preview.discountAmount > 0 && preview.discountPercentage > 0 && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-[#E03131] text-[10px] font-extrabold text-white">
                          -{preview.discountPercentage}%
                        </span>
                      )}
                      <p className="font-mono-tabular font-extrabold text-base text-[#5B4CE6]">
                        {formatPriceINR(preview.finalOfferPrice)}
                      </p>
                    </div>
                    {preview.discountAmount > 0 && (
                      <span className="font-mono-tabular text-[11px] text-[#64748B] line-through block">
                        {formatPriceINR(preview.originalPrice)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#000000]/70">
                      Original Price (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.price}
                      onChange={(e) => updateBulkDraft(svc, { price: e.target.value })}
                      className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] font-mono-tabular text-sm text-[#000000]"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#000000]/70">
                      Offer Active
                    </label>
                    <label className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.offerEnabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateBulkDraft(svc, {
                            offerEnabled: checked,
                            discountType:
                              checked && draft.discountType === 'none'
                                ? 'fixed'
                                : draft.discountType,
                          });
                        }}
                        className="w-4 h-4 accent-[#4975B9]"
                      />
                      <span className="text-xs font-bold text-[#000000]">
                        {draft.offerEnabled ? 'ON' : 'OFF'}
                      </span>
                    </label>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#000000]/70">
                      Discount Type
                    </label>
                    <select
                      value={draft.discountType}
                      onChange={(e) => {
                        const nextType = e.target.value as ServiceDiscountType;
                        updateBulkDraft(svc, {
                          discountType: nextType,
                          offerEnabled: nextType !== 'none' ? true : draft.offerEnabled,
                        });
                      }}
                      className="w-full min-w-0 h-10 px-2.5 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000]"
                    >
                      <option value="none">No Discount</option>
                      <option value="fixed">Fixed (₹)</option>
                      <option value="percentage">Percent (%)</option>
                      <option value="custom_price">Custom Price (₹)</option>
                    </select>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#000000]/70">
                      {draft.discountType === 'custom_price' ? 'Custom Offer ₹' : 'Discount Value'}
                    </label>
                    {draft.discountType === 'custom_price' ? (
                      <input
                        type="number"
                        min={0}
                        placeholder="Offer ₹"
                        value={draft.customOfferPrice}
                        onChange={(e) => updateBulkDraft(svc, { customOfferPrice: e.target.value })}
                        className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#4975B9] font-mono-tabular text-sm font-bold text-[#4975B9]"
                      />
                    ) : draft.discountType === 'none' ? (
                      <div className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center text-xs text-[#000000]/45">
                        —
                      </div>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        max={draft.discountType === 'percentage' ? 100 : undefined}
                        value={draft.discountValue}
                        onChange={(e) => updateBulkDraft(svc, { discountValue: e.target.value })}
                        className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] font-mono-tabular text-sm text-[#000000]"
                      />
                    )}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#000000]/70">
                      Offer Start
                    </label>
                    <input
                      type="date"
                      value={draft.offerStartDate}
                      onChange={(e) => updateBulkDraft(svc, { offerStartDate: e.target.value })}
                      className="w-full min-w-0 h-9 px-2.5 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000]"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#000000]/70">
                      Offer End
                    </label>
                    <input
                      type="date"
                      value={draft.offerEndDate}
                      onChange={(e) => updateBulkDraft(svc, { offerEndDate: e.target.value })}
                      className="w-full min-w-0 h-9 px-2.5 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000]"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table View for Prices & Deals */}
        <div className="hidden md:block bg-white border border-[#ACC0ED] rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#121B30] text-[11px] uppercase text-white border-b border-[#4975B9]/40">
                <tr>
                  <th className="px-3 py-3">#</th>
                  <th className="px-3 py-3">Service</th>
                  <th className="px-3 py-3">Original Price (₹)</th>
                  <th className="px-3 py-3">Offer</th>
                  <th className="px-3 py-3">Discount Type</th>
                  <th className="px-3 py-3">Discount / Offer Value</th>
                  <th className="px-3 py-3">Offer Dates</th>
                  <th className="px-3 py-3">Final Offer Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ACC0ED]/60">
                {sortedServices.map((svc) => {
                  const draft = getDraftForService(svc);
                  const isModified = modifiedServiceIds.has(svc.id);
                  const previewSvc: ServiceItem = {
                    ...svc,
                    price: Number(draft.price) || 0,
                    offerEnabled: draft.offerEnabled,
                    discountType: draft.discountType,
                    discountValue: Number(draft.discountValue) || 0,
                    customOfferPrice:
                      draft.customOfferPrice === '' ? null : Number(draft.customOfferPrice),
                    offerStartDate: draft.offerStartDate,
                    offerEndDate: draft.offerEndDate,
                  };
                  const preview = calculateServicePricing(previewSvc, settings);

                  return (
                    <tr
                      key={svc.id}
                      className={`hover:bg-[#ACC0ED]/15 align-top transition-colors ${
                        isModified ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="px-3 py-3 font-mono-tabular text-xs text-[#000000]/55">
                        {svc.displayOrder}
                      </td>
                      <td className="px-3 py-3 min-w-[160px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-[#000000]">{svc.name}</p>
                          {isModified && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                              Modified
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#4975B9] font-semibold">
                          {liveCategories.find(
                            (c) => c.id === resolveServiceCategoryId(svc, liveCategories)
                          )?.name || svc.category}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="number"
                          min={0}
                          value={draft.price}
                          onChange={(e) => updateBulkDraft(svc, { price: e.target.value })}
                          aria-label={`Original price for ${svc.name}`}
                          className="w-24 h-9 px-2.5 rounded-lg bg-white border border-[#ACC0ED] font-mono-tabular text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none pt-1.5">
                          <input
                            type="checkbox"
                            checked={draft.offerEnabled}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateBulkDraft(svc, {
                                offerEnabled: checked,
                                discountType:
                                  checked && draft.discountType === 'none'
                                    ? 'fixed'
                                    : draft.discountType,
                              });
                            }}
                            aria-label={`Enable offer for ${svc.name}`}
                            className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                          />
                          <span className="text-xs font-semibold text-[#000000]">
                            {draft.offerEnabled ? 'ON' : 'OFF'}
                          </span>
                        </label>
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={draft.discountType}
                          onChange={(e) => {
                            const nextType = e.target.value as ServiceDiscountType;
                            updateBulkDraft(svc, {
                              discountType: nextType,
                              offerEnabled: nextType !== 'none' ? true : draft.offerEnabled,
                            });
                          }}
                          aria-label={`Discount type for ${svc.name}`}
                          className="h-9 px-2 rounded-lg bg-white border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9]"
                        >
                          <option value="none">No Discount</option>
                          <option value="fixed">Fixed (₹)</option>
                          <option value="percentage">Percent (%)</option>
                          <option value="custom_price">Custom Price (₹)</option>
                        </select>
                      </td>
                      <td className="px-3 py-3">
                        {draft.discountType === 'custom_price' ? (
                          <input
                            type="number"
                            min={0}
                            placeholder="Offer ₹"
                            value={draft.customOfferPrice}
                            onChange={(e) =>
                              updateBulkDraft(svc, { customOfferPrice: e.target.value })
                            }
                            aria-label={`Custom offer price for ${svc.name}`}
                            className="w-24 h-9 px-2.5 rounded-lg bg-white border border-[#4975B9] font-mono-tabular text-sm font-bold text-[#4975B9] focus:outline-none focus:border-[#121B30]"
                          />
                        ) : draft.discountType === 'none' ? (
                          <span className="text-xs text-[#000000]/45 pt-2 inline-block">—</span>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            max={draft.discountType === 'percentage' ? 100 : undefined}
                            value={draft.discountValue}
                            onChange={(e) =>
                              updateBulkDraft(svc, { discountValue: e.target.value })
                            }
                            aria-label={`Discount value for ${svc.name}`}
                            className="w-24 h-9 px-2.5 rounded-lg bg-white border border-[#ACC0ED] font-mono-tabular text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                          />
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          <input
                            type="date"
                            value={draft.offerStartDate}
                            onChange={(e) =>
                              updateBulkDraft(svc, { offerStartDate: e.target.value })
                            }
                            aria-label={`Offer start date for ${svc.name}`}
                            className="h-8 px-2 rounded-lg bg-white border border-[#ACC0ED] text-[11px] text-[#000000] focus:outline-none focus:border-[#4975B9]"
                          />
                          <input
                            type="date"
                            value={draft.offerEndDate}
                            onChange={(e) =>
                              updateBulkDraft(svc, { offerEndDate: e.target.value })
                            }
                            aria-label={`Offer end date for ${svc.name}`}
                            className="h-8 px-2 rounded-lg bg-white border border-[#ACC0ED] text-[11px] text-[#000000] focus:outline-none focus:border-[#4975B9]"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3 min-w-[145px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {preview.discountAmount > 0 && preview.discountPercentage > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#E03131] text-[10px] font-extrabold text-white whitespace-nowrap">
                              -{preview.discountPercentage}%
                            </span>
                          )}
                          <p className="font-mono-tabular font-extrabold text-sm text-[#5B4CE6]">
                            {formatPriceINR(preview.finalOfferPrice)}
                          </p>
                          {preview.discountAmount > 0 && (
                            <span className="font-mono-tabular text-[11px] text-[#64748B] line-through">
                              {formatPriceINR(preview.originalPrice)}
                            </span>
                          )}
                        </div>
                        {preview.discountAmount > 0 && (
                          <p className="text-[11px] text-[#E03131] font-semibold mt-0.5">
                            Save {formatPriceINR(preview.discountAmount)}
                          </p>
                        )}
                        <span
                          className={`mt-1 inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${getOfferStatusBadgeClass(
                            preview.offerStatus
                          )}`}
                        >
                          {preview.offerStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================
  // MODE: PRODUCTS / SERVICES CATALOG
  // ==========================================================
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display font-bold text-xl text-[#000000]">
              Products &amp; Services Catalog ({sortedServices.length})
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-mono-tabular font-bold border ${
                isAtCustomServiceLimit
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-[#ACC0ED]/35 border-[#4975B9]/40 text-[#000000]'
              }`}
            >
              Custom Added: {customAddedCount} / {MAX_CUSTOM_SERVICES}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#000000]/75 mt-0.5">
            Add up to {MAX_CUSTOM_SERVICES} custom products/services alongside catalog items, edit details &amp; pricing, or enable/disable live.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewService}
          className={`gd-glow-btn-royal px-5 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer shrink-0 ${
            isAtCustomServiceLimit ? 'opacity-70' : ''
          }`}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {isAtCustomServiceLimit
            ? `Custom Limit (${MAX_CUSTOM_SERVICES}) Reached`
            : 'Add New Product / Service'}
        </button>
      </div>

      {/* Category & Search Filter */}
      <div className="gd-card rounded-2xl p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="relative min-w-0">
            <Search className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              placeholder="Search products or services..."
              className="w-full min-w-0 h-10 pl-10 pr-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter products by category"
            className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] font-medium focus:outline-none focus:border-[#4975B9] focus:bg-white"
          >
            <option value="ALL" className="bg-white text-[#000000]">
              All Categories ({services.length})
            </option>
            {liveCategories.map((c) => (
              <option key={c.id} value={c.id} className="bg-white text-[#000000]">
                {c.name} ({serviceCountsByCategory[c.id]?.total ?? 0})
              </option>
            ))}
          </select>
        </div>

        {/* Separate Quick Tabs per Main Category */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Main Category Service Lists">
          <button
            type="button"
            role="tab"
            aria-selected={categoryFilter === 'ALL'}
            onClick={() => setCategoryFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              categoryFilter === 'ALL'
                ? 'bg-[#121B30] text-white border-[#121B30]'
                : 'bg-[#EFF6FF] text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9]'
            }`}
          >
            All ({services.length})
          </button>
          {liveCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={categoryFilter === c.id}
              data-testid={`admin-svc-cat-tab-${c.id}`}
              onClick={() => setCategoryFilter(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                categoryFilter === c.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9]'
              }`}
            >
              <span>{c.name}</span>
              <span className="font-mono-tabular opacity-85">
                ({serviceCountsByCategory[c.id]?.total ?? 0})
              </span>
            </button>
          ))}
        </div>
      </div>

      {isVideoEditingSelected && settings && (
        <div className="gd-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#4975B9]/40">
          <div className="flex items-center gap-3 min-w-0">
            {videoEditingCategory && <CategoryLogo category={videoEditingCategory} size="md" />}
            <div className="min-w-0">
              <p className="font-display font-bold text-sm sm:text-base text-[#000000]">
                Home Screen Visibility
              </p>
              <p className="text-xs text-[#000000]/70">
                {videoEditingCategory?.enabled !== false
                  ? 'Video Editing Services card is currently visible on the Home Screen.'
                  : 'Video Editing Services card is currently hidden from the Home Screen.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleToggleVideoEditingVisibility}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors ${
              videoEditingCategory?.enabled !== false
                ? 'bg-[#41D181] border-[#2EBB6C] text-[#000000] hover:bg-[#34C273]'
                : 'bg-[#ACC0ED]/25 border-[#ACC0ED] text-[#000000]/75 hover:bg-[#ACC0ED]/40'
            }`}
          >
            {videoEditingCategory?.enabled !== false ? (
              <>
                <Eye className="w-4 h-4 text-[#000000]" aria-hidden="true" />
                <span>Visible on Home Screen</span>
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4" aria-hidden="true" />
                <span>Hidden on Home Screen</span>
              </>
            )}
          </button>
        </div>
      )}

      {feedback && (
        <p
          role={feedback.type === 'error' ? 'alert' : undefined}
          className={`text-xs font-semibold px-3 py-2 rounded-xl border ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-700'
              : 'bg-[#41D181]/20 border-[#41D181] text-[#000000]'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sortedServices.map((svc, idx) => {
          const svcPricing = calculateServicePricing(svc, settings);
          const hasPrice = svcPricing.originalPrice > 0 || svcPricing.finalOfferPrice > 0;
          const resolvedCatId = resolveServiceCategoryId(svc, liveCategories);
          const catObj = liveCategories.find((c) => c.id === resolvedCatId);
          return (
            <div key={svc.id} className="gd-card rounded-2xl p-4 flex gap-3.5 justify-between items-start">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono-tabular text-[#000000]/55">#{svc.displayOrder}</span>
                  {catObj && <CategoryLogo category={catObj} size="xs" />}
                  <span className="text-[#4975B9] font-semibold truncate">
                    {catObj?.name || svc.category}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 min-w-0">
                  <ServiceIcon service={svc} size="sm" />
                  <h4 className="font-bold text-[#000000] truncate">{svc.name}</h4>
                </div>
                <p className="text-xs text-[#000000]/70 line-clamp-2">{svc.description}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-xs pt-0.5">
                  {hasPrice ? (
                    <>
                      <span className="font-mono-tabular text-sm font-bold text-[#000000]">
                        {formatPriceINR(svcPricing.finalOfferPrice)}
                      </span>
                      {svcPricing.discountAmount > 0 && (
                        <>
                          <span className="font-mono-tabular text-[#000000]/45 line-through">
                            {formatPriceINR(svcPricing.originalPrice)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#41D181] border border-[#2EBB6C] text-[#000000] font-bold text-[10px]">
                            {svcPricing.discountPercentage}% OFF
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-[#4975B9]">
                      No Price Yet (Quote on Request)
                    </span>
                  )}
                  <span className="text-[#000000]/30">·</span>
                  <span className={svc.enabled ? 'px-2 py-0.5 rounded bg-[#41D181]/25 border border-[#41D181] text-[#000000] font-bold text-[11px]' : 'text-rose-600 font-semibold'}>
                    {svc.enabled ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0 || reordering}
                    onClick={() => handleMoveService(idx, -1)}
                    aria-label={`Move ${svc.name} up`}
                    title="Move Up"
                    className="flex-1 h-7 px-2 rounded-lg bg-[#ACC0ED]/25 border border-[#ACC0ED] text-[#4975B9] hover:text-[#121B30] hover:border-[#4975B9] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sortedServices.length - 1 || reordering}
                    onClick={() => handleMoveService(idx, 1)}
                    aria-label={`Move ${svc.name} down`}
                    title="Move Down"
                    className="flex-1 h-7 px-2 rounded-lg bg-[#ACC0ED]/25 border border-[#ACC0ED] text-[#4975B9] hover:text-[#121B30] hover:border-[#4975B9] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => openEditService(svc)}
                  className="gd-glow-btn-blue px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleEnabled(svc)}
                  className="px-3 py-1.5 rounded-lg bg-[#ACC0ED]/25 border border-[#ACC0ED] text-xs font-semibold text-[#000000] hover:bg-[#ACC0ED]/45 cursor-pointer"
                >
                  {svc.enabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteService(svc)}
                  aria-label={`Delete ${svc.name}`}
                  className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add/Edit Service + Offer Discount Control Modal */}
      {editingService && (
        <div
          className="fixed inset-0 z-50 bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-service-title"
        >
          <form
            onSubmit={handleSaveService}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 relative shadow-2xl border border-[#ACC0ED] text-[#000000]"
          >
            <button
              type="button"
              onClick={() => setEditingService(null)}
              aria-label="Close service editor"
              className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-[#ACC0ED]/30 border border-[#ACC0ED] text-[#121B30] hover:bg-[#121B30] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 id="edit-service-title" className="font-display font-bold text-xl text-[#000000] pr-10">
              {isNew ? 'Add New Product / Service' : `Edit ${editingService.name}`}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1 min-w-0">
                <label htmlFor="edit-service-category" className="text-xs font-semibold text-[#000000]">
                  Select Category
                </label>
                <select
                  id="edit-service-category"
                  value={
                    editingService.categoryId ||
                    resolveServiceCategoryId(editingService, liveCategories)
                  }
                  onChange={(e) => {
                    const nextCatId = e.target.value;
                    const matched = liveCategories.find((c) => c.id === nextCatId);
                    setEditingService({
                      ...editingService,
                      categoryId: nextCatId,
                      category: matched?.name || editingService.category,
                    });
                  }}
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                >
                  {liveCategories.map((c) => (
                    <option key={c.id} value={c.id} className="bg-white text-[#000000]">
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="edit-service-name" className="text-xs font-semibold text-[#000000]">
                  Service Name
                </label>
                <input
                  id="edit-service-name"
                  type="text"
                  required
                  value={editingService.name}
                  onChange={(e) =>
                    setEditingService({ ...editingService, name: e.target.value })
                  }
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="edit-service-original-price" className="text-xs font-semibold text-[#000000]">
                  Original Price (₹)
                </label>
                <input
                  id="edit-service-original-price"
                  type="number"
                  min={0}
                  required
                  value={modalPriceInput}
                  onChange={(e) => setModalPriceInput(e.target.value)}
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] font-mono-tabular focus:outline-none focus:border-[#4975B9] focus:bg-white"
                />
                <p className="text-[10.5px] font-medium text-[#121B30]/60">
                  Leave 0 to show &quot;Price on Request&quot; (no demo price).
                </p>
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="edit-service-order" className="text-xs font-semibold text-[#000000]">
                  Display Order
                </label>
                <input
                  id="edit-service-order"
                  type="number"
                  min={1}
                  required
                  value={editingService.displayOrder}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      displayOrder: Number(e.target.value) || 1,
                    })
                  }
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] font-mono-tabular focus:outline-none focus:border-[#4975B9] focus:bg-white"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label htmlFor="edit-service-icon" className="text-xs font-semibold text-[#000000]">
                  Service Fallback Icon
                </label>
                <div className="flex items-center gap-3 min-w-0">
                  <ServiceIcon
                    iconKey={editingService.iconKey || inferServiceIconKey(editingService)}
                    size="sm"
                  />
                  <select
                    id="edit-service-icon"
                    value={editingService.iconKey || inferServiceIconKey(editingService)}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        iconKey: e.target.value as ServiceIconKey,
                      })
                    }
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                  >
                    {SERVICE_ICON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-white text-[#000000]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-end pb-1 min-w-0">
                <label
                  htmlFor="edit-service-active"
                  className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/25 border border-[#ACC0ED] flex items-center justify-between gap-2 cursor-pointer select-none"
                >
                  <span className="text-xs font-semibold text-[#000000]">
                    Service Status: {editingService.enabled ? 'Active' : 'Inactive'}
                  </span>
                  <input
                    id="edit-service-active"
                    type="checkbox"
                    checked={Boolean(editingService.enabled)}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      setEditingService({
                        ...editingService,
                        enabled: nextEnabled,
                        isActive: nextEnabled,
                        status: nextEnabled ? 'active' : 'inactive',
                      });
                    }}
                    className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                  />
                </label>
              </div>

            </div>

            {/* ADMIN DISCOUNT CONTROL PANEL */}
            <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ACC0ED]/70 pb-2.5">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                  <h4 className="font-display font-bold text-sm text-[#000000]">
                    Service Offer &amp; Discount Control
                  </h4>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    id="edit-service-offer-enabled"
                    type="checkbox"
                    checked={Boolean(editingService.offerEnabled)}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setEditingService({
                        ...editingService,
                        offerEnabled: enabled,
                        discountType:
                          enabled && (!editingService.discountType || editingService.discountType === 'none')
                            ? 'fixed'
                            : editingService.discountType,
                      });
                    }}
                    className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                  />
                  <span className="text-xs font-bold text-[#000000]">
                    {editingService.offerEnabled ? 'Offer Enabled' : 'Offer Disabled'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="edit-service-discount-type" className="text-xs font-semibold text-[#000000]">
                    Discount Type
                  </label>
                  <select
                    id="edit-service-discount-type"
                    value={editingService.discountType || 'none'}
                    onChange={(e) => {
                      const nextType = e.target.value as ServiceDiscountType;
                      setEditingService({
                        ...editingService,
                        discountType: nextType,
                        offerEnabled: nextType !== 'none' ? true : Boolean(editingService.offerEnabled),
                      });
                    }}
                    className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  >
                    <option value="none" className="bg-white text-[#000000]">No Service Discount</option>
                    <option value="fixed" className="bg-white text-[#000000]">Fixed Amount Discount (₹)</option>
                    <option value="percentage" className="bg-white text-[#000000]">Percentage Discount (%)</option>
                    <option value="custom_price" className="bg-white text-[#000000]">Custom Offer Price (₹)</option>
                  </select>
                </div>

                {editingService.discountType === 'custom_price' ? (
                  <div className="space-y-1 min-w-0">
                    <label htmlFor="edit-service-custom-offer" className="text-xs font-semibold text-[#000000]">
                      Custom Offer Price (₹)
                    </label>
                    <input
                      id="edit-service-custom-offer"
                      type="number"
                      min={0}
                      value={modalCustomOfferInput}
                      onChange={(e) => setModalCustomOfferInput(e.target.value)}
                      placeholder="e.g. 120"
                      className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#4975B9] text-sm text-[#4975B9] font-mono-tabular font-bold focus:outline-none focus:border-[#121B30]"
                    />
                  </div>
                ) : (
                  <div className="space-y-1 min-w-0">
                    <label htmlFor="edit-service-discount-value" className="text-xs font-semibold text-[#000000]">
                      {editingService.discountType === 'percentage'
                        ? 'Percentage Discount (%)'
                        : 'Fixed Amount Discount (₹)'}
                    </label>
                    <input
                      id="edit-service-discount-value"
                      type="number"
                      min={0}
                      max={editingService.discountType === 'percentage' ? 100 : undefined}
                      disabled={!editingService.discountType || editingService.discountType === 'none'}
                      value={modalDiscountInput}
                      onChange={(e) => setModalDiscountInput(e.target.value)}
                      className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] font-mono-tabular disabled:opacity-50 focus:outline-none focus:border-[#4975B9]"
                    />
                  </div>
                )}

                <div className="space-y-1 min-w-0">
                  <label htmlFor="edit-service-start-date" className="text-xs font-semibold text-[#000000]">
                    Offer Start Date (Optional)
                  </label>
                  <input
                    id="edit-service-start-date"
                    type="date"
                    value={editingService.offerStartDate || ''}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        offerStartDate: e.target.value,
                      })
                    }
                    className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="edit-service-end-date" className="text-xs font-semibold text-[#000000]">
                    Offer End Date (Optional)
                  </label>
                  <input
                    id="edit-service-end-date"
                    type="date"
                    value={editingService.offerEndDate || ''}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        offerEndDate: e.target.value,
                      })
                    }
                    className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="edit-service-special-badge" className="text-xs font-semibold text-[#000000]">
                    Special Offer Badge (Optional)
                  </label>
                  <input
                    id="edit-service-special-badge"
                    type="text"
                    maxLength={60}
                    placeholder="e.g. Festival Special, Best Seller"
                    value={editingService.specialOfferBadge || ''}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        specialOfferBadge: e.target.value,
                      })
                    }
                    className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/40 focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="edit-service-order-status" className="text-xs font-semibold text-[#000000]">
                    Order Button Status
                  </label>
                  <button
                    id="edit-service-order-status"
                    type="button"
                    data-testid="edit-service-order-enabled-toggle"
                    onClick={() =>
                      setEditingService({
                        ...editingService,
                        orderEnabled: editingService.orderEnabled === false,
                      })
                    }
                    className={`w-full h-10 px-3 rounded-xl text-xs sm:text-sm font-extrabold border transition-colors cursor-pointer ${
                      editingService.orderEnabled !== false
                        ? 'bg-[#41D181] border-[#2EBB6C] text-[#000000]'
                        : 'bg-rose-100 border-rose-300 text-rose-800'
                    }`}
                  >
                    {editingService.orderEnabled !== false
                      ? 'Order Button: Enabled'
                      : 'Order Button: Paused'}
                  </button>
                </div>
              </div>

              {modalPricingPreview && (
                <div className="rounded-xl bg-white border border-[#ACC0ED] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="text-[#000000]/70">
                      Original:{' '}
                      <strong className="text-[#000000] font-mono-tabular">
                        {formatPriceINR(modalPricingPreview.originalPrice)}
                      </strong>
                      {' · '}
                      Discount:{' '}
                      <strong className="text-[#4975B9] font-mono-tabular">
                        -{formatPriceINR(modalPricingPreview.discountAmount)} ({modalPricingPreview.discountPercentage}% OFF)
                      </strong>
                    </p>
                    <p className="text-[#000000]/65">
                      Status:{' '}
                      <span className="uppercase font-bold text-[#000000]">
                        {modalPricingPreview.offerStatus}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[#4975B9] font-semibold">Live Final Offer Price</p>
                    <p className="font-mono-tabular text-lg font-extrabold text-[#000000]">
                      {formatPriceINR(modalPricingPreview.finalOfferPrice)}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#000000]">Service Description</label>
              <textarea
                rows={3}
                required
                value={editingService.description}
                onChange={(e) =>
                  setEditingService({ ...editingService, description: e.target.value })
                }
                className="w-full min-w-0 p-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>

            {/* Service Gallery Photos Manager */}
            <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                  <h4 className="font-display font-bold text-sm text-[#000000]">
                    Service Gallery Photos (Multiple Photos)
                  </h4>
                </div>
                <span className="text-xs font-mono-tabular font-bold text-[#4975B9]">
                  {Array.isArray(editingService.photos) ? editingService.photos.length : 0} / 10 Photos
                </span>
              </div>
              <p className="text-xs text-[#000000]/75">
                Upload multiple sample design or video preview photos to display in the customer View Details gallery.
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                {(editingService.photos || []).map((photoUrl, pIdx) => {
                  const cleanGalleryUrl = resolveAssetUrl(photoUrl);
                  return (
                    <div key={`${photoUrl}-${pIdx}`} className="relative w-20 h-20 rounded-xl overflow-hidden border border-[#4975B9]/40 bg-white shadow-xs group">
                      {cleanGalleryUrl ? (
                        <img src={cleanGalleryUrl} alt={`Gallery ${pIdx + 1}`} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#ACC0ED]/25 text-[10px] font-bold text-[#4975B9] text-center p-1">
                          Invalid photo
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'gallery-photo',
                            index: pIdx,
                            photoUrl,
                          })
                        }
                        aria-label={`Remove photo ${pIdx + 1}`}
                        className="absolute top-1 right-1 w-6 h-6 rounded-md bg-rose-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer shadow-sm"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}

                <label className="w-20 h-20 rounded-xl border-2 border-dashed border-[#4975B9]/50 hover:border-[#4975B9] bg-white hover:bg-[#ACC0ED]/20 flex flex-col items-center justify-center gap-1 text-[#4975B9] cursor-pointer transition-all">
                  <Plus className="w-5 h-5" />
                  <span className="text-[10px] font-bold">Add Photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    multiple
                    onChange={async (e) => {
                      const fileList = e.target.files;
                      if (!fileList || fileList.length === 0) return;
                      const filesArray = Array.from(fileList);
                      e.target.value = '';

                      if ((editingService.photos || []).length >= 10) {
                        setImageUploadError('Maximum 10 photos allowed per service.');
                        return;
                      }

                      if (filesArray.length === 1) {
                        const file = filesArray[0];
                        const validationErr = validateImageFileForUpload(file);
                        if (validationErr) {
                          setImageUploadError(validationErr);
                          return;
                        }
                        let previewUrl = '';
                        try {
                          previewUrl = URL.createObjectURL(file);
                        } catch {
                          // Ignore preview failure
                        }
                        setImageUploadError(null);
                        setSinglePhotoPreview({
                          file,
                          previewUrl,
                          uploading: false,
                          percent: 0,
                          error: null,
                        });
                        return;
                      }

                      const newUrls: string[] = [...(editingService.photos || [])];
                      let uploadErrMsg: string | null = null;
                      let uploadedNowCount = 0;
                      const unuploaded: File[] = [];
                      setIsUploadingImage(true);
                      setImageUploadError(null);
                      setFailedServicePhotos(null);

                      for (let i = 0; i < filesArray.length; i++) {
                        if (newUrls.length >= 10) break;
                        const file = filesArray[i];
                        try {
                          const res = await uploadAdminWebsitePhoto({
                            file,
                            folder: 'services',
                            maxWidth: 900,
                            onProgress: (pct) => setServiceImageUploadPct(pct),
                          });
                          if (res.url) {
                            newUrls.push(res.url);
                            uploadedNowCount += 1;
                          }
                        } catch (err) {
                          unuploaded.push(file);
                          uploadErrMsg =
                            err instanceof Error
                              ? err.message
                              : 'Failed to upload gallery photo.';
                        }
                      }

                      const synced = syncServicePhotosAndCover(newUrls);
                      setEditingService({
                        ...editingService,
                        photos: synced.photos,
                        imageUrl: synced.imageUrl,
                      });

                      if (uploadedNowCount > 0 && !isNew) {
                        const baseSvc = services.find((s) => s.id === editingService.id);
                        if (baseSvc) {
                          try {
                            await upsertService(
                              {
                                ...baseSvc,
                                photos: synced.photos,
                                imageUrl: synced.imageUrl,
                              },
                              liveCategories
                            );
                          } catch (saveErr) {
                            uploadErrMsg =
                              uploadErrMsg ||
                              (saveErr instanceof Error
                                ? saveErr.message
                                : 'Uploaded photo, but failed to sync to Firebase.');
                          }
                        }
                      }

                      setIsUploadingImage(false);
                      if (uploadErrMsg) {
                        setImageUploadError(uploadErrMsg);
                        setFailedServicePhotos(unuploaded.length > 0 ? unuploaded : filesArray);
                      }
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              {isUploadingImage && (
                <div className="space-y-1 pt-1">
                  <div className="w-full bg-white rounded-full h-2 overflow-hidden border border-[#ACC0ED]">
                    <div
                      className="bg-gradient-to-r from-[#121B30] to-[#4975B9] h-full transition-all duration-150"
                      style={{ width: `${Math.max(5, serviceImageUploadPct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between items-center text-[10px] text-[#000000]/70">
                    <span>Uploading View Details photo...</span>
                    <span className="font-mono-tabular font-bold text-[#4975B9]">{serviceImageUploadPct}%</span>
                  </div>
                </div>
              )}

              {imageUploadError && !isUploadingImage && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  <span role="alert" className="flex-1">{imageUploadError}</span>
                  {failedServicePhotos && failedServicePhotos.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const retryFiles = [...failedServicePhotos];
                        const newUrls: string[] = [...(editingService.photos || [])];
                        let uploadErrMsg: string | null = null;
                        let uploadedNowCount = 0;
                        const unuploaded: File[] = [];
                        setIsUploadingImage(true);
                        setImageUploadError(null);
                        setFailedServicePhotos(null);

                        for (let i = 0; i < retryFiles.length; i++) {
                          if (newUrls.length >= 10) break;
                          const file = retryFiles[i];
                          try {
                            const res = await uploadAdminWebsitePhoto({
                              file,
                              folder: 'services',
                              maxWidth: 900,
                              onProgress: (pct) => setServiceImageUploadPct(pct),
                            });
                            if (res.url) {
                              newUrls.push(res.url);
                              uploadedNowCount += 1;
                            }
                          } catch (err) {
                            unuploaded.push(file);
                            uploadErrMsg =
                              err instanceof Error
                                ? err.message
                                : 'Failed to upload gallery photo.';
                          }
                        }

                        const synced = syncServicePhotosAndCover(newUrls);
                        setEditingService({
                          ...editingService,
                          photos: synced.photos,
                          imageUrl: synced.imageUrl,
                        });

                        if (uploadedNowCount > 0 && !isNew) {
                          const baseSvc = services.find((s) => s.id === editingService.id);
                          if (baseSvc) {
                            try {
                              await upsertService(
                                {
                                  ...baseSvc,
                                  photos: synced.photos,
                                  imageUrl: synced.imageUrl,
                                },
                                liveCategories
                              );
                            } catch (saveErr) {
                              uploadErrMsg =
                                uploadErrMsg ||
                                (saveErr instanceof Error
                                  ? saveErr.message
                                  : 'Uploaded photo, but failed to sync to Firebase.');
                            }
                          }
                        }

                        setIsUploadingImage(false);
                        if (uploadErrMsg) {
                          setImageUploadError(uploadErrMsg);
                          setFailedServicePhotos(unuploaded.length > 0 ? unuploaded : retryFiles);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-xs font-bold cursor-pointer shrink-0 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry Upload</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]">Delivery Time (Turnaround)</label>
                <input
                  type="text"
                  required
                  value={editingService.turnaround}
                  onChange={(e) =>
                    setEditingService({ ...editingService, turnaround: e.target.value })
                  }
                  placeholder="e.g. 12–24 hrs"
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]">Deliverables (comma-separated)</label>
                <input
                  type="text"
                  value={(editingService.deliverables || []).join(', ')}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      deliverables: e.target.value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean)
                        .slice(0, 8),
                    })
                  }
                  placeholder="e.g. HD PNG/JPG, 2 Free Revisions"
                  className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#000000]">Features &amp; Benefits (comma-separated)</label>
              <input
                type="text"
                value={(editingService.features || editingService.deliverables || []).join(', ')}
                onChange={(e) => {
                  const list = e.target.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 15);
                  setEditingService({
                    ...editingService,
                    features: list,
                    deliverables: list.slice(0, 8),
                  });
                }}
                placeholder="e.g. High-Resolution Output, 2 Free Revisions, Source File Included"
                className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>

            {feedback && feedback.type === 'error' && (
              <p
                role="alert"
                className="text-xs font-semibold px-3 py-2 rounded-xl border bg-rose-50 border-rose-300 text-rose-700"
              >
                {feedback.text}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="gd-glow-btn-blue px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || isUploadingImage}
                onClick={handleOpenServiceSavePreview}
                data-testid="service-save-preview-btn"
                className="gd-glow-btn-blue px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>Preview Before Saving</span>
              </button>
              <button
                type="submit"
                disabled={saving || isUploadingImage}
                className={`gd-glow-btn-royal px-5 py-2 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                  saving || isUploadingImage ? 'opacity-70 cursor-not-allowed' : ''
                }`}
              >
                {saving ? (
                  <BouncingDots size="xs" variant="white" label="Saving..." />
                ) : isUploadingImage ? (
                  <BouncingDots size="xs" variant="white" label="Uploading photo..." />
                ) : (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Save Service</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      <AdminSavePreviewModal
        open={Boolean(singlePhotoPreview)}
        title="Service Photo Preview"
        subtitle={
          editingService?.name
            ? `Review photo before uploading to "${editingService.name}".`
            : 'Review photo before uploading to studio storage.'
        }
        file={singlePhotoPreview?.file || null}
        previewUrl={singlePhotoPreview?.previewUrl}
        isContain={false}
        uploading={Boolean(singlePhotoPreview?.uploading)}
        progressPercent={singlePhotoPreview?.percent || 0}
        error={singlePhotoPreview?.error || null}
        confirmLabel="Confirm & Upload Photo"
        onCancel={closeSinglePhotoPreview}
        onConfirm={handleConfirmSinglePhotoUpload}
      />

      <AdminSavePreviewModal
        open={Boolean(servicePreviewOpen && editingService)}
        title={
          editingService
            ? `${isNew ? 'New Service' : 'Updated Service'}: ${editingService.name}`
            : 'Preview Service'
        }
        subtitle="Customer card & View Details preview before publishing live."
        previewUrl={resolveAssetUrl(editingService?.imageUrl || editingService?.photos?.[0])}
        isContain={false}
        uploading={saving}
        confirmLabel="Confirm & Save Service Live"
        onCancel={() => {
          if (!saving) setServicePreviewOpen(false);
        }}
        onConfirm={commitSaveService}
      >
        {editingService && modalPricingPreview && (
          <div className="rounded-2xl bg-[#EEF3FC] border border-[#ACC0ED] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#4975B9]">
                  {liveCategories.find((c) => c.id === editingService.categoryId)?.name ||
                    editingService.category}
                  {' · '}
                  {editingService.turnaround}
                </p>
                <h4 className="font-display font-bold text-base text-[#000000]">
                  {editingService.name}
                </h4>
              </div>
              <div className="text-right shrink-0">
                <span className="font-mono-tabular font-extrabold text-base text-[#000000]">
                  {formatPriceINR(modalPricingPreview.finalOfferPrice)}
                </span>
                {modalPricingPreview.discountAmount > 0 && (
                  <p className="text-[10px] font-bold text-[#2EBB6C]">
                    {modalPricingPreview.discountPercentage}% OFF
                  </p>
                )}
              </div>
            </div>
            <p className="text-xs text-[#000000]/80 leading-relaxed">
              {editingService.description}
            </p>
            {(editingService.features || editingService.deliverables || []).length > 0 && (
              <p className="text-[11px] text-[#121B30]/75 font-semibold">
                Includes: {(editingService.features || editingService.deliverables || []).slice(0, 5).join(' · ')}
              </p>
            )}
          </div>
        )}
      </AdminSavePreviewModal>

      <AdminDeleteConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'service'
            ? 'શું તમે ખરેખર આ સર્વિસ ડિલીટ કરવા માંગો છો?'
            : 'Delete Service Photo?'
        }
        itemName={
          deleteTarget?.kind === 'service'
            ? deleteTarget.svc.name
            : deleteTarget?.kind === 'gallery-photo'
              ? `Photo #${deleteTarget.index + 1}`
              : ''
        }
        itemTypeLabel={deleteTarget?.kind === 'service' ? 'Service' : 'Service Photo'}
        description={
          deleteTarget?.kind === 'service'
            ? 'આ સર્વિસ કસ્ટમર Home અને Sub-Services પેજ પરથી તરત જ હટી જશે. જૂના ઓર્ડર્સ અને Order History 100% સુરક્ષિત રહેશે.'
            : 'This will remove the photo from this service and permanently delete unused Storage files.'
        }
        confirmLabel={deleteTarget?.kind === 'service' ? 'Yes, Delete' : 'Yes, Delete Permanently'}
        imageUrl={
          deleteTarget?.kind === 'service'
            ? getServiceGalleryPhotos(deleteTarget.svc)[0]
            : deleteTarget?.photoUrl
        }
        deleting={deletingTarget}
        onCancel={() => {
          if (!deletingTarget) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDeleteTarget}
      />
    </div>
  );
};
