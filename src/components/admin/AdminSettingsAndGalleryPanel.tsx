import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  Bell,
  Camera,
  CreditCard,
  Eye,
  Globe,
  ImagePlus,
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { DEFAULT_MENU_VISIBILITY } from '../../data/seedCatalog';
import { buildNonDestructiveCatalogSync } from '../../data/fiveMainCatalog';
import {
  batchUpdateCategoryAndServices,
  batchUpdateServiceOffers,
  deleteCategoryAndOptionalServices,
  seedDefaultsIfNeeded,
  syncFiveMainCatalogNonDestructive,
  updateSiteSettings,
} from '../../services/firebaseService';
import {
  type CategoryIconKey,
  type MenuItemKey,
  type OrderRecord,
  type PhotoLockMap,
  type ServiceCategoryConfig,
  type ServiceItem,
  type SiteSettings,
} from '../../types/design';
import { resolveAssetUrl } from '../../utils/assetUrl';
import {
  MAX_CATEGORIES,
  countServicesByCategory,
  normalizeCategoryConfigList,
  resolveServiceCategoryId,
} from '../../utils/categoryUtils';
import {
  clearDeletedUrlFromBackups,
  shouldDeleteStorageMediaUrl,
} from '../../utils/adminMediaCleanup';
import {
  deleteAdminWebsitePhoto,
  uploadAdminWebsitePhoto,
  validateCategoryLogoFile,
  validateImageFileForUpload,
} from '../../utils/mediaUpload';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import { MENU_ITEMS, normalizeMenuVisibility } from '../../utils/menuConfig';
import { buildWhatsAppUrl, formatPriceINR, formatWhatsAppMessage } from '../../utils/orderUtils';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  normalizeLockedPhotosMap,
  slotLockKey,
} from '../../utils/photoLockUtils';
import {
  DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT,
  WHATSAPP_COMMUNITY_URL,
} from '../../utils/whatsappConfig';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { WhatsAppCommunitySection } from '../WhatsAppCommunitySection';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import { AdminLogoCropModal } from './AdminLogoCropModal';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { AdminSavePreviewModal } from './AdminSavePreviewModal';
import { SplashLogoManagerCard } from './SplashLogoManagerCard';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
} from './PhotoLockControls';

interface CategoryLogoUploadState {
  uploading: boolean;
  percent: number;
  previewUrl?: string;
  error?: string;
  failedFile?: File;
}

interface AdminSettingsAndGalleryPanelProps {
  section: 'categories' | 'customers' | 'website';
  orders: OrderRecord[];
  settings: SiteSettings;
  services?: ServiceItem[];
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

type WebsiteSubTab = 'brand' | 'payments-whatsapp' | 'announcements';

type PendingUploadPreview =
  | {
      kind: 'new-cat-logo';
      title: string;
      subtitle: string;
      file: File;
      previewUrl: string;
      uploading: boolean;
      percent: number;
      error?: string | null;
    }
  | {
      kind: 'existing-cat-logo';
      cat: ServiceCategoryConfig;
      title: string;
      subtitle: string;
      file: File;
      previewUrl: string;
      uploading: boolean;
      percent: number;
      error?: string | null;
    }
  | {
      kind: 'asset';
      slot: 'brand' | 'qr';
      title: string;
      subtitle: string;
      file: File;
      previewUrl: string;
      uploading: boolean;
      percent: number;
      error?: string | null;
    }
  | {
      kind: 'new-category-card';
      title: string;
      subtitle: string;
      name: string;
      desc: string;
      logoUrl: string;
      uploading: boolean;
      error?: string | null;
    };

type PendingDeleteAction =
  | {
      kind: 'new-cat-logo';
      itemName: string;
      imageUrl?: string;
    }
  | {
      kind: 'existing-cat-logo';
      cat: ServiceCategoryConfig;
      imageUrl?: string;
    }
  | {
      kind: 'empty-category';
      cat: ServiceCategoryConfig;
      imageUrl?: string;
    }
  | {
      kind: 'brand-logo';
      imageUrl?: string;
    }
  | {
      kind: 'payment-qr';
      imageUrl?: string;
    };

export const AdminSettingsAndGalleryPanel: React.FC<AdminSettingsAndGalleryPanelProps> = ({
  section,
  orders,
  settings,
  services = [],
  onLockedPhotosUpdated,
}) => {
  const { withLoading } = useLoading();
  const normalizeEditableSettings = (raw: SiteSettings): SiteSettings => ({
    ...raw,
    lockedPhotos: normalizeLockedPhotosMap(raw.lockedPhotos),
    codEnabled: raw.codEnabled !== false,
    whatsappCommunityEnabled: raw.whatsappCommunityEnabled !== false,
    whatsappCommunityMarqueeText:
      raw.whatsappCommunityMarqueeText?.trim() || DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT,
    categories: normalizeCategoryConfigList(raw.categories),
    menuVisibility: normalizeMenuVisibility(raw.menuVisibility, DEFAULT_MENU_VISIBILITY),
  });

  const [formSettings, setFormSettings] = useState<SiteSettings>(() =>
    normalizeEditableSettings(settings)
  );
  const [baselineSettings, setBaselineSettings] = useState<SiteSettings>(() =>
    normalizeEditableSettings(settings)
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [customerSearch, setCustomerSearch] = useState('');
  const [websiteSubTab, setWebsiteSubTab] = useState<WebsiteSubTab>('brand');
  const [razorpayServerConfig, setRazorpayServerConfig] = useState<{
    loading: boolean;
    configured: boolean;
    mode: 'live' | 'test' | 'unconfigured';
    maskedKeyId: string | null;
  }>({ loading: false, configured: false, mode: 'unconfigured', maskedKeyId: null });

  // New Category form state
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatIconKey, setNewCatIconKey] = useState<CategoryIconKey>('custom');
  const [newCatLogoUrl, setNewCatLogoUrl] = useState('');
  const [newCatLogoUpload, setNewCatLogoUpload] = useState<CategoryLogoUploadState | null>(null);
  const [categoryLogoUploads, setCategoryLogoUploads] = useState<
    Record<string, CategoryLogoUploadState>
  >({});
  const [pendingDeleteCatId, setPendingDeleteCatId] = useState<string | null>(null);
  const [reassignTargetCatId, setReassignTargetCatId] = useState<string>('');
  const [deleteCatAlsoSubServices, setDeleteCatAlsoSubServices] = useState(false);
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [pendingPreview, setPendingPreview] = useState<PendingUploadPreview | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);
  const [deletingPending, setDeletingPending] = useState(false);

  const isFormDirty = useMemo(() => {
    const serializeEditable = (s: SiteSettings) =>
      JSON.stringify({
        brandName: s.brandName || '',
        instagramUrl: s.instagramUrl || '',
        contactEmail: s.contactEmail || '',
        contactPhone: s.contactPhone || '',
        whatsappNumber: s.whatsappNumber || '',
        whatsappCommunityEnabled: s.whatsappCommunityEnabled !== false,
        whatsappCommunityUrl: s.whatsappCommunityUrl || '',
        whatsappCommunityMarqueeText:
          s.whatsappCommunityMarqueeText?.trim() || DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT,
        contactAddress: s.contactAddress || '',
        websiteDescription: s.websiteDescription || '',
        bannerTitle: s.bannerTitle || '',
        bannerSubtitle: s.bannerSubtitle || '',
        logoUrl: s.logoUrl || '',
        paymentQrUrl: s.paymentQrUrl || '',
        upiId: s.upiId || '',
        razorpayEnabled: s.razorpayEnabled !== false,
        codEnabled: s.codEnabled !== false,
        razorpayMerchantName: s.razorpayMerchantName || '',
        razorpayKeyId: s.razorpayKeyId || '',
        menuVisibility: normalizeMenuVisibility(s.menuVisibility, DEFAULT_MENU_VISIBILITY),
        categories: normalizeCategoryConfigList(s.categories).map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          logoUrl: c.logoUrl || '',
          enabled: c.enabled !== false,
          displayOrder: c.displayOrder,
        })),
      });
    return serializeEditable(formSettings) !== serializeEditable(baselineSettings);
  }, [formSettings, baselineSettings]);

  const isFormDirtyRef = React.useRef(isFormDirty);
  isFormDirtyRef.current = isFormDirty;

  React.useEffect(() => {
    const normalized = normalizeEditableSettings(settings);
    setBaselineSettings(normalized);
    if (!isFormDirtyRef.current) {
      setFormSettings(normalized);
    } else {
      setFormSettings((prev) => ({
        ...prev,
        lockedPhotos: normalized.lockedPhotos,
      }));
    }
  }, [settings]);

  React.useEffect(() => {
    if (section !== 'website' || websiteSubTab !== 'payments-whatsapp') return;
    let active = true;
    setRazorpayServerConfig((prev) => ({ ...prev, loading: true }));
    fetch('/api/payments/razorpay/config')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Config unavailable'))))
      .then((data: { configured?: boolean; mode?: string; maskedKeyId?: string | null }) => {
        if (!active) return;
        const mode =
          data.mode === 'live' || data.mode === 'test' ? data.mode : 'unconfigured';
        setRazorpayServerConfig({
          loading: false,
          configured: Boolean(data.configured),
          mode,
          maskedKeyId: data.maskedKeyId || null,
        });
      })
      .catch(() => {
        if (!active) return;
        setRazorpayServerConfig({
          loading: false,
          configured: false,
          mode: 'unconfigured',
          maskedKeyId: null,
        });
      });
    return () => {
      active = false;
    };
  }, [section, websiteSubTab]);

  const categoriesList: ServiceCategoryConfig[] = useMemo(
    () => normalizeCategoryConfigList(formSettings.categories),
    [formSettings.categories]
  );

  const serviceCountsByCategory = useMemo(
    () => countServicesByCategory(services, categoriesList),
    [services, categoriesList]
  );

  const isAtCategoryLimit = categoriesList.length >= MAX_CATEGORIES;

  const handleToggleMenuVisibility = (key: MenuItemKey) => {
    setFormSettings((prev) => {
      const current = normalizeMenuVisibility(prev.menuVisibility, DEFAULT_MENU_VISIBILITY);
      return {
        ...prev,
        menuVisibility: {
          ...current,
          [key]: !current[key],
        },
      };
    });
  };

  const customers = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        mobile: string;
        count: number;
        totalSpent: number;
        lastOrderId: string;
      }
    >();
    for (const o of orders) {
      const key = o.mobile.replace(/\D/g, '').slice(-10) || o.mobile;
      const amt =
        typeof o.finalAmount === 'number'
          ? o.finalAmount
          : typeof o.servicePrice === 'number'
            ? o.servicePrice
            : 0;
      const isCancelled = (o.status || '').toLowerCase() === 'cancelled';
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          name: o.customerName,
          mobile: o.mobile,
          count: 1,
          totalSpent: isCancelled ? 0 : amt,
          lastOrderId: o.orderId,
        });
      } else {
        existing.count += 1;
        if (!isCancelled) {
          existing.totalSpent += amt;
        }
      }
    }
    const q = customerSearch.trim().toLowerCase();
    const list = Array.from(map.values());
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.lastOrderId.toLowerCase().includes(q)
    );
  }, [orders, customerSearch]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErrorMsg(null);

    if (!formSettings.brandName.trim()) {
      setErrorMsg('Brand Name is required.');
      return;
    }
    if (formSettings.whatsappNumber.trim().length < 8) {
      setErrorMsg('WhatsApp number must be at least 8 digits (including country code).');
      return;
    }
    if (!formSettings.websiteDescription.trim()) {
      setErrorMsg('Website Description is required.');
      return;
    }
    if (!formSettings.bannerTitle.trim() || !formSettings.bannerSubtitle.trim()) {
      setErrorMsg('Homepage Banner Title and Subtitle are required.');
      return;
    }

    setSaving(true);
    try {
      await withLoading(async () => {
        await updateSiteSettings(formSettings);
        const savedSnapshot = normalizeEditableSettings(formSettings);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        setMsg('All Changes Saved Successfully — Website settings synced live.');
      }, 'Saving website settings...');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to update settings.'));
    } finally {
      setSaving(false);
    }
  };

  const persistCategories = async (
    nextCategories: ServiceCategoryConfig[],
    statusText: string,
    extraPatch?: Partial<SiteSettings>
  ): Promise<SiteSettings | null> => {
    const normalized = nextCategories.map((c, idx) => ({
      ...c,
      displayOrder: idx + 1,
    }));
    const updated: SiteSettings = {
      ...formSettings,
      ...(extraPatch || {}),
      categories: normalized,
    };
    setSaving(true);
    setMsg(null);
    setErrorMsg(null);
    try {
      await withLoading(async () => {
        await updateSiteSettings(updated);
        const savedSnapshot = normalizeEditableSettings(updated);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        setMsg(statusText);
      }, 'Saving categories...');
      return updated;
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to save categories to Firestore.'));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const commitNewCategory = async () => {
    if (categoriesList.length >= MAX_CATEGORIES) {
      setErrorMsg(
        `Maximum limit of ${MAX_CATEGORIES} categories reached. Edit or delete an existing category first.`
      );
      return false;
    }
    const cleanName = newCatName.trim();
    if (!cleanName) {
      setErrorMsg('Category name is required.');
      return false;
    }
    if (categoriesList.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      setErrorMsg('A category with this name already exists.');
      return false;
    }
    if (newCatLogoUpload?.uploading) {
      setErrorMsg('Please wait for the category logo upload to finish.');
      return false;
    }
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const nextId = `cat-${slug || Date.now().toString(36)}-${Date.now().toString(36).slice(-4)}`;
    const next: ServiceCategoryConfig = {
      id: nextId,
      name: cleanName,
      description: newCatDesc.trim() || 'Custom design category.',
      imageUrl: '',
      logoUrl: newCatLogoUrl.trim(),
      iconKey: newCatLogoUrl.trim() ? 'custom' : newCatIconKey,
      enabled: true,
      displayOrder: categoriesList.length + 1,
    };
    const saved = await persistCategories(
      [...categoriesList, next],
      `Category "${cleanName}" added live.`
    );
    if (saved) {
      setNewCatName('');
      setNewCatDesc('');
      setNewCatIconKey('custom');
      setNewCatLogoUrl('');
      setNewCatLogoUpload(null);
      return true;
    }
    return false;
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitNewCategory();
  };

  const handlePreviewNewCategory = () => {
    if (categoriesList.length >= MAX_CATEGORIES) {
      setErrorMsg(
        `Maximum limit of ${MAX_CATEGORIES} categories reached. Edit or delete an existing category first.`
      );
      return;
    }
    const cleanName = newCatName.trim();
    if (!cleanName) {
      setErrorMsg('Category name is required before previewing.');
      return;
    }
    if (categoriesList.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      setErrorMsg('A category with this name already exists.');
      return;
    }
    setErrorMsg(null);
    setPendingPreview({
      kind: 'new-category-card',
      title: `Preview "${cleanName}"`,
      subtitle: 'Review how this category card will look on the Home Screen before saving live.',
      name: cleanName,
      desc: newCatDesc.trim() || 'Custom design category.',
      logoUrl: newCatLogoUrl.trim(),
      uploading: false,
      error: null,
    });
  };

  const closePreviewModal = () => {
    if (pendingPreview?.uploading) return;
    if (
      pendingPreview &&
      pendingPreview.kind !== 'new-category-card' &&
      pendingPreview.previewUrl.startsWith('blob:')
    ) {
      try {
        URL.revokeObjectURL(pendingPreview.previewUrl);
      } catch {
        // Ignore cleanup issues
      }
    }
    setPendingPreview(null);
  };

  const handleUploadNewCategoryLogo = (files: FileList | null) => {
    const file = files?.[0];
    if (!file || newCatLogoUpload?.uploading) return;

    const validationError = validateCategoryLogoFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      setNewCatLogoUpload({ uploading: false, percent: 0, error: validationError });
      return;
    }

    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore object URL failures
    }

    setErrorMsg(null);
    setMsg(null);
    setPendingPreview({
      kind: 'new-cat-logo',
      title: 'New Category Logo',
      subtitle: 'Preview this logo before uploading to permanent studio storage.',
      file,
      previewUrl,
      uploading: false,
      percent: 0,
      error: null,
    });
  };

  const handleRemoveNewCategoryLogo = () => {
    const oldUrl = newCatLogoUrl.trim();
    if (!oldUrl) {
      if (newCatLogoUpload?.previewUrl) {
        URL.revokeObjectURL(newCatLogoUpload.previewUrl);
      }
      setNewCatLogoUrl('');
      setNewCatLogoUpload(null);
      return;
    }
    setPendingDelete({
      kind: 'new-cat-logo',
      itemName: newCatName.trim() ? `${newCatName.trim()} Logo` : 'New Category Logo',
      imageUrl: oldUrl,
    });
  };

  const handleUploadExistingCategoryLogo = (
    cat: ServiceCategoryConfig,
    files: FileList | null
  ) => {
    const file = files?.[0];
    if (!file || categoryLogoUploads[cat.id]?.uploading) return;
    if (isPhotoLocked(formSettings.lockedPhotos, slotLockKey(`categoryLogo:${cat.id}`))) {
      setErrorMsg(formatPhotoLockedWarning(`${cat.name} logo`));
      return;
    }

    const validationError = validateCategoryLogoFile(file);
    if (validationError) {
      setErrorMsg(`${cat.name}: ${validationError}`);
      setCategoryLogoUploads((prev) => ({
        ...prev,
        [cat.id]: { uploading: false, percent: 0, error: validationError },
      }));
      return;
    }

    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore object URL fallback
    }

    setErrorMsg(null);
    setMsg(null);
    setPendingPreview({
      kind: 'existing-cat-logo',
      cat,
      title: `${cat.name} Logo`,
      subtitle: 'Preview the replacement category logo before saving live.',
      file,
      previewUrl,
      uploading: false,
      percent: 0,
      error: null,
    });
  };

  const handleDeleteExistingCategoryLogo = (cat: ServiceCategoryConfig) => {
    if (!cat.logoUrl?.trim()) return;
    if (isPhotoLocked(formSettings.lockedPhotos, slotLockKey(`categoryLogo:${cat.id}`))) {
      setErrorMsg(formatPhotoLockedWarning(`${cat.name} logo`));
      return;
    }
    setPendingDelete({
      kind: 'existing-cat-logo',
      cat,
      imageUrl: cat.logoUrl.trim(),
    });
  };

  const handleRequestDeleteCategory = (cat: ServiceCategoryConfig) => {
    if (categoriesList.length <= 1) {
      setErrorMsg('At least one category must remain on the website.');
      return;
    }
    if (
      cat.logoUrl?.trim() &&
      isPhotoLocked(formSettings.lockedPhotos, slotLockKey(`categoryLogo:${cat.id}`))
    ) {
      setErrorMsg(formatPhotoLockedWarning(`${cat.name} logo`));
      return;
    }
    const counts = serviceCountsByCategory[cat.id];
    const hasLinkedServices = (counts?.total || 0) > 0;
    if (!hasLinkedServices) {
      setPendingDeleteCatId(null);
      setPendingDelete({
        kind: 'empty-category',
        cat,
        imageUrl: cat.logoUrl?.trim() || undefined,
      });
      return;
    }
    const fallbackTarget = categoriesList.find((c) => c.id !== cat.id);
    setPendingDeleteCatId(cat.id);
    setReassignTargetCatId(fallbackTarget?.id || '');
    setDeleteCatAlsoSubServices(false);
    setErrorMsg(null);
  };

  const handleConfirmDeleteCategoryWithServices = async (cat: ServiceCategoryConfig) => {
    const remainingCategories = categoriesList
      .filter((c) => c.id !== cat.id)
      .map((c, idx) => ({ ...c, displayOrder: idx + 1 }));
    const affectedIds = services
      .filter((svc) => resolveServiceCategoryId(svc, categoriesList) === cat.id)
      .map((svc) => svc.id);
    const removedLogoUrl = String(cat.logoUrl || '').trim();

    setSaving(true);
    setMsg(null);
    setErrorMsg(null);
    try {
      await withLoading(async () => {
        const updatedSettings: SiteSettings = {
          ...formSettings,
          categories: remainingCategories,
          mediaBackups: clearDeletedUrlFromBackups(formSettings.mediaBackups, removedLogoUrl),
        };
        await deleteCategoryAndOptionalServices(
          updatedSettings,
          deleteCatAlsoSubServices ? affectedIds : []
        );
        const savedSnapshot = normalizeEditableSettings(updatedSettings);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        setPendingDeleteCatId(null);
        setDeleteCatAlsoSubServices(false);
        setMsg(
          deleteCatAlsoSubServices
            ? `Category "${cat.name}" અને તેની ${affectedIds.length} સબ-સર્વિસ ડિલીટ થઈ. જૂના ઓર્ડર્સ 100% સુરક્ષિત છે.`
            : `Category "${cat.name}" ડિલીટ થઈ. જૂના ઓર્ડર્સ અને સર્વિસ 100% સુરક્ષિત છે.`
        );
      }, 'Deleting category safely...');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to delete category.'));
    } finally {
      setSaving(false);
    }
  };

  const catalogSyncPlan = useMemo(
    () => buildNonDestructiveCatalogSync(categoriesList, services),
    [categoriesList, services]
  );

  const handleConfirmSyncFiveMainCatalog = async () => {
    if (syncingCatalog) return;
    setSyncingCatalog(true);
    setMsg(null);
    setErrorMsg(null);
    try {
      await withLoading(async () => {
        await syncFiveMainCatalogNonDestructive(
          formSettings,
          catalogSyncPlan.nextCategories,
          catalogSyncPlan.servicesToAdd
        );
        const savedSnapshot = normalizeEditableSettings({
          ...formSettings,
          categories: catalogSyncPlan.nextCategories,
        });
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        setSyncConfirmOpen(false);
        setMsg(
          `Synced 5 Main Categories & added ${catalogSyncPlan.servicesToAdd.length} missing sub-services (${catalogSyncPlan.preservedServiceCount} existing preserved safely, zero orders touched).`
        );
      }, 'Syncing 5 Main Categories & 77 Sub-Services...');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to sync 5 Main Categories catalog.'));
    } finally {
      setSyncingCatalog(false);
    }
  };

  const handleConfirmReassignAndDeleteCategory = async (cat: ServiceCategoryConfig) => {
    const remainingCategories = categoriesList
      .filter((c) => c.id !== cat.id)
      .map((c, idx) => ({ ...c, displayOrder: idx + 1 }));
    const targetCategory = remainingCategories.find((c) => c.id === reassignTargetCatId);
    if (!targetCategory) {
      setErrorMsg('Please select a destination category before deleting.');
      return;
    }

    const affectedServices = services
      .filter((svc) => resolveServiceCategoryId(svc, categoriesList) === cat.id)
      .map((svc) => ({
        ...svc,
        categoryId: targetCategory.id,
        category: targetCategory.name,
      }));

    const removedLogoUrl = String(cat.logoUrl || '').trim();
    const affectedIds = new Set(affectedServices.map((s) => s.id));
    const updatedServicesList = services.map(
      (svc) => affectedServices.find((u) => u.id === svc.id && affectedIds.has(svc.id)) || svc
    );

    setSaving(true);
    setMsg(null);
    setErrorMsg(null);
    try {
      await withLoading(async () => {
        if (affectedServices.length > 0) {
          await batchUpdateServiceOffers(affectedServices, remainingCategories);
        }
        const updatedSettings: SiteSettings = {
          ...formSettings,
          categories: remainingCategories,
          mediaBackups: clearDeletedUrlFromBackups(formSettings.mediaBackups, removedLogoUrl),
        };
        await updateSiteSettings(updatedSettings);
        const savedSnapshot = normalizeEditableSettings(updatedSettings);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        if (
          removedLogoUrl &&
          shouldDeleteStorageMediaUrl(removedLogoUrl, updatedSettings, updatedServicesList)
        ) {
          void deleteAdminWebsitePhoto(removedLogoUrl);
        }
        setPendingDeleteCatId(null);
        setMsg(
          `Moved ${affectedServices.length} service(s) to "${targetCategory.name}" and removed "${cat.name}".`
        );
      }, 'Reassigning services & deleting category...');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to reassign services and delete category.'));
    } finally {
      setSaving(false);
    }
  };

  const handleMoveCategory = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= categoriesList.length) return;
    const copy = [...categoriesList];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    await persistCategories(copy, `Moved "${item.name}" to #${target + 1}.`);
  };

  const handleUploadAsset = (
    files: FileList | null,
    slot: 'brand' | 'qr'
  ) => {
    if (!files || !files[0] || uploadPct > 0) return;
    const lockKey = slot === 'brand' ? slotLockKey('brandLogo') : slotLockKey('paymentQr');
    if (isPhotoLocked(formSettings.lockedPhotos, lockKey)) {
      setErrorMsg(
        formatPhotoLockedWarning(slot === 'brand' ? 'Brand Logo' : 'Payment QR Code')
      );
      return;
    }
    const file = files[0];
    const validationErr = validateImageFileForUpload(file);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore preview URL creation failure
    }
    setErrorMsg(null);
    setMsg(null);
    setPendingPreview({
      kind: 'asset',
      slot,
      title: slot === 'brand' ? 'Brand Logo' : 'Payment QR Code Image',
      subtitle:
        slot === 'brand'
          ? 'Preview this brand logo before saving to Header, Footer, and Admin Console.'
          : 'Preview this Payment QR image before saving live to checkout.',
      file,
      previewUrl,
      uploading: false,
      percent: 0,
      error: null,
    });
  };

  const handleConfirmPreviewModal = async (croppedOverrideFile?: File) => {
    if (!pendingPreview || pendingPreview.uploading) return;

    if (pendingPreview.kind === 'new-category-card') {
      setPendingPreview((prev) => (prev ? { ...prev, uploading: true, error: null } : null));
      const ok = await commitNewCategory();
      if (ok) {
        setPendingPreview(null);
      } else {
        setPendingPreview((prev) =>
          prev ? { ...prev, uploading: false, error: 'Could not save category.' } : null
        );
      }
      return;
    }

    const preview = pendingPreview;
    const fileToUpload = croppedOverrideFile || preview.file;
    setPendingPreview((prev) => (prev ? { ...prev, uploading: true, percent: 6, error: null } : null));

    try {
      if (preview.kind === 'new-cat-logo') {
        const previousUploadedUrl = newCatLogoUrl.trim();
        const res = await uploadAdminWebsitePhoto({
          file: fileToUpload,
          folder: 'categories',
          onProgress: (pct) => {
            setPendingPreview((prev) => (prev ? { ...prev, percent: pct } : null));
          },
        });
        setNewCatLogoUrl(res.url);
        setNewCatLogoUpload(null);
        setMsg('New category logo cropped, uploaded & ready. Tap "Add Category" to save.');
        if (
          previousUploadedUrl &&
          previousUploadedUrl !== res.url &&
          shouldDeleteStorageMediaUrl(previousUploadedUrl, formSettings, services)
        ) {
          void deleteAdminWebsitePhoto(previousUploadedUrl);
        }
      } else if (preview.kind === 'existing-cat-logo') {
        const previousLogoUrl = String(preview.cat.logoUrl || '').trim();
        const res = await uploadAdminWebsitePhoto({
          file: fileToUpload,
          folder: 'categories',
          onProgress: (pct) => {
            setPendingPreview((prev) => (prev ? { ...prev, percent: pct } : null));
          },
        });
        const updatedCategories = categoriesList.map((c) =>
          c.id === preview.cat.id ? { ...c, logoUrl: res.url, iconKey: 'custom' as const } : c
        );
        const savedSettings = await persistCategories(
          updatedCategories,
          `Logo for "${preview.cat.name}" cropped, uploaded & saved live.`
        );
        if (!savedSettings) {
          throw new Error('Failed to save category logo in Firestore.');
        }
        if (
          previousLogoUrl &&
          previousLogoUrl !== res.url &&
          shouldDeleteStorageMediaUrl(previousLogoUrl, savedSettings, services)
        ) {
          void deleteAdminWebsitePhoto(previousLogoUrl);
        }
        setCategoryLogoUploads((prev) => {
          const next = { ...prev };
          delete next[preview.cat.id];
          return next;
        });
      } else if (preview.kind === 'asset') {
        const oldUrl =
          preview.slot === 'brand'
            ? String(formSettings.logoUrl || '').trim()
            : String(formSettings.paymentQrUrl || '').trim();
        setUploadPct(5);
        const res = await uploadAdminWebsitePhoto({
          file: fileToUpload,
          folder: preview.slot === 'brand' ? 'brand' : 'qr',
          onProgress: (pct) => {
            setUploadPct(pct);
            setPendingPreview((prev) => (prev ? { ...prev, percent: pct } : null));
          },
        });
        const nextSettings: SiteSettings = {
          ...formSettings,
          ...(preview.slot === 'brand' ? { logoUrl: res.url } : { paymentQrUrl: res.url }),
        };
        await updateSiteSettings(nextSettings);
        const savedSnapshot = normalizeEditableSettings(nextSettings);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        if (
          oldUrl &&
          oldUrl !== res.url &&
          shouldDeleteStorageMediaUrl(oldUrl, nextSettings, services)
        ) {
          void deleteAdminWebsitePhoto(oldUrl);
        }
        setMsg('Photo uploaded (100%) and saved live automatically.');
      }

      if (preview.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(preview.previewUrl);
      }
      setPendingPreview(null);
    } catch (err) {
      const message = formatFirestoreUiError(
        err,
        'Upload failed. Please check connection and retry.'
      );
      setPendingPreview((prev) =>
        prev ? { ...prev, uploading: false, percent: 0, error: message } : null
      );
      setErrorMsg(message);
    } finally {
      setUploadPct(0);
    }
  };

  const handleConfirmDeletePending = async () => {
    if (!pendingDelete || deletingPending) return;
    setDeletingPending(true);
    setErrorMsg(null);
    setMsg(null);

    try {
      if (pendingDelete.kind === 'new-cat-logo') {
        const oldUrl = newCatLogoUrl.trim();
        if (newCatLogoUpload?.previewUrl) {
          URL.revokeObjectURL(newCatLogoUpload.previewUrl);
        }
        setNewCatLogoUrl('');
        setNewCatLogoUpload(null);
        if (oldUrl && shouldDeleteStorageMediaUrl(oldUrl, formSettings, services)) {
          await deleteAdminWebsitePhoto(oldUrl);
        }
        setMsg('Removed uploaded category logo.');
      } else if (pendingDelete.kind === 'existing-cat-logo') {
        const cat = pendingDelete.cat;
        const previousLogoUrl = String(cat.logoUrl || '').trim();
        const updatedCategories = categoriesList.map((c) =>
          c.id === cat.id ? { ...c, logoUrl: '', iconKey: 'custom' as const } : c
        );
        const savedSettings = await persistCategories(
          updatedCategories,
          `Removed logo for "${cat.name}".`,
          { mediaBackups: clearDeletedUrlFromBackups(formSettings.mediaBackups, previousLogoUrl) }
        );
        if (
          savedSettings &&
          previousLogoUrl &&
          shouldDeleteStorageMediaUrl(previousLogoUrl, savedSettings, services)
        ) {
          await deleteAdminWebsitePhoto(previousLogoUrl);
        }
      } else if (pendingDelete.kind === 'empty-category') {
        const cat = pendingDelete.cat;
        const removedLogoUrl = String(cat.logoUrl || '').trim();
        const remainingCategories = categoriesList.filter((c) => c.id !== cat.id);
        const savedSettings = await persistCategories(
          remainingCategories,
          `Category "${cat.name}" deleted permanently.`,
          { mediaBackups: clearDeletedUrlFromBackups(formSettings.mediaBackups, removedLogoUrl) }
        );
        if (
          savedSettings &&
          removedLogoUrl &&
          shouldDeleteStorageMediaUrl(removedLogoUrl, savedSettings, services)
        ) {
          await deleteAdminWebsitePhoto(removedLogoUrl);
        }
      } else if (pendingDelete.kind === 'brand-logo') {
        const oldUrl = String(formSettings.logoUrl || '').trim();
        const nextSettings: SiteSettings = {
          ...formSettings,
          logoUrl: '',
          mediaBackups: clearDeletedUrlFromBackups(formSettings.mediaBackups, oldUrl),
        };
        await updateSiteSettings(nextSettings);
        const savedSnapshot = normalizeEditableSettings(nextSettings);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        if (oldUrl && shouldDeleteStorageMediaUrl(oldUrl, nextSettings, services)) {
          await deleteAdminWebsitePhoto(oldUrl);
        }
        setMsg('Brand Logo deleted permanently across Header, Footer, and Admin Console.');
      } else if (pendingDelete.kind === 'payment-qr') {
        const oldUrl = String(formSettings.paymentQrUrl || '').trim();
        const nextSettings: SiteSettings = {
          ...formSettings,
          paymentQrUrl: '',
          mediaBackups: clearDeletedUrlFromBackups(formSettings.mediaBackups, oldUrl),
        };
        await updateSiteSettings(nextSettings);
        const savedSnapshot = normalizeEditableSettings(nextSettings);
        setBaselineSettings(savedSnapshot);
        setFormSettings(savedSnapshot);
        if (oldUrl && shouldDeleteStorageMediaUrl(oldUrl, nextSettings, services)) {
          await deleteAdminWebsitePhoto(oldUrl);
        }
        setMsg('Payment QR Code photo deleted permanently from checkout.');
      }

      setPendingDelete(null);
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to delete item.'));
    } finally {
      setDeletingPending(false);
    }
  };


  // ==========================================================
  // SECTION: MANAGE CATEGORIES
  // ==========================================================
  if (section === 'categories') {
    return (
      <div className="space-y-6">
        {/* Non-Destructive 5 Main Categories & Sub-Services Sync Banner */}
        <div className="gd-card rounded-2xl p-5 border-2 border-[#2563EB]/25 bg-gradient-to-r from-[#EFF6FF] via-white to-[#EEF2FF] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display font-extrabold text-base sm:text-lg text-[#121B30]">
                5 Main Categories &amp; Sub-Services Setup
              </h3>
              <p className="text-xs text-[#121B30]/75 leading-relaxed">
                Safely sync Instagram Services, Video Editing Services, Designing Services, Shooting Service, and Digital Marketing &amp; Creative Business with all sub-services. Existing logos, prices, orders &amp; customer data remain 100% safe.
              </p>
            </div>
            <button
              type="button"
              data-testid="sync-five-main-catalog-btn"
              disabled={saving || syncingCatalog}
              onClick={() => setSyncConfirmOpen(true)}
              className="gd-glow-btn-royal shrink-0 px-4 min-h-[42px] rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncingCatalog ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>
                {catalogSyncPlan.servicesToAdd.length > 0 || catalogSyncPlan.newCategoryCount > 0
                  ? `Sync (${catalogSyncPlan.servicesToAdd.length} New)`
                  : 'All Synced — Re-Sync'}
              </span>
            </button>
          </div>

          {syncConfirmOpen && (
            <div className="rounded-xl bg-white border border-[#2563EB]/30 p-3.5 space-y-2.5 text-xs text-[#121B30]">
              <p className="font-bold">
                શું તમે 5 Main Categories અને બાકીની {catalogSyncPlan.servicesToAdd.length} Sub-Services સુરક્ષિત રીતે Sync કરવા માંગો છો?
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-[#121B30]/80">
                <li>{catalogSyncPlan.newCategoryCount} નવી Main Category ઉમેરાશે (Home પર 5 Main Categories દેખાશે).</li>
                <li>{catalogSyncPlan.servicesToAdd.length} નવી Sub-Service ઉમેરાશે (price: ₹0 → &quot;Price on Request&quot;, કોઈ Demo Price નહીં).</li>
                <li>{catalogSyncPlan.preservedServiceCount} જૂની Service ની કિંમત, Shooting Service લોગો અને બધા Orders 100% સુરક્ષિત રહેશે.</li>
              </ul>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={syncingCatalog}
                  onClick={() => setSyncConfirmOpen(false)}
                  className="gd-glow-btn-blue px-3.5 h-9 rounded-lg font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="sync-five-main-catalog-confirm-btn"
                  disabled={syncingCatalog}
                  onClick={() => void handleConfirmSyncFiveMainCatalog()}
                  className="px-4 h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {syncingCatalog ? 'Syncing...' : 'Yes, Sync Safely'}
                </button>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleAddCategory} className="gd-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-xl text-[#000000]">
                Manage Service Categories ({categoriesList.length} / {MAX_CATEGORIES})
              </h3>
              <p className="text-xs sm:text-sm text-[#000000]/70">
                Add up to {MAX_CATEGORIES} categories, edit category names, descriptions, icons or logos, reorder, or enable/disable live across Homepage and Services.
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-xl text-xs font-mono-tabular font-bold border ${
                isAtCategoryLimit
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-[#ACC0ED]/35 border-[#4975B9]/40 text-[#000000]'
              }`}
            >
              {categoriesList.length} / {MAX_CATEGORIES} Used
            </span>
          </div>

          {isAtCategoryLimit && (
            <p
              role="status"
              className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2"
            >
              Maximum limit of {MAX_CATEGORIES} categories reached. Edit an existing category below or delete an unused one to add another.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New Category Name (e.g. Branding)"
              className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
            <input
              type="text"
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              placeholder="Short description"
              className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
            <select
              value={newCatIconKey}
              onChange={(e) => setNewCatIconKey(e.target.value as CategoryIconKey)}
              aria-label="New category icon preset"
              className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
            >
              <option value="custom">Custom / Uploaded Logo</option>
              <option value="instagram">Social Media Icon</option>
              <option value="video">Video Editing Icon</option>
              <option value="marketing">Digital Marketing Icon</option>
              <option value="branding">Logo &amp; Branding Icon</option>
              <option value="website">Website &amp; Web App Icon</option>
              <option value="design">Creative Design Icon</option>
              <option value="photo">Photography Icon</option>
              <option value="graphic">Graphic Art Icon</option>
            </select>
          </div>

          {/* Custom Category Logo Uploader for New Category (Gallery / Photos / Files) */}
          <div className="rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <CategoryLogo
                category={{
                  id: 'new-category-preview',
                  name: newCatName || 'New Category',
                  iconKey: 'custom',
                  logoUrl: newCatLogoUpload?.previewUrl || newCatLogoUrl,
                }}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#000000]">
                  Category Logo (Optional — Upload Any Design)
                </p>
                <p className="text-[11px] text-[#000000]/65">
                  {newCatLogoUpload?.uploading
                    ? `Uploading logo ${newCatLogoUpload.percent}%...`
                    : newCatLogoUrl
                      ? 'Custom logo uploaded and ready in preview'
                      : 'Choose PNG, JPG, JPEG, or WEBP from Gallery, Photos, or Files'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label
                data-testid="new-category-upload-logo-btn"
                className={`gd-glow-btn-blue px-3.5 min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  newCatLogoUpload?.uploading ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                <Camera className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>
                  {newCatLogoUpload?.uploading
                    ? `Uploading ${newCatLogoUpload.percent}%`
                    : 'Upload From Gallery'}
                </span>
                <input
                  type="file"
                  disabled={Boolean(newCatLogoUpload?.uploading)}
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    void handleUploadNewCategoryLogo(e.target.files);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>

              {(newCatLogoUrl || newCatLogoUpload?.previewUrl) && !newCatLogoUpload?.uploading && (
                <button
                  type="button"
                  data-testid="new-category-delete-logo-btn"
                  onClick={handleRemoveNewCategoryLogo}
                  className="px-3 min-h-[40px] rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 hover:bg-rose-100 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>

          {newCatLogoUpload?.uploading && (
            <div className="w-full h-1.5 rounded-full bg-[#ACC0ED]/35 overflow-hidden border border-[#ACC0ED]">
              <div
                className="h-full bg-gradient-to-r from-[#121B30] to-[#4975B9] transition-all duration-150"
                style={{ width: `${Math.max(6, newCatLogoUpload.percent)}%` }}
              />
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              disabled={saving || isAtCategoryLimit || Boolean(newCatLogoUpload?.uploading) || !newCatName.trim()}
              onClick={handlePreviewNewCategory}
              data-testid="new-category-preview-btn"
              className="gd-glow-btn-blue px-4 h-10 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
              <span>Preview Before Saving</span>
            </button>
            <button
              type="submit"
              disabled={saving || isAtCategoryLimit || Boolean(newCatLogoUpload?.uploading)}
              className="gd-glow-btn-royal w-full sm:w-auto px-6 h-10 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <BouncingDots size="xs" variant="white" />
              ) : (
                <>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{isAtCategoryLimit ? `Limit (${MAX_CATEGORIES}) Reached` : 'Add Category'}</span>
                </>
              )}
            </button>
          </div>
          {msg && <p className="text-xs font-semibold text-[#4975B9]">{msg}</p>}
          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              {errorMsg}
            </p>
          )}
        </form>

        <div className="space-y-3">
          {categoriesList.map((cat, idx) => {
            const counts = serviceCountsByCategory[cat.id] || { total: 0, active: 0 };
            const isConfirmingReassign = pendingDeleteCatId === cat.id;
            const targetOptions = categoriesList.filter((c) => c.id !== cat.id);
            const logoUpload = categoryLogoUploads[cat.id];
            const previewCategory = logoUpload?.previewUrl
              ? { ...cat, logoUrl: logoUpload.previewUrl, iconKey: 'custom' as const }
              : cat;
            const hasLogoSet = Boolean(cat.logoUrl?.trim() || logoUpload?.previewUrl);
            const catLockKey = slotLockKey(`categoryLogo:${cat.id}`);
            const isCatLogoLocked = isPhotoLocked(formSettings.lockedPhotos, catLockKey);

            return (
              <div
                key={cat.id}
                data-testid={`admin-category-card-${cat.id}`}
                className={`rounded-2xl p-4 space-y-3 transition-colors ${
                  isCatLogoLocked ? `border ${LOCKED_CARD_CLASS}` : 'gd-card'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  {/* Live Logo Preview + Upload / Replace / Delete / Lock Controls */}
                  <div className="flex items-center gap-3.5 shrink-0">
                    <CategoryLogo category={previewCategory} size="lg" />
                    <div className="flex flex-col gap-1.5 min-w-[140px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#4975B9]">
                          {logoUpload?.uploading
                            ? `Uploading ${logoUpload.percent}%`
                            : cat.logoUrl?.trim()
                              ? 'Custom Logo Uploaded'
                              : 'No Custom Logo'}
                        </span>
                        {cat.logoUrl?.trim() && <PhotoLockBadge locked={isCatLogoLocked} />}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {cat.logoUrl?.trim() && (
                          <PhotoLockToggleButton
                            lockKey={catLockKey}
                            url={cat.logoUrl.trim()}
                            locked={isCatLogoLocked}
                            label={`${cat.name} logo`}
                            compact
                            onError={(text) => setErrorMsg(text)}
                            onChanged={(nextLocks, isNowLocked) => {
                              const normalized = normalizeLockedPhotosMap(nextLocks);
                              setFormSettings((prev) => ({ ...prev, lockedPhotos: normalized }));
                              onLockedPhotosUpdated?.(normalized);
                              setMsg(
                                isNowLocked
                                  ? `${cat.name} logo locked permanently.`
                                  : `${cat.name} logo unlocked.`
                              );
                            }}
                          />
                        )}
                        <label
                          data-testid={`cat-upload-logo-${cat.id}`}
                          title={isCatLogoLocked ? 'Unlock this logo before replacing' : undefined}
                          className={`gd-glow-btn-blue px-3 min-h-[34px] rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            logoUpload?.uploading || isCatLogoLocked
                              ? 'opacity-45 pointer-events-none'
                              : ''
                          }`}
                        >
                          <Camera className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                          <span>
                            {logoUpload?.uploading
                              ? `${logoUpload.percent}%`
                              : 'Upload From Gallery'}
                          </span>
                          <input
                            type="file"
                            disabled={Boolean(logoUpload?.uploading) || isCatLogoLocked}
                            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                            onChange={(e) => {
                              void handleUploadExistingCategoryLogo(cat, e.target.files);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        {hasLogoSet && !logoUpload?.uploading && (
                          <button
                            type="button"
                            disabled={saving || isCatLogoLocked}
                            title={isCatLogoLocked ? 'Unlock this logo before deleting' : undefined}
                            data-testid={`cat-delete-logo-${cat.id}`}
                            onClick={() => void handleDeleteExistingCategoryLogo(cat)}
                            aria-label={`Delete logo for ${cat.name}`}
                            className="px-2.5 min-h-[34px] rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700 hover:bg-rose-100 inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                      {logoUpload?.error && !logoUpload.uploading && (
                        <div className="flex items-center justify-between gap-1.5 pt-0.5 text-[10px] text-rose-600">
                          <span className="truncate">{logoUpload.error}</span>
                          {logoUpload.failedFile && (
                            <button
                              type="button"
                              onClick={() => {
                                const dt = new DataTransfer();
                                dt.items.add(logoUpload.failedFile!);
                                void handleUploadExistingCategoryLogo(cat, dt.files);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold shrink-0 cursor-pointer"
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              <span>Retry</span>
                            </button>
                          )}
                        </div>
                      )}
                      <span className="text-[10px] text-[#000000]/55">
                        PNG, JPG, JPEG, WEBP (Gallery / Files)
                      </span>
                    </div>
                  </div>

                  {/* Category Name & Description Inputs */}
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                    <input
                      type="text"
                      value={cat.name}
                      aria-label={`Category name for ${cat.name}`}
                      onChange={(e) =>
                        setFormSettings((prev) => ({
                          ...prev,
                          categories: categoriesList.map((c) =>
                            c.id === cat.id ? { ...c, name: e.target.value } : c
                          ),
                        }))
                      }
                      className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-xs sm:text-sm font-bold text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                    />
                    <input
                      type="text"
                      value={cat.description}
                      aria-label={`Description for ${cat.name}`}
                      onChange={(e) =>
                        setFormSettings((prev) => ({
                          ...prev,
                          categories: categoriesList.map((c) =>
                            c.id === cat.id ? { ...c, description: e.target.value } : c
                          ),
                        }))
                      }
                      className="w-full min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-xs text-[#000000]/80 focus:outline-none focus:border-[#4975B9] focus:bg-white"
                    />
                    <select
                      value={cat.iconKey || 'custom'}
                      aria-label={`Icon preset for ${cat.name}`}
                      onChange={(e) =>
                        setFormSettings((prev) => ({
                          ...prev,
                          categories: categoriesList.map((c) =>
                            c.id === cat.id
                              ? { ...c, iconKey: e.target.value as CategoryIconKey }
                              : c
                          ),
                        }))
                      }
                      className="w-full min-w-0 h-9 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
                    >
                      <option value="custom">Custom / Uploaded Logo</option>
                      <option value="instagram">Social Media Icon</option>
                      <option value="video">Video Editing Icon</option>
                      <option value="marketing">Digital Marketing Icon</option>
                      <option value="branding">Logo &amp; Branding Icon</option>
                      <option value="website">Website &amp; Web App Icon</option>
                      <option value="design">Creative Design Icon</option>
                      <option value="photo">Photography Icon</option>
                      <option value="graphic">Graphic Art Icon</option>
                    </select>
                  </div>

                  {/* Order, Visibility, Save & Delete Category Actions */}
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-col items-center gap-1.5 shrink-0">
                    <div className="flex gap-1 w-full">
                      <button
                        type="button"
                        disabled={idx === 0 || saving}
                        onClick={() => handleMoveCategory(idx, -1)}
                        aria-label={`Move ${cat.name} up`}
                        className="flex-1 h-9 px-2 rounded-lg bg-[#ACC0ED]/25 border border-[#ACC0ED] text-[#4975B9] hover:text-[#121B30] hover:border-[#4975B9] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === categoriesList.length - 1 || saving}
                        onClick={() => handleMoveCategory(idx, 1)}
                        aria-label={`Move ${cat.name} down`}
                        className="flex-1 h-9 px-2 rounded-lg bg-[#ACC0ED]/25 border border-[#ACC0ED] text-[#4975B9] hover:text-[#121B30] hover:border-[#4975B9] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        const updatedCategories = categoriesList.map((c) =>
                          c.id === cat.id ? { ...c, enabled: !c.enabled } : c
                        );
                        setSaving(true);
                        setMsg(null);
                        setErrorMsg(null);
                        try {
                          await withLoading(async () => {
                            await batchUpdateCategoryAndServices(
                              cat.id,
                              updatedCategories,
                              services,
                              formSettings
                            );
                            const savedSnapshot = normalizeEditableSettings({
                              ...formSettings,
                              categories: updatedCategories,
                            });
                            setBaselineSettings(savedSnapshot);
                            setFormSettings(savedSnapshot);
                            setMsg(
                              `Category "${cat.name}" ${!cat.enabled ? 'enabled' : 'disabled'} live (all services updated).`
                            );
                          }, 'Updating category & services...');
                        } catch (err) {
                          setErrorMsg(formatFirestoreUiError(err, 'Failed to update category status.'));
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className={`w-full h-9 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                        cat.enabled
                          ? 'bg-[#41D181] border-[#2EBB6C] text-[#000000]'
                          : 'bg-rose-100 border-rose-300 text-rose-800'
                      }`}
                    >
                      {cat.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistCategories(categoriesList, `Saved "${cat.name}".`)
                      }
                      className="w-full h-9 gd-glow-btn-royal px-3 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                    {categoriesList.length > 1 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRequestDeleteCategory(cat)}
                        aria-label={`Delete ${cat.name}`}
                        className="w-full h-9 px-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Delete Cat.
                      </button>
                    )}
                  </div>
                </div>

                {logoUpload?.uploading && (
                  <div className="w-full h-1.5 rounded-full bg-[#ACC0ED]/35 overflow-hidden border border-[#ACC0ED]">
                    <div
                      className="h-full bg-gradient-to-r from-[#121B30] to-[#4975B9] transition-all duration-150"
                      style={{ width: `${Math.max(6, logoUpload.percent)}%` }}
                    />
                  </div>
                )}

                {logoUpload?.error && (
                  <p role="alert" className="text-xs font-semibold text-rose-600">
                    {logoUpload.error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#000000]/65 pt-1.5 border-t border-[#ACC0ED]/60">
                  <span>
                    Assigned Services:{' '}
                    <strong className="text-[#000000] font-mono-tabular">
                      {counts.total} total ({counts.active} active)
                    </strong>
                  </span>
                  <span className="font-mono-tabular text-[#000000]/50">ID: {cat.id}</span>
                </div>

                {isConfirmingReassign && (
                  <div className="rounded-xl bg-rose-50 border border-rose-300 p-3.5 space-y-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-extrabold text-rose-800">
                        શું તમે ખરેખર &quot;{cat.name}&quot; કેટેગરી ડિલીટ કરવા માંગો છો?
                      </p>
                      <p className="font-semibold text-rose-700">
                        આ કેટેગરીમાં <strong>{counts.total}</strong> સબ-સર્વિસ છે. જૂના ઓર્ડર્સ અને Order History 100% સુરક્ષિત રહેશે.
                      </p>
                    </div>

                    <label className="flex items-start gap-2 cursor-pointer text-rose-900 font-semibold">
                      <input
                        type="checkbox"
                        checked={deleteCatAlsoSubServices}
                        onChange={(e) => setDeleteCatAlsoSubServices(e.target.checked)}
                        className="mt-0.5 accent-rose-600"
                      />
                      <span>
                        આ કેટેગરીની અંદરની તમામ {counts.total} સબ-સર્વિસ પણ ડિલીટ કરો (અનચેક રાખશો તો નીચેની કેટેગરીમાં મૂવ થશે).
                      </span>
                    </label>

                    <div className="flex flex-col sm:flex-row gap-2">
                      {!deleteCatAlsoSubServices && (
                        <select
                          value={reassignTargetCatId}
                          onChange={(e) => setReassignTargetCatId(e.target.value)}
                          aria-label={`Destination category for services from ${cat.name}`}
                          className="flex-1 h-9 px-3 rounded-lg bg-white border border-[#ACC0ED] text-[#000000] focus:outline-none focus:border-[#4975B9]"
                        >
                          {targetOptions.map((opt) => (
                            <option key={opt.id} value={opt.id} className="bg-white text-[#000000]">
                              {opt.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={saving || (!deleteCatAlsoSubServices && !reassignTargetCatId)}
                        onClick={() =>
                          deleteCatAlsoSubServices
                            ? void handleConfirmDeleteCategoryWithServices(cat)
                            : void handleConfirmReassignAndDeleteCategory(cat)
                        }
                        className="px-4 h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        {deleteCatAlsoSubServices
                          ? `Yes, Delete (${counts.total} Sub-Services)`
                          : 'Yes, Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setPendingDeleteCatId(null);
                          setDeleteCatAlsoSubServices(false);
                        }}
                        className="gd-glow-btn-blue px-3.5 h-9 rounded-lg font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <AdminLogoCropModal
          open={Boolean(
            pendingPreview &&
              (pendingPreview.kind === 'new-cat-logo' || pendingPreview.kind === 'existing-cat-logo')
          )}
          title={pendingPreview?.title || 'Crop Category Logo'}
          subtitle="Crop, zoom, rotate, and preview your category logo before saving."
          file={pendingPreview && 'file' in pendingPreview ? pendingPreview.file : null}
          previewUrl={
            pendingPreview && 'previewUrl' in pendingPreview ? pendingPreview.previewUrl : undefined
          }
          defaultMode="square"
          defaultCirclePreview={false}
          uploading={Boolean(pendingPreview?.uploading)}
          progressPercent={
            pendingPreview && 'percent' in pendingPreview ? pendingPreview.percent : 0
          }
          error={pendingPreview?.error || null}
          confirmLabel="Confirm Crop"
          onCancel={closePreviewModal}
          onConfirm={(croppedFile) => handleConfirmPreviewModal(croppedFile)}
        />

        <AdminSavePreviewModal
          open={Boolean(pendingPreview && pendingPreview.kind === 'new-category-card')}
          title={pendingPreview?.title || 'Preview Category'}
          subtitle={pendingPreview?.subtitle}
          file={null}
          previewUrl={undefined}
          isContain
          uploading={Boolean(pendingPreview?.uploading)}
          progressPercent={0}
          error={pendingPreview?.error || null}
          confirmLabel="Save & Add Category Live"
          onCancel={closePreviewModal}
          onConfirm={() => handleConfirmPreviewModal()}
        >
          {pendingPreview?.kind === 'new-category-card' && (
            <div className="rounded-2xl bg-[#EEF3FC] border border-[#ACC0ED] p-4 flex items-center gap-3.5">
              <CategoryLogo
                category={{
                  id: 'preview-new-cat',
                  name: pendingPreview.name,
                  iconKey: 'custom',
                  logoUrl: pendingPreview.logoUrl,
                }}
                size="lg"
              />
              <div className="min-w-0">
                <h4 className="font-display font-bold text-base text-[#000000] truncate">
                  {pendingPreview.name}
                </h4>
                <p className="text-xs text-[#000000]/75 line-clamp-2">
                  {pendingPreview.desc}
                </p>
              </div>
            </div>
          )}
        </AdminSavePreviewModal>

        <AdminDeleteConfirmModal
          open={Boolean(
            pendingDelete &&
              (pendingDelete.kind === 'new-cat-logo' ||
                pendingDelete.kind === 'existing-cat-logo' ||
                pendingDelete.kind === 'empty-category')
          )}
          title={
            pendingDelete?.kind === 'empty-category'
              ? 'શું તમે ખરેખર આ કેટેગરી ડિલીટ કરવા માંગો છો?'
              : 'Delete Category Logo?'
          }
          itemName={
            pendingDelete?.kind === 'empty-category'
              ? pendingDelete.cat.name
              : pendingDelete?.kind === 'existing-cat-logo'
                ? `${pendingDelete.cat.name} Logo`
                : pendingDelete?.kind === 'new-cat-logo'
                  ? pendingDelete.itemName
                  : ''
          }
          itemTypeLabel={
            pendingDelete?.kind === 'empty-category' ? 'Category' : 'Category Logo'
          }
          description={
            pendingDelete?.kind === 'empty-category'
              ? 'આ કેટેગરીમાં 0 સબ-સર્વિસ છે. તેને ડિલીટ કરવાથી જૂના ઓર્ડર્સ અને Order History 100% સુરક્ષિત રહેશે.'
              : 'This will permanently delete this logo from Firebase Storage and database records. Other logos remain untouched.'
          }
          confirmLabel={
            pendingDelete?.kind === 'empty-category' ? 'Yes, Delete' : 'Yes, Delete Permanently'
          }
          imageUrl={pendingDelete?.imageUrl}
          deleting={deletingPending}
          onCancel={() => {
            if (!deletingPending) setPendingDelete(null);
          }}
          onConfirm={handleConfirmDeletePending}
        />
      </div>
    );
  }

  // ==========================================================
  // SECTION: CUSTOMERS
  // ==========================================================
  if (section === 'customers') {
    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-xl text-[#000000]">
              Customer Directory ({customers.length})
            </h3>
            <p className="text-xs sm:text-sm text-[#000000]/70">
              View customer contact details, order history counts, total spend, and chat directly via WhatsApp.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search name, phone, order ID..."
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
            />
          </div>
        </div>

        {customers.length === 0 ? (
          <div className="gd-card rounded-2xl p-8 text-center text-[#000000]/65">
            Customers will appear automatically as orders arrive.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customers.map((c) => (
              <div
                key={c.mobile}
                className="gd-card rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-[#000000] truncate">{c.name}</p>
                  <p className="font-mono-tabular text-xs text-[#000000]/65">{c.mobile}</p>
                  <p className="text-xs text-[#000000]/75 pt-0.5">
                    {c.count} Order(s) · Total: <strong className="text-[#4975B9]">{formatPriceINR(c.totalSpent)}</strong> · Latest: {c.lastOrderId}
                  </p>
                </div>
                <a
                  href={buildWhatsAppUrl(c.mobile, `Hello ${c.name} from ${settings.brandName}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-glow-btn-whatsapp px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <MessageCircle className="w-4 h-4 text-[#000000]" aria-hidden="true" />
                  Chat
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ==========================================================
  // SECTION: WEBSITE SETTINGS (Brand Info | Payment & WhatsApp | Studio Announcements)
  // ==========================================================
  const sampleWaMsg = formatWhatsAppMessage({
    brandName: formSettings.brandName || 'gurudev_designs',
    orderId: 'GD-261125-4829',
    customerName: 'Rakesh Patel',
    mobile: '+91 98765 43210',
    serviceName: 'Business Poster',
    servicePrice: 399,
    discountAmount: 0,
    finalAmount: 399,
    paymentMethod: 'Scan & Pay QR',
    paymentReference: 'UTR432910884712',
    paymentStatus: 'PAYMENT VERIFICATION PENDING',
    designSize: '1080 x 1080 px',
    language: 'Gujarati',
    requirements: 'Diwali offer poster with gold theme',
    designText: 'શુભ દિવાળી',
    specialInstructions: 'High resolution PNG',
  });

  return (
    <div className="space-y-5">
      {/* Website Settings Sub-Navigation */}
      <div className="gd-card rounded-2xl p-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setWebsiteSubTab('brand')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
            websiteSubTab === 'brand'
              ? 'bg-[#4975B9] text-white shadow-sm'
              : 'bg-[#ACC0ED]/25 text-[#000000] border border-[#ACC0ED] hover:bg-[#ACC0ED]/45'
          }`}
        >
          <Globe className="w-4 h-4" aria-hidden="true" />
          <span>Website Text &amp; Brand Info</span>
        </button>
        <button
          type="button"
          onClick={() => setWebsiteSubTab('payments-whatsapp')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
            websiteSubTab === 'payments-whatsapp'
              ? 'bg-[#4975B9] text-white shadow-sm'
              : 'bg-[#ACC0ED]/25 text-[#000000] border border-[#ACC0ED] hover:bg-[#ACC0ED]/45'
          }`}
        >
          <CreditCard className="w-4 h-4" aria-hidden="true" />
          <span>Payment, UPI &amp; WhatsApp</span>
        </button>
        <button
          type="button"
          onClick={() => setWebsiteSubTab('announcements')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
            websiteSubTab === 'announcements'
              ? 'bg-[#4975B9] text-white shadow-sm'
              : 'bg-[#ACC0ED]/25 text-[#000000] border border-[#ACC0ED] hover:bg-[#ACC0ED]/45'
          }`}
        >
          <Bell className="w-4 h-4" aria-hidden="true" />
          <span>Studio Announcements</span>
        </button>
      </div>

      {websiteSubTab === 'announcements' && <AdminNotificationsPanel />}

      {websiteSubTab === 'payments-whatsapp' && (
        <form onSubmit={handleSaveSettings} className="gd-card rounded-2xl p-5 sm:p-6 space-y-5 max-w-3xl">
          <h3 className="font-display font-bold text-xl text-[#000000]">
            Payment Gateway, UPI &amp; WhatsApp Settings
          </h3>

          <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-[#4975B9]">Razorpay Checkout Gateway</p>
                  {!razorpayServerConfig.loading && (
                    <span
                      data-testid="admin-razorpay-server-status"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                        razorpayServerConfig.configured
                          ? razorpayServerConfig.mode === 'live'
                            ? 'bg-[#41D181]/25 border-[#2EBB6C] text-[#0F5132]'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                      {razorpayServerConfig.configured
                        ? `${razorpayServerConfig.mode === 'live' ? 'Live Mode Connected' : 'Test Mode Connected'}${
                            razorpayServerConfig.maskedKeyId
                              ? ` · ${razorpayServerConfig.maskedKeyId}`
                              : ''
                          }`
                        : 'Server Keys Not Configured'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#000000]/70 mt-0.5">
                  Live API credentials &amp; Key Secret are loaded strictly on the backend and never exposed to the browser.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#000000] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={formSettings.razorpayEnabled !== false}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, razorpayEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                />
                Enable Razorpay
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]">Checkout Merchant Name</label>
                <input
                  type="text"
                  value={formSettings.razorpayMerchantName || ''}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, razorpayMerchantName: e.target.value })
                  }
                  placeholder="gurudev_designs"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-semibold text-[#000000]">Public Key Reference (Optional)</label>
                <input
                  type="text"
                  value={formSettings.razorpayKeyId || ''}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, razorpayKeyId: e.target.value })
                  }
                  placeholder="rzp_live_... or configured on server"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-bold text-[#4975B9] inline-flex items-center gap-1.5">
                <Banknote className="w-4 h-4" aria-hidden="true" />
                <span>Cash on Delivery (COD) — Global Setting</span>
              </p>
              <p className="text-xs text-[#000000]/70">
                {formSettings.codEnabled !== false
                  ? 'Enabled globally for all services and categories without exception.'
                  : 'Disabled globally. Customers will only see Online Payment options.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#000000] cursor-pointer shrink-0 bg-white px-3 py-2 rounded-xl border border-[#ACC0ED]">
              <input
                type="checkbox"
                data-testid="admin-cod-enabled-toggle"
                checked={formSettings.codEnabled !== false}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, codEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-[#4975B9] cursor-pointer"
              />
              Enable Cash on Delivery (COD)
            </label>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#000000]">UPI ID</label>
            <input
              type="text"
              value={formSettings.upiId}
              onChange={(e) => setFormSettings({ ...formSettings, upiId: e.target.value })}
              className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] font-mono-tabular focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
          </div>

          {(() => {
            const qrLocked = isPhotoLocked(formSettings.lockedPhotos, slotLockKey('paymentQr'));
            const qrUrl = formSettings.paymentQrUrl?.trim() || '';
            return (
          <div className={`space-y-1.5 rounded-2xl p-3 border transition-colors ${qrLocked ? LOCKED_CARD_CLASS : 'border-transparent'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-[#000000]">Payment QR Code Image</label>
                {qrUrl && <PhotoLockBadge locked={qrLocked} />}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {qrUrl && (
                  <PhotoLockToggleButton
                    lockKey={slotLockKey('paymentQr')}
                    url={qrUrl}
                    locked={qrLocked}
                    label="Payment QR Code"
                    compact
                    onError={(text) => setErrorMsg(text)}
                    onChanged={(nextLocks, isNowLocked) => {
                      const normalized = normalizeLockedPhotosMap(nextLocks);
                      setFormSettings((prev) => ({ ...prev, lockedPhotos: normalized }));
                      onLockedPhotosUpdated?.(normalized);
                      setMsg(
                        isNowLocked
                          ? 'Payment QR Code locked permanently.'
                          : 'Payment QR Code unlocked.'
                      );
                    }}
                  />
                )}
                {qrUrl && (
                  <button
                    type="button"
                    disabled={qrLocked}
                    title={qrLocked ? 'Unlock Payment QR before deleting' : undefined}
                    data-testid="payment-qr-delete-btn"
                    onClick={() => {
                      if (qrLocked) {
                        setErrorMsg(formatPhotoLockedWarning('Payment QR Code'));
                        return;
                      }
                      setPendingDelete({
                        kind: 'payment-qr',
                        imageUrl: qrUrl,
                      });
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete QR</span>
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                disabled={qrLocked}
                value={formSettings.paymentQrUrl}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, paymentQrUrl: e.target.value })
                }
                placeholder="Paste QR image URL or upload..."
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white disabled:opacity-60 disabled:bg-amber-50/50"
              />
              <label
                title={qrLocked ? 'Unlock Payment QR before replacing' : undefined}
                className={`gd-glow-btn-blue px-4 h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                  qrLocked ? 'opacity-45 pointer-events-none' : ''
                }`}
              >
                <Camera className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>{uploadPct > 0 ? `Uploading ${uploadPct}%` : 'Upload QR'}</span>
                <input
                  type="file"
                  disabled={qrLocked}
                  accept="image/*"
                  onChange={(e) => {
                    handleUploadAsset(e.target.files, 'qr');
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            {uploadPct > 0 && (
              <div className="w-full h-1.5 rounded-full bg-[#ACC0ED]/35 overflow-hidden border border-[#ACC0ED]">
                <div
                  className="h-full bg-gradient-to-r from-[#121B30] to-[#4975B9] transition-all duration-150"
                  style={{ width: `${Math.max(5, uploadPct)}%` }}
                />
              </div>
            )}
            {resolveAssetUrl(formSettings.paymentQrUrl) && (
              <img
                src={resolveAssetUrl(formSettings.paymentQrUrl)}
                alt="Payment QR Preview"
                className="w-28 h-28 rounded-xl bg-white border border-[#ACC0ED] p-1.5 object-contain mt-2 shadow-sm"
              />
            )}
          </div>
            );
          })()}

          <div className="space-y-3 pt-2 border-t border-[#ACC0ED]/60">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#000000]">
                Admin WhatsApp Number (with country code, e.g. 919876543210)
              </label>
              <input
                type="text"
                required
                value={formSettings.whatsappNumber}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, whatsappNumber: e.target.value })
                }
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>

            <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#41D181]/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display font-bold text-sm text-[#128A49]">
                    WhatsApp Community Join Banner (Home Page)
                  </h4>
                  <p className="text-[11px] text-[#000000]/70">
                    Controls the animated WhatsApp Community Join bar, scrolling marquee text, and group invite link.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-xl bg-white border border-[#ACC0ED] shadow-2xs">
                  <input
                    type="checkbox"
                    data-testid="admin-whatsapp-community-enabled-toggle"
                    checked={formSettings.whatsappCommunityEnabled !== false}
                    onChange={(e) =>
                      setFormSettings({
                        ...formSettings,
                        whatsappCommunityEnabled: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#16A34A] cursor-pointer"
                  />
                  <span className="text-xs font-bold text-[#000000]">
                    {formSettings.whatsappCommunityEnabled !== false ? 'Enabled' : 'Disabled'}
                  </span>
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#000000]">
                    Scrolling Marquee Text
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFormSettings({
                        ...formSettings,
                        whatsappCommunityMarqueeText: DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT,
                      })
                    }
                    className="text-[11px] font-bold text-[#4975B9] hover:underline cursor-pointer"
                  >
                    Reset Default Text
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={400}
                  data-testid="admin-whatsapp-community-marquee-input"
                  value={
                    formSettings.whatsappCommunityMarqueeText ??
                    DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT
                  }
                  onChange={(e) =>
                    setFormSettings({
                      ...formSettings,
                      whatsappCommunityMarqueeText: e.target.value,
                    })
                  }
                  placeholder={DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT}
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ACC0ED] text-xs sm:text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#000000]">
                    WhatsApp Community Group Invite Link
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFormSettings({
                        ...formSettings,
                        whatsappCommunityUrl: WHATSAPP_COMMUNITY_URL,
                      })
                    }
                    className="text-[11px] font-bold text-[#4975B9] hover:underline cursor-pointer"
                  >
                    Reset Default
                  </button>
                </div>
                <input
                  type="url"
                  data-testid="admin-whatsapp-community-url-input"
                  value={formSettings.whatsappCommunityUrl || ''}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, whatsappCommunityUrl: e.target.value })
                  }
                  placeholder={WHATSAPP_COMMUNITY_URL}
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ACC0ED] text-xs sm:text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4975B9]">
                  Live Website Banner Preview
                </p>
                {formSettings.whatsappCommunityEnabled !== false ? (
                  <div className="-mx-4 sm:-mx-6">
                    <WhatsAppCommunitySection settings={formSettings} />
                  </div>
                ) : (
                  <div className="rounded-xl bg-white border border-dashed border-[#ACC0ED] px-4 py-3 text-xs font-semibold text-[#000000]/65 text-center">
                    WhatsApp Community Join Section is currently Disabled on the website.
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 space-y-1">
              <p className="text-xs font-semibold text-[#4975B9]">Live WhatsApp Message Preview</p>
              <pre className="bg-[#ACC0ED]/20 border border-[#ACC0ED] rounded-xl p-3.5 text-xs text-[#000000] whitespace-pre-wrap font-mono-tabular overflow-x-auto">
                {sampleWaMsg}
              </pre>
            </div>
          </div>

          {msg && <p className="text-xs font-semibold text-[#4975B9]">{msg}</p>}
          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="gd-glow-btn-royal px-6 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? (
              <BouncingDots size="xs" variant="white" label="Saving..." />
            ) : (
              <>
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>Save Payment &amp; WhatsApp Settings</span>
              </>
            )}
          </button>
        </form>
      )}

      {websiteSubTab === 'brand' && (
        <form onSubmit={handleSaveSettings} className="gd-card rounded-2xl p-5 sm:p-6 space-y-4 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-bold text-xl text-[#000000]">
                Website Text, Brand Info &amp; Menu Settings
              </h3>
              {isFormDirty && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold">
                  Unsaved Changes
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                setMsg(null);
                setErrorMsg(null);
                try {
                  await withLoading(async () => {
                    await seedDefaultsIfNeeded(true);
                    setMsg('All 53 default services synced to Firestore.');
                  }, 'Syncing 53 default services...');
                } catch (err) {
                  setErrorMsg(
                    formatFirestoreUiError(err, 'Failed to sync default services to Firestore.')
                  );
                } finally {
                  setSaving(false);
                }
              }}
              className="gd-glow-btn-blue px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
              Sync Default 53 Services
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Brand Name</label>
              <input
                type="text"
                required
                value={formSettings.brandName}
                onChange={(e) => setFormSettings({ ...formSettings, brandName: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Instagram Profile Link</label>
              <input
                type="text"
                value={formSettings.instagramUrl}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, instagramUrl: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Contact Email</label>
              <input
                type="email"
                value={formSettings.contactEmail}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, contactEmail: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Contact Phone</label>
              <input
                type="text"
                value={formSettings.contactPhone}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, contactPhone: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">WhatsApp Number (with country code)</label>
              <input
                type="text"
                required
                value={formSettings.whatsappNumber}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, whatsappNumber: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Contact Address</label>
              <input
                type="text"
                value={formSettings.contactAddress}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, contactAddress: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="sm:col-span-2 rounded-2xl bg-[#ACC0ED]/20 border border-[#41D181]/60 p-3.5 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#128A49]">
                  WhatsApp Community Join Section (Home Page)
                </span>
                <label className="inline-flex items-center gap-2 cursor-pointer px-2.5 py-1 rounded-lg bg-white border border-[#ACC0ED]">
                  <input
                    type="checkbox"
                    checked={formSettings.whatsappCommunityEnabled !== false}
                    onChange={(e) =>
                      setFormSettings({
                        ...formSettings,
                        whatsappCommunityEnabled: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#16A34A] cursor-pointer"
                  />
                  <span className="text-xs font-bold text-[#000000]">
                    {formSettings.whatsappCommunityEnabled !== false ? 'Enabled' : 'Disabled'}
                  </span>
                </label>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#000000]">
                  WhatsApp Community Group Link
                </label>
                <input
                  type="url"
                  value={formSettings.whatsappCommunityUrl || ''}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, whatsappCommunityUrl: e.target.value })
                  }
                  placeholder={WHATSAPP_COMMUNITY_URL}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#000000]">
                  Scrolling Marquee Text
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={
                    formSettings.whatsappCommunityMarqueeText ??
                    DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT
                  }
                  onChange={(e) =>
                    setFormSettings({
                      ...formSettings,
                      whatsappCommunityMarqueeText: e.target.value,
                    })
                  }
                  placeholder={DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#000000]">Website Description</label>
            <textarea
              rows={2}
              required
              value={formSettings.websiteDescription}
              onChange={(e) =>
                setFormSettings({ ...formSettings, websiteDescription: e.target.value })
              }
              className="w-full p-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Homepage Banner Title</label>
              <input
                type="text"
                required
                value={formSettings.bannerTitle}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, bannerTitle: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold text-[#000000]">Homepage Banner Subtitle</label>
              <input
                type="text"
                required
                value={formSettings.bannerSubtitle}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, bannerSubtitle: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:bg-white"
              />
            </div>
          </div>

          {/* Quick Logo Upload */}
          {(() => {
            const brandLocked = isPhotoLocked(formSettings.lockedPhotos, slotLockKey('brandLogo'));
            const brandUrl = formSettings.logoUrl?.trim() || '';
            return (
          <div className={`rounded-2xl border p-4 space-y-3 transition-colors ${brandLocked ? LOCKED_CARD_CLASS : 'bg-[#ACC0ED]/20 border-[#ACC0ED]'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-display font-bold text-sm text-[#4975B9]">Brand Logo</h4>
                  {brandUrl && <PhotoLockBadge locked={brandLocked} />}
                </div>
                <p className="text-xs text-[#000000]/70">
                  Upload or replace brand logo. Updates Header, Footer, and Admin Console.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {brandUrl && (
                  <PhotoLockToggleButton
                    lockKey={slotLockKey('brandLogo')}
                    url={brandUrl}
                    locked={brandLocked}
                    label="Brand Logo"
                    compact
                    onError={(text) => setErrorMsg(text)}
                    onChanged={(nextLocks, isNowLocked) => {
                      const normalized = normalizeLockedPhotosMap(nextLocks);
                      setFormSettings((prev) => ({ ...prev, lockedPhotos: normalized }));
                      onLockedPhotosUpdated?.(normalized);
                      setMsg(
                        isNowLocked
                          ? 'Brand Logo locked permanently.'
                          : 'Brand Logo unlocked.'
                      );
                    }}
                  />
                )}
                {brandUrl && (
                  <button
                    type="button"
                    disabled={brandLocked}
                    title={brandLocked ? 'Unlock Brand Logo before deleting' : undefined}
                    data-testid="brand-logo-delete-btn"
                    onClick={() => {
                      if (brandLocked) {
                        setErrorMsg(formatPhotoLockedWarning('Brand Logo'));
                        return;
                      }
                      setPendingDelete({
                        kind: 'brand-logo',
                        imageUrl: brandUrl,
                      });
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete Logo</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-white border border-[#ACC0ED] flex items-center justify-center shrink-0">
                {formSettings.logoUrl ? (
                  <SafeImage
                    src={formSettings.logoUrl}
                    alt="Logo Preview"
                    className="w-full h-full object-cover"
                    fallbackLabel="Logo"
                  />
                ) : (
                  <span className="font-display font-extrabold text-xs text-[#4975B9]">GD</span>
                )}
              </div>

              <div className="flex-1 w-full space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    disabled={brandLocked}
                    value={formSettings.logoUrl}
                    onChange={(e) => setFormSettings({ ...formSettings, logoUrl: e.target.value })}
                    placeholder="Logo image URL or upload file..."
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] disabled:opacity-60 disabled:bg-amber-50/50"
                  />
                  <label
                    title={brandLocked ? 'Unlock Brand Logo before replacing' : undefined}
                    data-testid="brand-logo-upload-label"
                    className={`gd-glow-btn-blue px-4 h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                      brandLocked ? 'opacity-45 pointer-events-none' : ''
                    }`}
                  >
                    <Camera className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                    <span>
                      {uploadPct > 0
                        ? `Uploading ${uploadPct}%`
                        : formSettings.logoUrl?.trim()
                          ? 'Change Logo'
                          : 'Add Logo'}
                    </span>
                    <input
                      type="file"
                      disabled={brandLocked}
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => {
                        handleUploadAsset(e.target.files, 'brand');
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
                {uploadPct > 0 && (
                  <div className="w-full h-1.5 rounded-full bg-white overflow-hidden border border-[#ACC0ED]">
                    <div
                      className="h-full bg-gradient-to-r from-[#121B30] to-[#4975B9] transition-all duration-150"
                      style={{ width: `${Math.max(5, uploadPct)}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
            );
          })()}

          {/* Splash Screen Logo Management (Upload, Preview, Save, Apply, Lock/Unlock, Restore Default) */}
          <SplashLogoManagerCard
            settings={formSettings}
            onSplashLogoUpdated={(nextUrl) =>
              setFormSettings((prev) => ({ ...prev, splashLogoUrl: nextUrl }))
            }
            onLockedPhotosUpdated={(normalized) => {
              setFormSettings((prev) => ({ ...prev, lockedPhotos: normalized }));
              onLockedPhotosUpdated?.(normalized);
            }}
            onMessage={(text) => setMsg(text)}
            onError={(text) => setErrorMsg(text)}
          />

          {/* Website Menu Visibility Controls */}
          <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display font-bold text-sm text-[#4975B9]">
                  Website Menu Visibility
                </h4>
                <p className="text-xs text-[#000000]/70">
                  Choose which items appear inside the slide-in navigation menu.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setFormSettings((prev) => ({
                    ...prev,
                    menuVisibility: { ...DEFAULT_MENU_VISIBILITY },
                  }))
                }
                className="text-xs font-semibold text-[#4975B9] hover:text-[#121B30] cursor-pointer"
              >
                Show All Menu Items
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {MENU_ITEMS.map((item) => {
                const visible =
                  formSettings.menuVisibility?.[item.key] ?? DEFAULT_MENU_VISIBILITY[item.key];
                return (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white border border-[#ACC0ED] cursor-pointer hover:border-[#4975B9]"
                  >
                    <span className="text-xs font-medium text-[#000000]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={visible}
                      onChange={() => handleToggleMenuVisibility(item.key)}
                      aria-label={`Show ${item.label} in menu`}
                      className="w-4 h-4 accent-[#4975B9] cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {isFormDirty && !saving && (
            <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded-xl px-3 py-1.5 inline-block">
              Unsaved Changes — click Save Website Settings to publish live.
            </p>
          )}
          {msg && <p className="text-xs font-semibold text-[#4975B9]">{msg}</p>}
          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="gd-glow-btn-royal px-6 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? (
              <BouncingDots size="xs" variant="white" label="Saving..." />
            ) : (
              <>
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>Save Website Settings</span>
              </>
            )}
          </button>
        </form>
      )}

      <AdminLogoCropModal
        open={Boolean(
          pendingPreview && pendingPreview.kind === 'asset' && pendingPreview.slot === 'brand'
        )}
        title={pendingPreview?.title || 'Crop Brand Logo'}
        subtitle="Crop, zoom, rotate, and inspect square & circle preview before saving Brand Logo."
        file={pendingPreview && 'file' in pendingPreview ? pendingPreview.file : null}
        previewUrl={
          pendingPreview && 'previewUrl' in pendingPreview ? pendingPreview.previewUrl : undefined
        }
        defaultMode="square"
        defaultCirclePreview
        uploading={Boolean(pendingPreview?.uploading)}
        progressPercent={pendingPreview && 'percent' in pendingPreview ? pendingPreview.percent : 0}
        error={pendingPreview?.error || null}
        confirmLabel="Confirm Crop"
        onCancel={closePreviewModal}
        onConfirm={(croppedFile) => handleConfirmPreviewModal(croppedFile)}
      />

      <AdminSavePreviewModal
        open={Boolean(
          pendingPreview && pendingPreview.kind === 'asset' && pendingPreview.slot === 'qr'
        )}
        title={pendingPreview?.title || 'Preview Photo'}
        subtitle={pendingPreview?.subtitle}
        file={pendingPreview && 'file' in pendingPreview ? pendingPreview.file : null}
        previewUrl={
          pendingPreview && 'previewUrl' in pendingPreview ? pendingPreview.previewUrl : undefined
        }
        isContain
        uploading={Boolean(pendingPreview?.uploading)}
        progressPercent={pendingPreview && 'percent' in pendingPreview ? pendingPreview.percent : 0}
        error={pendingPreview?.error || null}
        confirmLabel="Confirm & Save Live"
        onCancel={closePreviewModal}
        onConfirm={() => handleConfirmPreviewModal()}
      />

      <AdminDeleteConfirmModal
        open={Boolean(
          pendingDelete &&
            (pendingDelete.kind === 'brand-logo' || pendingDelete.kind === 'payment-qr')
        )}
        title={
          pendingDelete?.kind === 'brand-logo'
            ? 'Delete Brand Logo?'
            : 'Delete Payment QR Image?'
        }
        itemName={
          pendingDelete?.kind === 'brand-logo'
            ? 'Studio Brand Logo'
            : 'Checkout Payment QR Code'
        }
        itemTypeLabel={pendingDelete?.kind === 'brand-logo' ? 'Brand Logo' : 'Payment QR'}
        description={
          pendingDelete?.kind === 'brand-logo'
            ? 'This will remove the Brand Logo from Header, Footer, and Admin Console and purge unused Storage files.'
            : 'This will remove the Payment QR image from checkout and delete unused Storage files. UPI ID payments still work.'
        }
        imageUrl={pendingDelete?.imageUrl}
        deleting={deletingPending}
        onCancel={() => {
          if (!deletingPending) setPendingDelete(null);
        }}
        onConfirm={handleConfirmDeletePending}
      />
    </div>
  );
};
