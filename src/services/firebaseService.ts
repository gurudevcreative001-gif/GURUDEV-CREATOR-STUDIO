import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, storage } from '../lib/firebase';
import {
  evaluateAdminAuthorization,
  isValidAdminUid,
  type AdminAuthorizationResult,
  type AdminRegistryDocLike,
} from '../utils/adminAuth';
import { formatFirestoreUiError } from '../utils/firestoreUiError';
import {
  handleFirestoreError,
  logFirestoreError,
  OperationType,
} from '../lib/firestoreErrors';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_MENU_VISIBILITY,
  DEFAULT_SITE_SETTINGS,
  SEED_SERVICES,
} from '../data/seedCatalog';
import type {
  DemoGalleryItem,
  DesignLanguage,
  DynamicMenuItem,
  NotificationItem,
  OrderRecord,
  OrderStatus,
  OrderTrackingHistoryEntry,
  OrderTrackingRecord,
  OrderTrackingStage,
  PaymentMethodOption,
  PaymentVerificationStatus,
  PhoneOrderIndex,
  PhotoLockMap,
  PromotionalOffer,
  ServiceCategoryConfig,
  ServiceItem,
  ServiceLogoRecord,
  ServiceLogoTargetType,
  SiteSettings,
  WebsiteGalleryItem,
  WebsiteSectionPhotos,
  WebsiteSliderItem,
} from '../types/design';
import {
  normalizeCategoryConfigList,
  normalizeServiceRecord,
  PLATFORM_CATEGORY_IDS,
  resolveServiceCategoryId,
  type NormalizeCategoryOptions,
} from '../utils/categoryUtils';
import { normalizeDemoGalleryItem } from '../utils/demoGalleryUtils';
import {
  createStarterMenuPresets,
  normalizeDynamicMenuItem,
  sanitizeCustomIconUrl,
  sanitizeDynamicMenuUrl,
  sanitizeMenuItemId,
  sortDynamicMenuItems,
} from '../utils/dynamicMenuUtils';
import { normalizeLogoEditorSettings } from '../utils/logoEditorUtils';
import { normalizeMenuVisibility } from '../utils/menuConfig';
import {
  normalizeMediaBackupsMap,
  sanitizePersistedMediaUrl,
} from '../utils/permanentMediaUtils';
import {
  enforceLockedPhotosOnSettings,
  enforceLockedServicePhotos,
  formatPhotoLockedWarning,
  getLockedPhotoEntry,
  getLockedServicePhotoUrls,
  isPhotoLocked,
  normalizeLockedPhotosMap,
  offerBannerLockKey,
  serviceLogoLockKey,
  togglePhotoLockInMap,
} from '../utils/photoLockUtils';
import { OFFICIAL_OWNER_EMAIL, OFFICIAL_OWNER_NAME } from '../utils/profileUtils';
import {
  computeOrderIdKey,
  computePhoneKey,
  computeTrackingKey,
  formatMaskedIndianMobile,
  generateOrderId,
  getDeliveryStatusText,
  isValidOrderIdFormat,
  normalizeOrderStatus,
} from '../utils/orderUtils';
import {
  appendTrackingHistoryEntry,
  isValidTrackingStageValue,
  mapOrderStatusToStage,
  normalizeTrackingHistoryList,
  TRACKING_STAGE_MAP,
} from '../utils/orderTrackingTimeline';
import {
  calculateServicePricing,
  normalizeServiceDiscountFields,
} from '../utils/pricing';
import {
  normalizePromoOffer,
  sanitizePromoOfferId,
  sortPromoOffersNewestFirst,
} from '../utils/promoOfferUtils';
import {
  sanitizeServiceFeatures,
  sanitizeServicePhotosList,
  syncServicePhotosAndCover,
} from '../utils/serviceDetailsUtils';
import {
  buildServiceLogoFirestorePayload,
  normalizeServiceLogoRecord,
} from '../utils/serviceLogoUtils';
import { normalizeServicePackagesMap } from '../utils/servicePackages';
import { resolveWhatsAppCommunityUrl } from '../utils/whatsappConfig';


import { normalizeAiDesignTheme } from '../utils/aiDesignTheme';
import { normalizeCustomFontSettings } from '../utils/customFontUtils';
import {
  normalizeIconBackgroundSettings,
  normalizeOptionalIconBackgroundSettings,
} from '../utils/iconBackgroundUtils';
import {
  buildSiteSettingsFirestorePayload,
  normalizeGalleryImages,
  normalizeSectionPhotos,
  normalizeSliderImages,
  normalizeSplashScreenConfig,
} from './siteSettingsPayload';

export { normalizeGalleryImages, normalizeSectionPhotos, normalizeSliderImages, normalizeSplashScreenConfig };

const ORDER_DOC_ID_SAFE = () =>
  `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

function timestampToMs(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().getTime();
  }
  const parsed = Date.parse(String(ts));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function normalizeCategories(
  raw: unknown,
  options?: NormalizeCategoryOptions
): ServiceCategoryConfig[] {
  return normalizeCategoryConfigList(raw, options);
}

export function subscribeServices(
  onData: (services: ServiceItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'services';
  const q = query(collection(db, path));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(SEED_SERVICES.map((svc) => normalizeServiceRecord(svc)));
        return;
      }
      const list = snap.docs
        .map((d) => {
          const data = d.data() as ServiceItem;
          const raw: ServiceItem = { ...data, id: data.id || d.id };
          const preservedCatId = String(raw.categoryId || '').trim();
          const normalized = normalizeServiceRecord(raw);
          if (preservedCatId && preservedCatId !== normalized.categoryId) {
            return {
              ...normalized,
              categoryId: preservedCatId,
              category: String(raw.category || normalized.category),
            };
          }
          return normalized;
        })
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export function subscribeServicesByCategory(
  categoryId: string,
  categories: ServiceCategoryConfig[],
  onData: (services: ServiceItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanCategoryId = (categoryId || '').trim();
  if (!cleanCategoryId) {
    onData([]);
    return () => {};
  }
  const path = 'services';
  const q = query(collection(db, path), where('categoryId', '==', cleanCategoryId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as ServiceItem;
          return normalizeServiceRecord({ ...data, id: data.id || d.id }, undefined, categories);
        })
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export function subscribeNotifications(
  onData: (items: NotificationItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, path));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData([]);
        return;
      }
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<NotificationItem, 'id'>),
      }));
      list.sort((a, b) => {
        const timeA = a.createdAt
          ? timestampToMs(a.createdAt)
          : a.date
            ? new Date(a.date).getTime() || 0
            : 0;
        const timeB = b.createdAt
          ? timestampToMs(b.createdAt)
          : b.date
            ? new Date(b.date).getTime() || 0
            : 0;
        return timeB - timeA;
      });
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function upsertNotification(item: Partial<NotificationItem>): Promise<string> {
  const path = 'notifications';
  const id = item.id && item.id.trim() ? item.id : `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const docRef = doc(db, path, id);
  const payload: Record<string, unknown> = {
    id,
    title: item.title?.trim() || 'Announcement',
    message: item.message?.trim() || '',
    date: item.date || new Date().toISOString().slice(0, 10),
    enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
    createdAt: isFirestoreTimestampLike(item.createdAt) ? item.createdAt : serverTimestamp(),
  };
  try {
    await ensureFreshAdminAuthToken();
    await setDoc(docRef, payload, { merge: true });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function deleteNotification(id: string): Promise<void> {
  const path = `notifications/${id}`;
  try {
    await ensureFreshAdminAuthToken();
    const docRef = doc(db, 'notifications', id);
    const batch = writeBatch(db);
    batch.delete(docRef);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export function subscribeDemoGallery(
  onData: (items: DemoGalleryItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'demo_gallery';
  const q = query(collection(db, path));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData([]);
        return;
      }
      const list = snap.docs
        .map((d, idx) =>
          normalizeDemoGalleryItem(
            { id: d.id, ...(d.data() as Partial<DemoGalleryItem>) },
            idx
          )
        )
        .filter((item): item is DemoGalleryItem => item !== null)
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function upsertDemoGalleryItem(
  item: Partial<DemoGalleryItem> & { mediaUrl: string; title: string }
): Promise<string> {
  const path = 'demo_gallery';
  const id =
    item.id && /^[a-zA-Z0-9_-]+$/.test(item.id.trim())
      ? item.id.trim().slice(0, 64)
      : `demo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const clean = normalizeDemoGalleryItem({ ...item, id });
  if (!clean) {
    throw new Error('Valid media URL is required for demo gallery.');
  }

  const payload = {
    id: clean.id,
    mediaType: clean.mediaType,
    mediaUrl: clean.mediaUrl,
    thumbnailUrl: clean.thumbnailUrl || '',
    title: clean.title,
    description: clean.description || '',
    category: clean.category || 'Portfolio',
    enabled: clean.enabled !== false,
    displayOrder: Math.max(0, Math.min(10000, Number(clean.displayOrder) || 1)),
    createdAt: isFirestoreTimestampLike(item.createdAt) ? item.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await ensureFreshAdminAuthToken();
    await setDoc(doc(db, path, clean.id), payload);
    return clean.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${clean.id}`);
    throw error;
  }
}

export async function deleteDemoGalleryItem(id: string): Promise<void> {
  const path = `demo_gallery/${id}`;
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'demo_gallery', id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function reorderDemoGalleryItems(items: DemoGalleryItem[]): Promise<void> {
  const path = 'demo_gallery';
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    items.forEach((item, idx) => {
      const nextOrder = idx + 1;
      batch.update(doc(db, path, item.id), {
        displayOrder: nextOrder,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export function subscribeMenuItems(
  onData: (items: DynamicMenuItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'menu_items';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData([]);
        return;
      }
      const list = snap.docs
        .map((d, idx) =>
          normalizeDynamicMenuItem(
            { id: d.id, ...(d.data() as Partial<DynamicMenuItem>) },
            idx
          )
        )
        .filter((item): item is DynamicMenuItem => item !== null);
      onData(sortDynamicMenuItems(list));
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function upsertDynamicMenuItem(
  item: Partial<DynamicMenuItem> & { title: string; url: string }
): Promise<string> {
  const path = 'menu_items';
  const id = sanitizeMenuItemId(item.id);
  const linkType = item.linkType || 'custom';
  const safeUrl = sanitizeDynamicMenuUrl(item.url, linkType);
  if (!safeUrl) {
    throw new Error('Please enter a valid link or website URL.');
  }
  const clean = normalizeDynamicMenuItem({ ...item, id, url: safeUrl });
  if (!clean) {
    throw new Error('Valid Menu Item Name and URL are required.');
  }

  const payload = {
    id: clean.id,
    title: clean.title,
    subtitle: clean.subtitle || '',
    linkType: clean.linkType,
    url: clean.url,
    iconType: clean.iconType,
    iconKey: clean.iconKey,
    customIconUrl: clean.iconType === 'custom' ? sanitizeCustomIconUrl(clean.customIconUrl) : '',
    enabled: clean.enabled !== false,
    displayOrder: Math.max(0, Math.min(10000, Number(clean.displayOrder) || 1)),
    openInNewTab: clean.openInNewTab !== false,
    createdAt: isFirestoreTimestampLike(item.createdAt) ? item.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await ensureFreshAdminAuthToken();
    const docRef = doc(db, path, clean.id);
    await setDoc(docRef, payload);
    const confirmed = await getDocFromServer(docRef);
    if (!confirmed.exists()) {
      throw new Error(`Menu item "${clean.title}" could not be confirmed after save.`);
    }
    return clean.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${clean.id}`);
    throw error;
  }
}

export async function deleteDynamicMenuItem(id: string): Promise<void> {
  const cleanId = sanitizeMenuItemId(id);
  const path = `menu_items/${cleanId}`;
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'menu_items', cleanId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function reorderDynamicMenuItems(items: DynamicMenuItem[]): Promise<void> {
  const path = 'menu_items';
  if (!items || items.length === 0) return;
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    items.forEach((item, idx) => {
      batch.update(doc(db, path, item.id), {
        displayOrder: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export function subscribePromoOffers(
  onData: (offers: PromotionalOffer[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'promo_offers';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData([]);
        return;
      }
      const list = snap.docs.map((d) =>
        normalizePromoOffer({ ...(d.data() as Partial<PromotionalOffer>), id: d.id }, d.id)
      );
      onData(sortPromoOffersNewestFirst(list));
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function upsertPromoOffer(
  offer: Partial<PromotionalOffer> & { title: string }
): Promise<string> {
  const path = 'promo_offers';
  const id = sanitizePromoOfferId(offer.id);
  const clean = normalizePromoOffer({ ...offer, id }, id);
  if (!clean.title.trim()) {
    throw new Error('Offer Title is required.');
  }

  try {
    await ensureFreshAdminAuthToken();
    const docRef = doc(db, path, clean.id);
    let resolvedCreatedAt: unknown = isFirestoreTimestampLike(offer.createdAt)
      ? offer.createdAt
      : null;

    if (!resolvedCreatedAt && offer.id) {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingCreatedAt = existingSnap.data()?.createdAt;
        if (isFirestoreTimestampLike(existingCreatedAt)) {
          resolvedCreatedAt = existingCreatedAt;
        }
      }
    }

    const lockedPhotos = await fetchCurrentLockedPhotos();
    const lockedBanner = getLockedPhotoEntry(lockedPhotos, offerBannerLockKey(clean.id));
    const resolvedBannerUrl = lockedBanner ? lockedBanner.url : clean.bannerUrl;

    const payload = {
      id: clean.id,
      title: clean.title,
      description: clean.description,
      discountPercent: clean.discountPercent,
      discountAmount: clean.discountAmount,
      bannerUrl: resolvedBannerUrl,
      promoCode: clean.promoCode,
      startDate: clean.startDate,
      expiryDate: clean.expiryDate,
      enabled: clean.enabled !== false,
      createdAt: resolvedCreatedAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(docRef, payload);
    const confirmed = await getDocFromServer(docRef);
    if (!confirmed.exists()) {
      throw new Error(`Offer "${clean.title}" could not be confirmed after save.`);
    }
    return clean.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${clean.id}`);
    throw error;
  }
}

export async function deletePromoOffer(id: string): Promise<void> {
  const cleanId = sanitizePromoOfferId(id);
  const path = `promo_offers/${cleanId}`;
  try {
    await ensureFreshAdminAuthToken();
    const lockedPhotos = await fetchCurrentLockedPhotos();
    if (isPhotoLocked(lockedPhotos, offerBannerLockKey(cleanId))) {
      throw new Error(formatPhotoLockedWarning('Offer banner'));
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'promo_offers', cleanId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function seedStarterDynamicMenuItems(existingCount = 0): Promise<number> {
  const path = 'menu_items';
  const starters = createStarterMenuPresets(existingCount + 1);
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    for (const starter of starters) {
      batch.set(doc(db, path, starter.id), {
        ...starter,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return starters.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export function subscribeSiteSettings(
  onData: (settings: SiteSettings) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'settings/site';
  return onSnapshot(
    doc(db, 'settings', 'site'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SITE_SETTINGS);
        return;
      }
      const raw = snap.data() as Partial<SiteSettings>;
      onData({
        ...DEFAULT_SITE_SETTINGS,
        ...raw,
        ownerName: OFFICIAL_OWNER_NAME,
        ownerEmail: OFFICIAL_OWNER_EMAIL,
        ownerProfilePhotoUrl: sanitizePersistedMediaUrl(raw.ownerProfilePhotoUrl, 1000),
        logoUrl:
          typeof raw.logoUrl === 'string'
            ? sanitizePersistedMediaUrl(raw.logoUrl, 1000)
            : DEFAULT_SITE_SETTINGS.logoUrl,
        splashLogoUrl:
          typeof raw.splashLogoUrl === 'string'
            ? sanitizePersistedMediaUrl(raw.splashLogoUrl, 1000)
            : '',
        bannerImageUrl: sanitizePersistedMediaUrl(raw.bannerImageUrl, 1000),
        mediaBackups: normalizeMediaBackupsMap(raw.mediaBackups),
        lockedPhotos: normalizeLockedPhotosMap(raw.lockedPhotos),
        whatsappNumber:
          !raw.whatsappNumber || raw.whatsappNumber === '919876543210'
            ? DEFAULT_SITE_SETTINGS.whatsappNumber
            : raw.whatsappNumber,
        whatsappCommunityEnabled: raw.whatsappCommunityEnabled !== false,
        whatsappCommunityUrl: resolveWhatsAppCommunityUrl(raw.whatsappCommunityUrl),
        whatsappCommunityMarqueeText:
          typeof raw.whatsappCommunityMarqueeText === 'string' &&
          raw.whatsappCommunityMarqueeText.trim()
            ? raw.whatsappCommunityMarqueeText.trim().slice(0, 400)
            : DEFAULT_SITE_SETTINGS.whatsappCommunityMarqueeText,
        contactPhone:
          !raw.contactPhone || raw.contactPhone === '+91 98765 43210'
            ? DEFAULT_SITE_SETTINGS.contactPhone
            : raw.contactPhone,
        paymentQrUrl:
          typeof raw.paymentQrUrl === 'string'
            ? sanitizePersistedMediaUrl(raw.paymentQrUrl, 1000)
            : DEFAULT_SITE_SETTINGS.paymentQrUrl,
        razorpayEnabled:
          typeof raw.razorpayEnabled === 'boolean'
            ? raw.razorpayEnabled
            : DEFAULT_SITE_SETTINGS.razorpayEnabled,
        razorpayKeyId: typeof raw.razorpayKeyId === 'string' ? raw.razorpayKeyId : '',
        razorpayMerchantName:
          typeof raw.razorpayMerchantName === 'string' && raw.razorpayMerchantName.trim()
            ? raw.razorpayMerchantName
            : DEFAULT_SITE_SETTINGS.razorpayMerchantName,
        codEnabled:
          typeof raw.codEnabled === 'boolean'
            ? raw.codEnabled
            : Boolean(DEFAULT_SITE_SETTINGS.codEnabled ?? true),
        discountPercent: Number(raw.discountPercent) || 0,
        discountFlat: Number(raw.discountFlat) || 0,
        discountLabel: typeof raw.discountLabel === 'string' ? raw.discountLabel : '',
        discountStartDate: typeof raw.discountStartDate === 'string' ? raw.discountStartDate : '',
        discountEndDate: typeof raw.discountEndDate === 'string' ? raw.discountEndDate : '',
        sliderImages: normalizeSliderImages(raw.sliderImages),
        galleryImages: normalizeGalleryImages(raw.galleryImages),
        sectionPhotos: normalizeSectionPhotos(raw.sectionPhotos),
        categories: normalizeCategories(raw.categories, {
          allowLegacyVideoUpgrade: !raw.videoEditingSeeded,
        }),
        logoEditorSettings: normalizeLogoEditorSettings(raw.logoEditorSettings),
        servicePackages: normalizeServicePackagesMap(raw.servicePackages),
        videoEditingSeeded: Boolean(raw.videoEditingSeeded),
        defaultPricesSeeded: Boolean(raw.defaultPricesSeeded),
        splashScreenSettings: normalizeSplashScreenConfig(raw.splashScreenSettings),
        ...(normalizeOptionalIconBackgroundSettings(raw.iconBackgroundSettings)
          ? {
              iconBackgroundSettings: normalizeOptionalIconBackgroundSettings(
                raw.iconBackgroundSettings
              ),
            }
          : {}),
        menuVisibility: normalizeMenuVisibility(raw.menuVisibility, DEFAULT_MENU_VISIBILITY),
      });
    },
    (error) => {
      logFirestoreError(error, OperationType.GET, path);
      if (onError) onError(error);
    }
  );
}

export function subscribeAllOrders(
  onData: (orders: OrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const raw = d.data() as OrderRecord;
          return {
            ...raw,
            docId: d.id,
            status: normalizeOrderStatus(raw.status),
            maskedMobile: raw.maskedMobile || (raw.mobile ? formatMaskedIndianMobile(raw.mobile) : ''),
            serviceCategory: raw.serviceCategory || '',
            paymentStatus: raw.paymentStatus || 'PAYMENT VERIFICATION PENDING',
            paymentMethod: raw.paymentMethod || 'Scan & Pay QR',
            paymentReference: raw.paymentReference || '',
            paymentScreenshotUrl: raw.paymentScreenshotUrl || '',
            razorpayOrderId: raw.razorpayOrderId || '',
            razorpayPaymentId: raw.razorpayPaymentId || '',
            razorpaySignature: raw.razorpaySignature || '',
          };
        })
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
      onData(list);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

function isFirestoreTimestampLike(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  );
}

async function ensureFreshAdminAuthToken(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      `Missing or insufficient permissions: Sign in with the verified Admin account (${BOOTSTRAPPED_ADMIN_EMAIL}).`
    );
  }
  if (!currentUser.emailVerified) {
    await currentUser.reload().catch(() => undefined);
  }
  await currentUser.getIdToken(true);
}

export interface AdminSessionVerificationResult extends AdminAuthorizationResult {
  hasAdminDoc: boolean;
  settingsReadConfirmed: boolean;
  syncError?: string;
}

export async function checkIsAdmin(
  uid: string,
  email: string | null,
  emailVerified = false
): Promise<boolean> {
  if (!isValidAdminUid(uid) || !emailVerified || !email) {
    return false;
  }
  const cleanUid = uid.trim();
  let adminDoc: AdminRegistryDocLike | null = null;
  try {
    const snap = await getDocFromServer(doc(db, 'admins', cleanUid)).catch(() =>
      getDoc(doc(db, 'admins', cleanUid))
    );
    if (snap.exists()) {
      adminDoc = snap.data() as AdminRegistryDocLike;
    }
  } catch {
    adminDoc = null;
  }

  return evaluateAdminAuthorization({
    uid: cleanUid,
    email,
    emailVerified,
    adminDoc,
    bootstrappedOwnerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  }).authorized;
}

export async function verifyAndSyncAdminSession(
  user: User
): Promise<AdminSessionVerificationResult> {
  try {
    await user.reload().catch(() => undefined);
  } catch {
    // Keep existing user snapshot if reload fails transiently
  }

  let tokenClaims: Record<string, unknown> | null = null;
  try {
    const tokenResult = await user.getIdTokenResult(true);
    tokenClaims = tokenResult.claims as Record<string, unknown>;
  } catch (err) {
    const msg = formatFirestoreUiError(err, 'Failed to refresh Firebase Auth ID token.');
    return {
      authorized: false,
      reason: 'token-claim-mismatch',
      uid: user.uid || '',
      email: (user.email || '').trim().toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
      isBootstrappedOwner: false,
      hasValidAdminDoc: false,
      needsAdminDocSync: false,
      hasAdminDoc: false,
      settingsReadConfirmed: false,
      message: msg,
      syncError: msg,
    };
  }

  const cleanUid = (user.uid || '').trim();
  const adminRef = isValidAdminUid(cleanUid) ? doc(db, 'admins', cleanUid) : null;
  let existingAdminDoc: AdminRegistryDocLike | null = null;
  if (adminRef) {
    try {
      const snap = await getDocFromServer(adminRef).catch(() => getDoc(adminRef));
      if (snap.exists()) {
        existingAdminDoc = snap.data() as AdminRegistryDocLike;
      }
    } catch {
      existingAdminDoc = null;
    }
  }

  const authEval = evaluateAdminAuthorization({
    uid: cleanUid,
    email: user.email,
    emailVerified: user.emailVerified,
    tokenClaims,
    adminDoc: existingAdminDoc,
    bootstrappedOwnerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  });

  if (!authEval.authorized) {
    return {
      ...authEval,
      hasAdminDoc: authEval.hasValidAdminDoc,
      settingsReadConfirmed: false,
    };
  }

  let hasAdminDoc = authEval.hasValidAdminDoc;
  let syncError: string | undefined;

  if (adminRef && authEval.needsAdminDocSync) {
    try {
      const addedAtValue =
        existingAdminDoc && isFirestoreTimestampLike(existingAdminDoc.addedAt)
          ? existingAdminDoc.addedAt
          : serverTimestamp();
      await setDoc(adminRef, {
        uid: cleanUid,
        email: authEval.email,
        role: 'admin',
        active: true,
        emailVerified: true,
        addedAt: addedAtValue,
        updatedAt: serverTimestamp(),
      });
      const confirmedAdminSnap = await getDocFromServer(adminRef);
      hasAdminDoc = confirmedAdminSnap.exists();
    } catch (err) {
      syncError = formatFirestoreUiError(
        err,
        `Could not sync /admins/${cleanUid} role record.`
      );
    }
  }

  let settingsReadConfirmed = false;
  try {
    const siteSnap = await getDocFromServer(doc(db, 'settings', 'site'));
    settingsReadConfirmed = siteSnap.exists() || true;
  } catch (err) {
    if (!syncError) {
      syncError = formatFirestoreUiError(err, 'Could not verify settings/site access.');
    }
  }

  return {
    ...authEval,
    hasAdminDoc,
    settingsReadConfirmed,
    ...(syncError ? { syncError } : {}),
  };
}

export function uploadFileWithProgress(
  file: File,
  storagePath: string,
  onProgress: (percent: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const storageRef = ref(storage, storagePath);
    const isPublicAsset =
      storagePath.startsWith('public-assets/') || storagePath.startsWith('site-media/');
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
      ...(isPublicAsset ? { cacheControl: 'public,max-age=300,must-revalidate' } : {}),
    });

    let settled = false;
    let lastBytes = -1;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const clearStallTimer = () => {
      if (stallTimer !== null) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const resetStallTimer = (timeoutMs = 20000) => {
      clearStallTimer();
      stallTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          task.cancel();
        } catch {
          // Ignore cancel errors
        }
        reject(new Error('Firebase Storage upload connection timed out.'));
      }, timeoutMs);
    };

    resetStallTimer(25000);

    task.on(
      'state_changed',
      (snapshot) => {
        if (settled) return;
        if (snapshot.bytesTransferred !== lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          resetStallTimer();
        }
        const pct =
          snapshot.totalBytes > 0
            ? Math.min(99, Math.max(1, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)))
            : 1;
        onProgress(pct);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearStallTimer();
        reject(error);
      },
      async () => {
        if (settled) return;
        clearStallTimer();
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
            settled = true;
            onProgress(100);
            resolve(url);
            return;
          }
        } catch {
          // Retry once briefly if Storage metadata propagation lags
          try {
            await new Promise((r) => setTimeout(r, 450));
            const retryUrl = await getDownloadURL(task.snapshot.ref);
            if (retryUrl && (retryUrl.startsWith('https://') || retryUrl.startsWith('http://'))) {
              settled = true;
              onProgress(100);
              resolve(retryUrl);
              return;
            }
          } catch {
            if (storagePath.startsWith('order-uploads/')) {
              settled = true;
              onProgress(100);
              resolve(`storage://${task.snapshot.ref.fullPath}`);
              return;
            }
          }
        }

        if (storagePath.startsWith('order-uploads/')) {
          settled = true;
          onProgress(100);
          resolve(`storage://${task.snapshot.ref.fullPath}`);
          return;
        }

        settled = true;
        reject(new Error('Failed to retrieve public download URL from Firebase Storage.'));
      }
    );
  });
}

export async function resolveStorageUrl(urlOrPath: string): Promise<string> {
  if (!urlOrPath) return '';
  if (!urlOrPath.startsWith('storage://')) return urlOrPath;
  const fullPath = urlOrPath.slice('storage://'.length);
  return getDownloadURL(ref(storage, fullPath));
}

export interface CreateOrderPayload {
  orderId?: string;
  customerName: string;
  mobile: string;
  serviceId: string;
  serviceName: string;
  categoryId?: string;
  serviceCategory?: string;
  servicePrice: number;
  discountAmount: number;
  finalAmount: number;
  quantity?: number;
  startCount?: number;
  orderLink?: string;
  designSize: string;
  language: DesignLanguage;
  designText: string;
  requirements: string;
  specialInstructions: string;
  referencePhotos: string[];
  logoUrl: string;
  paymentMethod: PaymentMethodOption;
  paymentReference: string;
  paymentScreenshotUrl: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}

export async function submitCustomerOrder(
  payload: CreateOrderPayload
): Promise<{
  orderDocId: string;
  orderId: string;
  trackingKey: string;
  phoneKey: string;
  paymentStatus: PaymentVerificationStatus;
  orderStatus: OrderStatus;
}> {
  const orderId = (payload.orderId || generateOrderId()).trim().toUpperCase().slice(0, 32);
  const trackingKey = await computeTrackingKey(orderId, payload.mobile);
  const phoneKey = await computePhoneKey(payload.mobile);
  const maskedMobile = formatMaskedIndianMobile(payload.mobile);
  const orderDocId = ORDER_DOC_ID_SAFE();

  const isVerifiedRazorpay =
    payload.paymentMethod === 'Razorpay' &&
    Boolean(payload.razorpayOrderId?.trim()) &&
    Boolean(payload.razorpayPaymentId?.trim()) &&
    Boolean(payload.razorpaySignature?.trim());
  const isCodOrder = payload.paymentMethod === 'COD';

  const initialStatus: OrderStatus = isVerifiedRazorpay
    ? 'In Progress'
    : isCodOrder
      ? 'Confirmed'
      : 'Pending';
  const initialPaymentStatus: PaymentVerificationStatus = isVerifiedRazorpay
    ? 'PAYMENT VERIFIED'
    : isCodOrder
      ? 'Pending'
      : 'PAYMENT VERIFICATION PENDING';

  const servicePrice = Math.max(0, Math.min(1000000, Math.round(Number(payload.servicePrice) || 0)));
  const discountAmount = Math.max(
    0,
    Math.min(1000000, Math.round(Number(payload.discountAmount) || 0))
  );
  const finalAmount = Math.max(0, Math.min(1000000, Math.round(Number(payload.finalAmount) || 0)));
  const quantity =
    typeof payload.quantity === 'number' && Number.isFinite(payload.quantity) && payload.quantity >= 1
      ? Math.min(1000000, Math.round(payload.quantity))
      : 1;
  const startCount =
    typeof payload.startCount === 'number' && Number.isFinite(payload.startCount) && payload.startCount >= 0
      ? Math.min(100000000, Math.round(payload.startCount))
      : 0;
  const cleanOrderLink = (payload.orderLink || '').trim().slice(0, 1000);
  const cleanCategoryId = (payload.categoryId || '').trim().slice(0, 80);
  const cleanCategory = (payload.serviceCategory || 'Design Service').trim().slice(0, 80) || 'Design Service';
  const orderIdKey = await computeOrderIdKey(orderId);

  const initialStage: OrderTrackingStage = isVerifiedRazorpay
    ? 'processing_started'
    : 'order_confirmed';
  const initialHistory: OrderTrackingHistoryEntry[] = appendTrackingHistoryEntry([], {
    stage: initialStage,
    status: initialStatus,
    message: isVerifiedRazorpay
      ? 'ઓનલાઇન પેમેન્ટ વેરિફાય થયું — ઓર્ડર પર પ્રક્રિયા શરૂ થઈ ગઈ છે.'
      : isCodOrder
        ? 'COD ઓર્ડરની ખાતરી થઈ ગઈ છે.'
        : 'તમારો ઓર્ડર અમને મળી ગયો છે (પેમેન્ટ વેરિફિકેશન બાકી).',
  });

  const orderData: Record<string, unknown> = {
    orderId,
    trackingKey,
    phoneKey,
    orderIdKey,
    customerName: payload.customerName.trim().slice(0, 100),
    mobile: payload.mobile.trim().slice(0, 20),
    maskedMobile,
    serviceId: payload.serviceId.trim().slice(0, 128),
    serviceName: payload.serviceName.trim().slice(0, 120),
    ...(cleanCategoryId ? { categoryId: cleanCategoryId } : {}),
    serviceCategory: cleanCategory,
    servicePrice,
    discountAmount,
    finalAmount,
    quantity,
    startCount,
    ...(cleanOrderLink ? { orderLink: cleanOrderLink } : {}),
    designSize: payload.designSize.trim().slice(0, 100),
    language: payload.language,
    designText: payload.designText.trim().slice(0, 2000),
    requirements: payload.requirements.trim().slice(0, 3000),
    specialInstructions: payload.specialInstructions.trim().slice(0, 1500),
    referencePhotos: payload.referencePhotos.slice(0, 10).map((u) => u.slice(0, 1000)),
    logoUrl: payload.logoUrl.trim().slice(0, 1000),
    paymentMethod: payload.paymentMethod,
    paymentReference: isCodOrder
      ? ''
      : (isVerifiedRazorpay ? payload.razorpayPaymentId || '' : payload.paymentReference)
          .trim()
          .slice(0, 80),
    paymentScreenshotUrl: isCodOrder ? '' : payload.paymentScreenshotUrl.trim().slice(0, 1000),
    paymentStatus: initialPaymentStatus,
    status: initialStatus,
    trackingStage: initialStage,
    trackingHistory: initialHistory,
    adminNotes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (isVerifiedRazorpay) {
    orderData.razorpayOrderId = payload.razorpayOrderId!.trim().slice(0, 80);
    orderData.razorpayPaymentId = payload.razorpayPaymentId!.trim().slice(0, 80);
    orderData.razorpaySignature = payload.razorpaySignature!.trim().slice(0, 128);
  }

  // Sanitized tracking doc — excludes raw mobile, UTR/payment screenshot, and Razorpay secrets
  const trackingData = {
    orderId,
    phoneKey,
    customerName: orderData.customerName,
    maskedMobile,
    serviceName: orderData.serviceName,
    ...(cleanCategoryId ? { categoryId: cleanCategoryId } : {}),
    serviceCategory: cleanCategory,
    servicePrice,
    discountAmount,
    finalAmount,
    quantity,
    startCount,
    ...(cleanOrderLink ? { orderLink: cleanOrderLink } : {}),
    designSize: orderData.designSize,
    language: orderData.language,
    requirements: orderData.requirements,
    referencePhotos: orderData.referencePhotos,
    paymentMethod: payload.paymentMethod,
    paymentStatus: initialPaymentStatus,
    status: initialStatus,
    trackingStage: initialStage,
    trackingHistory: initialHistory,
    deliveryStatus: getDeliveryStatusText(initialStatus),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const phoneIndexRef = doc(db, 'phone_indexes', phoneKey);
    const orderIdIndexRef = doc(db, 'order_id_indexes', orderIdKey);
    const existingPhoneSnap = await getDoc(phoneIndexRef);
    const existingKeys = existingPhoneSnap.exists()
      ? ((existingPhoneSnap.data() as PhoneOrderIndex).trackingKeys || [])
      : [];
    const nextTrackingKeys = existingKeys.includes(trackingKey)
      ? existingKeys.slice(0, 50)
      : [...existingKeys.slice(-49), trackingKey];

    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', orderDocId), orderData);
    batch.set(doc(db, 'order_tracking', trackingKey), trackingData);
    batch.set(orderIdIndexRef, {
      orderIdKey,
      trackingKey,
      updatedAt: serverTimestamp(),
    });
    if (existingPhoneSnap.exists()) {
      batch.update(phoneIndexRef, {
        phoneKey,
        trackingKeys: nextTrackingKeys,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(phoneIndexRef, {
        phoneKey,
        trackingKeys: [trackingKey],
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      orderDocId,
      orderId,
      trackingKey,
      phoneKey,
      paymentStatus: initialPaymentStatus,
      orderStatus: initialStatus,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderDocId}`);
  }
}

export async function trackCustomerOrder(
  orderId: string,
  mobile: string
): Promise<OrderTrackingRecord | null> {
  const trackingKey = await computeTrackingKey(orderId, mobile);
  const path = `order_tracking/${trackingKey}`;
  try {
    const snap = await getDoc(doc(db, 'order_tracking', trackingKey));
    if (!snap.exists()) return null;
    const raw = snap.data() as OrderTrackingRecord;
    const normalizedStatus = normalizeOrderStatus(raw.status);
    return {
      orderId: raw.orderId,
      phoneKey: raw.phoneKey,
      customerName: raw.customerName,
      maskedMobile: raw.maskedMobile,
      serviceName: raw.serviceName,
      categoryId: raw.categoryId || '',
      serviceCategory: raw.serviceCategory,
      servicePrice: raw.servicePrice,
      discountAmount: raw.discountAmount,
      finalAmount: raw.finalAmount,
      ...(typeof raw.quantity === 'number' ? { quantity: raw.quantity } : {}),
      ...(typeof raw.startCount === 'number' ? { startCount: raw.startCount } : {}),
      ...(typeof raw.orderLink === 'string' && raw.orderLink ? { orderLink: raw.orderLink } : {}),
      designSize: raw.designSize,
      language: raw.language,
      requirements: raw.requirements,
      referencePhotos: Array.isArray(raw.referencePhotos)
        ? raw.referencePhotos.filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, 10)
        : [],
      ...(raw.paymentMethod ? { paymentMethod: raw.paymentMethod } : {}),
      paymentStatus:
        raw.paymentStatus ||
        (raw.paymentMethod === 'COD' ? 'Pending' : 'PAYMENT VERIFICATION PENDING'),
      status: normalizedStatus,
      ...(isValidTrackingStageValue(raw.trackingStage) ? { trackingStage: raw.trackingStage } : {}),
      trackingHistory: normalizeTrackingHistoryList(raw.trackingHistory),
      deliveryStatus: raw.deliveryStatus || getDeliveryStatusText(normalizedStatus),
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Real-time listener for all sanitized orders matching a hashed WhatsApp mobile index.
 * Automatically updates live whenever Admin changes order or payment status.
 */
export function subscribeOrdersByPhoneKey(
  phoneKey: string,
  onData: (orders: OrderTrackingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const indexRef = doc(db, 'phone_indexes', phoneKey);
  const trackingListeners = new Map<string, Unsubscribe>();
  const recordMap = new Map<string, OrderTrackingRecord>();
  const pendingInitialKeys = new Set<string>();
  let hasCompletedInitialHydration = false;

  const emitSorted = () => {
    const sorted = Array.from(recordMap.values()).sort(
      (a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
    );
    onData(sorted);
  };

  const unsubIndex = onSnapshot(
    indexRef,
    (indexSnap) => {
      if (!indexSnap.exists()) {
        for (const unsub of trackingListeners.values()) unsub();
        trackingListeners.clear();
        recordMap.clear();
        pendingInitialKeys.clear();
        hasCompletedInitialHydration = true;
        onData([]);
        return;
      }

      const data = indexSnap.data() as Partial<PhoneOrderIndex>;
      const keys = Array.isArray(data.trackingKeys)
        ? data.trackingKeys.filter((k): k is string => typeof k === 'string' && /^[a-f0-9]{64}$/.test(k))
        : [];

      const activeKeySet = new Set(keys);
      let removedAny = false;

      for (const [oldKey, unsub] of trackingListeners.entries()) {
        if (!activeKeySet.has(oldKey)) {
          unsub();
          trackingListeners.delete(oldKey);
          recordMap.delete(oldKey);
          pendingInitialKeys.delete(oldKey);
          removedAny = true;
        }
      }

      if (keys.length === 0) {
        hasCompletedInitialHydration = true;
        onData([]);
        return;
      }

      for (const tk of keys) {
        if (trackingListeners.has(tk)) continue;
        if (!hasCompletedInitialHydration) {
          pendingInitialKeys.add(tk);
        }
        const unsubTrack = onSnapshot(
          doc(db, 'order_tracking', tk),
          (trackSnap) => {
            if (!trackSnap.exists()) {
              recordMap.delete(tk);
            } else {
              const raw = trackSnap.data() as OrderTrackingRecord;
              const normalizedStatus = normalizeOrderStatus(raw.status);
              recordMap.set(tk, {
                orderId: raw.orderId,
                phoneKey: raw.phoneKey,
                customerName: raw.customerName,
                maskedMobile: raw.maskedMobile,
                serviceName: raw.serviceName,
                categoryId: raw.categoryId || '',
                serviceCategory: raw.serviceCategory,
                servicePrice: raw.servicePrice,
                discountAmount: raw.discountAmount,
                finalAmount: raw.finalAmount,
                ...(typeof raw.quantity === 'number' ? { quantity: raw.quantity } : {}),
                ...(typeof raw.startCount === 'number' ? { startCount: raw.startCount } : {}),
                ...(typeof raw.orderLink === 'string' && raw.orderLink ? { orderLink: raw.orderLink } : {}),
                designSize: raw.designSize,
                language: raw.language,
                requirements: raw.requirements,
                referencePhotos: Array.isArray(raw.referencePhotos)
                  ? raw.referencePhotos.filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, 10)
                  : [],
                ...(raw.paymentMethod ? { paymentMethod: raw.paymentMethod } : {}),
                paymentStatus:
                  raw.paymentStatus ||
                  (raw.paymentMethod === 'COD' ? 'Pending' : 'PAYMENT VERIFICATION PENDING'),
                status: normalizedStatus,
                ...(isValidTrackingStageValue(raw.trackingStage) ? { trackingStage: raw.trackingStage } : {}),
                trackingHistory: normalizeTrackingHistoryList(raw.trackingHistory),
                deliveryStatus: raw.deliveryStatus || getDeliveryStatusText(normalizedStatus),
                createdAt: raw.createdAt,
                updatedAt: raw.updatedAt,
              });
            }
            pendingInitialKeys.delete(tk);
            if (!hasCompletedInitialHydration) {
              if (pendingInitialKeys.size === 0) {
                hasCompletedInitialHydration = true;
                emitSorted();
              }
            } else {
              emitSorted();
            }
          },
          (err) => {
            pendingInitialKeys.delete(tk);
            if (!hasCompletedInitialHydration && pendingInitialKeys.size === 0) {
              hasCompletedInitialHydration = true;
              emitSorted();
            }
            if (onError) onError(err);
          }
        );
        trackingListeners.set(tk, unsubTrack);
      }
      if (hasCompletedInitialHydration && removedAny) {
        emitSorted();
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );

  return () => {
    unsubIndex();
    for (const unsub of trackingListeners.values()) unsub();
    trackingListeners.clear();
    recordMap.clear();
    pendingInitialKeys.clear();
  };
}

/**
 * Resolves a unique Order ID (e.g. GD-261127-4829) to its internal sanitized tracking key.
 * First queries the server proxy (which handles rate limiting & hashing),
 * falling back to direct Firestore /order_id_indexes/{orderIdKey} lookup.
 */
export async function resolveTrackingKeyByOrderId(orderId: string): Promise<string | null> {
  const trimmed = (orderId || '').trim();
  if (!isValidOrderIdFormat(trimmed)) return null;

  let serverOrderIdKey: string | null = null;

  // 1. Try server-side rate-limited proxy endpoint
  try {
    const resp = await fetch('/api/orders/lookup-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: trimmed }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && typeof data.trackingKey === 'string' && /^[a-f0-9]{64}$/.test(data.trackingKey)) {
        return data.trackingKey;
      }
      if (data && typeof data.orderIdKey === 'string' && /^[a-f0-9]{64}$/.test(data.orderIdKey)) {
        serverOrderIdKey = data.orderIdKey;
      }
    }
  } catch {
    // Fall through to direct Firestore lookup
  }

  // 2. Direct client-side Firestore read using server-resolved or local orderIdKey
  try {
    const orderIdKey = serverOrderIdKey || (await computeOrderIdKey(trimmed));
    const snap = await getDoc(doc(db, 'order_id_indexes', orderIdKey));
    if (snap.exists()) {
      const data = snap.data();
      if (data && typeof data.trackingKey === 'string' && /^[a-f0-9]{64}$/.test(data.trackingKey)) {
        return data.trackingKey;
      }
    }
  } catch (err) {
    console.warn('Failed to resolve trackingKey directly by orderIdKey:', err);
  }

  return null;
}

/**
 * Real-time listener for one or more sanitized orders using their tracking keys.
 * Listens to each order's /order_tracking/{trackingKey} document using onSnapshot,
 * updating automatically and immediately whenever Admin updates order status or notes.
 */
export function subscribeOrdersByTrackingKeys(
  trackingKeys: string[],
  onData: (orders: OrderTrackingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const validKeys = Array.from(
    new Set(
      (trackingKeys || []).filter(
        (k): k is string => typeof k === 'string' && /^[a-f0-9]{64}$/.test(k)
      )
    )
  );

  if (validKeys.length === 0) {
    onData([]);
    return () => {};
  }

  const listeners = new Map<string, Unsubscribe>();
  const recordMap = new Map<string, OrderTrackingRecord>();
  let isMounted = true;

  const emitSorted = () => {
    if (!isMounted) return;
    const sorted = Array.from(recordMap.values()).sort(
      (a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
    );
    onData(sorted);
  };

  for (const tk of validKeys) {
    const unsub = onSnapshot(
      doc(db, 'order_tracking', tk),
      (snap) => {
        if (!snap.exists()) {
          recordMap.delete(tk);
        } else {
          const raw = snap.data() as OrderTrackingRecord;
          const normalizedStatus = normalizeOrderStatus(raw.status);
          recordMap.set(tk, {
            orderId: raw.orderId,
            phoneKey: raw.phoneKey,
            customerName: raw.customerName,
            maskedMobile: raw.maskedMobile,
            serviceName: raw.serviceName,
            categoryId: raw.categoryId || '',
            serviceCategory: raw.serviceCategory,
            servicePrice: raw.servicePrice,
            discountAmount: raw.discountAmount,
            finalAmount: raw.finalAmount,
            ...(typeof raw.quantity === 'number' ? { quantity: raw.quantity } : {}),
            ...(typeof raw.startCount === 'number' ? { startCount: raw.startCount } : {}),
            ...(typeof raw.orderLink === 'string' && raw.orderLink ? { orderLink: raw.orderLink } : {}),
            designSize: raw.designSize,
            language: raw.language,
            requirements: raw.requirements,
            referencePhotos: Array.isArray(raw.referencePhotos)
              ? raw.referencePhotos.filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, 10)
              : [],
            ...(raw.paymentMethod ? { paymentMethod: raw.paymentMethod } : {}),
            paymentStatus:
              raw.paymentStatus ||
              (raw.paymentMethod === 'COD' ? 'Pending' : 'PAYMENT VERIFICATION PENDING'),
            status: normalizedStatus,
            ...(isValidTrackingStageValue(raw.trackingStage) ? { trackingStage: raw.trackingStage } : {}),
            trackingHistory: normalizeTrackingHistoryList(raw.trackingHistory),
            deliveryStatus: raw.deliveryStatus || getDeliveryStatusText(normalizedStatus),
            createdAt: raw.createdAt,
            updatedAt: raw.updatedAt,
          });
        }
        emitSorted();
      },
      (err) => {
        if (onError) onError(err);
      }
    );
    listeners.set(tk, unsub);
  }

  return () => {
    isMounted = false;
    for (const unsub of listeners.values()) unsub();
    listeners.clear();
    recordMap.clear();
  };
}

/**
 * Admin-only backfill ensuring both phone_indexes and order_id_indexes exist
 * for all orders in the system.
 */
export async function syncTrackingIndexesForAdmin(orders: OrderRecord[]): Promise<void> {
  const phoneGrouped = new Map<string, string[]>();

  for (const order of orders) {
    // 1. Phone index backfill
    if (order.mobile && order.trackingKey) {
      const pk = await computePhoneKey(order.mobile);
      const list = phoneGrouped.get(pk) || [];
      if (!list.includes(order.trackingKey)) {
        list.push(order.trackingKey);
      }
      phoneGrouped.set(pk, list);
    }

    // 2. Order ID index backfill
    if (order.orderId && order.trackingKey && isValidOrderIdFormat(order.orderId)) {
      try {
        const orderIdKey = await computeOrderIdKey(order.orderId);
        const orderIdRef = doc(db, 'order_id_indexes', orderIdKey);
        const snap = await getDoc(orderIdRef);
        if (!snap.exists()) {
          await setDoc(orderIdRef, {
            orderIdKey,
            trackingKey: order.trackingKey,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking backfill
      }
    }
  }

  for (const [pk, trackingKeys] of phoneGrouped.entries()) {
    try {
      const refDoc = doc(db, 'phone_indexes', pk);
      const snap = await getDoc(refDoc);
      const existing = snap.exists()
        ? ((snap.data() as PhoneOrderIndex).trackingKeys || [])
        : [];
      const merged = Array.from(new Set([...existing, ...trackingKeys])).slice(0, 100);
      if (!snap.exists() || merged.length !== existing.length) {
        await setDoc(refDoc, {
          phoneKey: pk,
          trackingKeys: merged,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking background backfill
    }
  }
}

/** Backwards-compatible alias */
export const syncPhoneIndexesForAdmin = syncTrackingIndexesForAdmin;

export interface AdminOrderUpdateInput {
  orderId?: string;
  customerName?: string;
  mobile?: string;
  previousMobile?: string;
  serviceName?: string;
  categoryId?: string;
  serviceCategory?: string;
  servicePrice?: number;
  discountAmount?: number;
  finalAmount?: number;
  quantity?: number;
  startCount?: number;
  orderLink?: string;
  designSize?: string;
  language?: DesignLanguage;
  requirements?: string;
  referencePhotos?: string[];
  status: OrderStatus;
  trackingStage?: OrderTrackingStage;
  trackingMessage?: string;
  trackingTimestamp?: string;
  deliveryStatus?: string;
  paymentStatus?: PaymentVerificationStatus;
  adminNotes: string;
}

export async function updateOrderDetailsByAdmin(
  orderDocId: string,
  trackingKey: string,
  updates: AdminOrderUpdateInput
): Promise<{
  status: OrderStatus;
  trackingStage: OrderTrackingStage;
  trackingHistory: OrderTrackingHistoryEntry[];
  deliveryStatus: string;
  maskedMobile?: string;
  phoneKey?: string;
}> {
  const path = `orders/${orderDocId}`;
  const cleanStatus = normalizeOrderStatus(updates.status);
  const cleanDeliveryStatus =
    (updates.deliveryStatus || '').trim().slice(0, 120) || getDeliveryStatusText(cleanStatus);

  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    const orderPatch: Record<string, unknown> = {
      status: cleanStatus,
      adminNotes: updates.adminNotes.slice(0, 2000),
      updatedAt: serverTimestamp(),
    };
    const trackingPatch: Record<string, unknown> = {
      status: cleanStatus,
      deliveryStatus: cleanDeliveryStatus,
      updatedAt: serverTimestamp(),
    };

    if (updates.paymentStatus) {
      orderPatch.paymentStatus = updates.paymentStatus;
      trackingPatch.paymentStatus = updates.paymentStatus;
    }

    if (typeof updates.customerName === 'string' && updates.customerName.trim().length >= 2) {
      const cleanName = updates.customerName.trim().slice(0, 100);
      orderPatch.customerName = cleanName;
      trackingPatch.customerName = cleanName;
    }

    if (typeof updates.serviceName === 'string' && updates.serviceName.trim().length >= 1) {
      const cleanSvc = updates.serviceName.trim().slice(0, 120);
      orderPatch.serviceName = cleanSvc;
      trackingPatch.serviceName = cleanSvc;
    }

    if (typeof updates.categoryId === 'string' && updates.categoryId.trim().length >= 1) {
      const cleanCatId = updates.categoryId.trim().slice(0, 80);
      orderPatch.categoryId = cleanCatId;
      trackingPatch.categoryId = cleanCatId;
    }

    if (typeof updates.serviceCategory === 'string' && updates.serviceCategory.trim().length >= 1) {
      const cleanCat = updates.serviceCategory.trim().slice(0, 80);
      orderPatch.serviceCategory = cleanCat;
      trackingPatch.serviceCategory = cleanCat;
    }

    if (typeof updates.servicePrice === 'number' && Number.isFinite(updates.servicePrice)) {
      const cleanPrice = Math.max(0, Math.min(1000000, Math.round(updates.servicePrice)));
      orderPatch.servicePrice = cleanPrice;
      trackingPatch.servicePrice = cleanPrice;
    }

    if (typeof updates.discountAmount === 'number' && Number.isFinite(updates.discountAmount)) {
      const cleanDiscount = Math.max(0, Math.min(1000000, Math.round(updates.discountAmount)));
      orderPatch.discountAmount = cleanDiscount;
      trackingPatch.discountAmount = cleanDiscount;
    }

    if (typeof updates.finalAmount === 'number' && Number.isFinite(updates.finalAmount)) {
      const cleanFinal = Math.max(0, Math.min(1000000, Math.round(updates.finalAmount)));
      orderPatch.finalAmount = cleanFinal;
      trackingPatch.finalAmount = cleanFinal;
    }

    if (typeof updates.quantity === 'number' && Number.isFinite(updates.quantity)) {
      const cleanQuantity = Math.max(1, Math.min(1000000, Math.round(updates.quantity)));
      orderPatch.quantity = cleanQuantity;
      trackingPatch.quantity = cleanQuantity;
    }

    if (typeof updates.startCount === 'number' && Number.isFinite(updates.startCount)) {
      const cleanStartCount = Math.max(0, Math.min(100000000, Math.round(updates.startCount)));
      orderPatch.startCount = cleanStartCount;
      trackingPatch.startCount = cleanStartCount;
    }

    if (typeof updates.orderLink === 'string') {
      const cleanLink = updates.orderLink.trim().slice(0, 1000);
      orderPatch.orderLink = cleanLink;
      trackingPatch.orderLink = cleanLink;
    }

    if (typeof updates.designSize === 'string' && updates.designSize.trim().length >= 1) {
      const cleanSize = updates.designSize.trim().slice(0, 100);
      orderPatch.designSize = cleanSize;
      trackingPatch.designSize = cleanSize;
    }

    if (updates.language && ['Gujarati', 'Hindi', 'English'].includes(updates.language)) {
      orderPatch.language = updates.language;
      trackingPatch.language = updates.language;
    }

    if (typeof updates.requirements === 'string' && updates.requirements.trim().length >= 1) {
      const cleanReq = updates.requirements.trim().slice(0, 3000);
      orderPatch.requirements = cleanReq;
      trackingPatch.requirements = cleanReq;
    }

    if (Array.isArray(updates.referencePhotos)) {
      const cleanMedia = updates.referencePhotos
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim().slice(0, 1000))
        .slice(0, 10);
      orderPatch.referencePhotos = cleanMedia;
      trackingPatch.referencePhotos = cleanMedia;
    }

    let nextMaskedMobile: string | undefined;
    let nextPhoneKey: string | undefined;

    if (typeof updates.mobile === 'string' && updates.mobile.trim().length >= 10) {
      const cleanMobile = updates.mobile.trim().slice(0, 20);
      nextMaskedMobile = formatMaskedIndianMobile(cleanMobile);
      nextPhoneKey = await computePhoneKey(cleanMobile);
      orderPatch.mobile = cleanMobile;
      orderPatch.maskedMobile = nextMaskedMobile;
      orderPatch.phoneKey = nextPhoneKey;
      trackingPatch.maskedMobile = nextMaskedMobile;
      trackingPatch.phoneKey = nextPhoneKey;

      const prevPhoneKey = updates.previousMobile
        ? await computePhoneKey(updates.previousMobile)
        : '';

      if (prevPhoneKey && prevPhoneKey !== nextPhoneKey) {
        const oldIdxRef = doc(db, 'phone_indexes', prevPhoneKey);
        const oldIdxSnap = await getDoc(oldIdxRef);
        if (oldIdxSnap.exists()) {
          const oldKeys = ((oldIdxSnap.data() as PhoneOrderIndex).trackingKeys || []).filter(
            (k) => k !== trackingKey
          );
          batch.set(oldIdxRef, {
            phoneKey: prevPhoneKey,
            trackingKeys: oldKeys,
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (!prevPhoneKey || prevPhoneKey !== nextPhoneKey) {
        const newIdxRef = doc(db, 'phone_indexes', nextPhoneKey);
        const newIdxSnap = await getDoc(newIdxRef);
        const existingKeys = newIdxSnap.exists()
          ? ((newIdxSnap.data() as PhoneOrderIndex).trackingKeys || [])
          : [];
        const mergedKeys = existingKeys.includes(trackingKey)
          ? existingKeys.slice(0, 100)
          : [...existingKeys.slice(-99), trackingKey];
        batch.set(newIdxRef, {
          phoneKey: nextPhoneKey,
          trackingKeys: mergedKeys,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (updates.orderId && isValidOrderIdFormat(updates.orderId)) {
      const orderIdKey = await computeOrderIdKey(updates.orderId);
      batch.set(doc(db, 'order_id_indexes', orderIdKey), {
        orderIdKey,
        trackingKey,
        updatedAt: serverTimestamp(),
      });
    }

    const orderRef = doc(db, 'orders', orderDocId);
    const trackingRef = doc(db, 'order_tracking', trackingKey);
    const [existingOrderSnap, trackingSnap] = await Promise.all([
      getDoc(orderRef),
      getDoc(trackingRef),
    ]);
    const existingOrder = existingOrderSnap.exists()
      ? (existingOrderSnap.data() as Partial<OrderRecord>)
      : {};
    const existingTracking = trackingSnap.exists()
      ? (trackingSnap.data() as Partial<OrderTrackingRecord>)
      : {};

    const previousStage: OrderTrackingStage | undefined = isValidTrackingStageValue(
      existingOrder.trackingStage
    )
      ? existingOrder.trackingStage
      : isValidTrackingStageValue(existingTracking.trackingStage)
        ? existingTracking.trackingStage
        : undefined;

    const nextStage: OrderTrackingStage = isValidTrackingStageValue(updates.trackingStage)
      ? updates.trackingStage
      : mapOrderStatusToStage(cleanStatus);

    const existingHistorySource =
      Array.isArray(existingOrder.trackingHistory) && existingOrder.trackingHistory.length > 0
        ? existingOrder.trackingHistory
        : existingTracking.trackingHistory;
    const baseHistory = normalizeTrackingHistoryList(existingHistorySource);

    const stageChanged = previousStage !== nextStage;
    const statusChanged =
      existingOrder.status !== undefined &&
      normalizeOrderStatus(existingOrder.status) !== cleanStatus;
    const customTrackingMsg = (updates.trackingMessage || '').trim();
    const customTrackingTs = (updates.trackingTimestamp || '').trim();
    const shouldAppendHistory =
      baseHistory.length === 0 ||
      stageChanged ||
      statusChanged ||
      customTrackingMsg.length > 0 ||
      customTrackingTs.length > 0;

    const nextHistory = shouldAppendHistory
      ? appendTrackingHistoryEntry(baseHistory, {
          stage: nextStage,
          status: cleanStatus,
          message:
            customTrackingMsg ||
            (cleanStatus === 'Cancelled'
              ? 'ઓર્ડર રદ કરવામાં આવ્યો છે.'
              : updates.deliveryStatus?.trim() ||
                TRACKING_STAGE_MAP[nextStage].defaultMessage),
          ...(customTrackingTs ? { timestamp: customTrackingTs } : {}),
        })
      : baseHistory;

    orderPatch.trackingStage = nextStage;
    orderPatch.trackingHistory = nextHistory;
    trackingPatch.trackingStage = nextStage;
    trackingPatch.trackingHistory = nextHistory;

    if (!trackingSnap.exists()) {
      const fallbackPhoneKey =
        nextPhoneKey ||
        existingOrder.phoneKey ||
        (existingOrder.mobile ? await computePhoneKey(existingOrder.mobile) : await computePhoneKey('0000000000'));
      const fullTrackingDoc: Record<string, unknown> = {
        orderId: updates.orderId || existingOrder.orderId || 'GD-LEGACY-0001',
        phoneKey: fallbackPhoneKey,
        customerName:
          (trackingPatch.customerName as string) || existingOrder.customerName || 'Customer',
        maskedMobile:
          (trackingPatch.maskedMobile as string) ||
          existingOrder.maskedMobile ||
          (existingOrder.mobile ? formatMaskedIndianMobile(existingOrder.mobile) : 'XXXXXX0000'),
        serviceName: (trackingPatch.serviceName as string) || existingOrder.serviceName || 'Design Service',
        servicePrice:
          typeof trackingPatch.servicePrice === 'number'
            ? trackingPatch.servicePrice
            : Number(existingOrder.servicePrice) || 0,
        discountAmount:
          typeof trackingPatch.discountAmount === 'number'
            ? trackingPatch.discountAmount
            : Number(existingOrder.discountAmount) || 0,
        finalAmount:
          typeof trackingPatch.finalAmount === 'number'
            ? trackingPatch.finalAmount
            : Number(existingOrder.finalAmount) || 0,
        ...(existingOrder.paymentMethod ? { paymentMethod: existingOrder.paymentMethod } : {}),
        paymentStatus:
          updates.paymentStatus ||
          existingOrder.paymentStatus ||
          (existingOrder.paymentMethod === 'COD' ? 'Pending' : 'PAYMENT VERIFICATION PENDING'),
        status: cleanStatus,
        trackingStage: nextStage,
        trackingHistory: nextHistory,
        deliveryStatus: cleanDeliveryStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (trackingPatch.categoryId || existingOrder.categoryId) {
        fullTrackingDoc.categoryId = trackingPatch.categoryId || existingOrder.categoryId;
      }
      if (trackingPatch.serviceCategory || existingOrder.serviceCategory) {
        fullTrackingDoc.serviceCategory =
          trackingPatch.serviceCategory || existingOrder.serviceCategory;
      }
      if (trackingPatch.designSize || existingOrder.designSize) {
        fullTrackingDoc.designSize = trackingPatch.designSize || existingOrder.designSize;
      }
      if (trackingPatch.language || existingOrder.language) {
        fullTrackingDoc.language = trackingPatch.language || existingOrder.language;
      }
      if (trackingPatch.requirements || existingOrder.requirements) {
        fullTrackingDoc.requirements = trackingPatch.requirements || existingOrder.requirements;
      }
      if (typeof trackingPatch.quantity === 'number' || typeof existingOrder.quantity === 'number') {
        fullTrackingDoc.quantity =
          typeof trackingPatch.quantity === 'number' ? trackingPatch.quantity : existingOrder.quantity;
      }
      if (typeof trackingPatch.startCount === 'number' || typeof existingOrder.startCount === 'number') {
        fullTrackingDoc.startCount =
          typeof trackingPatch.startCount === 'number' ? trackingPatch.startCount : existingOrder.startCount;
      }
      if (trackingPatch.orderLink || existingOrder.orderLink) {
        fullTrackingDoc.orderLink = trackingPatch.orderLink || existingOrder.orderLink;
      }
      if (Array.isArray(trackingPatch.referencePhotos) || Array.isArray(existingOrder.referencePhotos)) {
        fullTrackingDoc.referencePhotos = Array.isArray(trackingPatch.referencePhotos)
          ? trackingPatch.referencePhotos
          : (existingOrder.referencePhotos || []).slice(0, 10);
      }
      batch.set(trackingRef, fullTrackingDoc);
    } else {
      batch.set(trackingRef, trackingPatch, { merge: true });
    }

    batch.update(orderRef, orderPatch);
    await batch.commit();
    return {
      status: cleanStatus,
      trackingStage: nextStage,
      trackingHistory: nextHistory,
      deliveryStatus: cleanDeliveryStatus,
      maskedMobile: nextMaskedMobile,
      phoneKey: nextPhoneKey,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function updateOrderStatusAndNotes(
  orderDocId: string,
  trackingKey: string,
  status: OrderStatus,
  adminNotes: string,
  paymentStatus?: PaymentVerificationStatus
): Promise<void> {
  await updateOrderDetailsByAdmin(orderDocId, trackingKey, {
    status,
    adminNotes,
    paymentStatus,
  });
}

export async function deleteOrderRecord(
  orderDocId: string,
  trackingKey: string,
  mobile?: string,
  orderId?: string
): Promise<void> {
  const path = `orders/${orderDocId}`;
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'orders', orderDocId));
    batch.delete(doc(db, 'order_tracking', trackingKey));
    if (orderId && isValidOrderIdFormat(orderId)) {
      const orderIdKey = await computeOrderIdKey(orderId);
      batch.delete(doc(db, 'order_id_indexes', orderIdKey));
    }
    if (mobile) {
      const pk = await computePhoneKey(mobile);
      const indexRef = doc(db, 'phone_indexes', pk);
      const snap = await getDoc(indexRef);
      if (snap.exists()) {
        const existingKeys = ((snap.data() as PhoneOrderIndex).trackingKeys || []).filter(
          (k) => k !== trackingKey
        );
        batch.set(indexRef, {
          phoneKey: pk,
          trackingKeys: existingKeys,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function buildServiceFirestorePayload(
  service: ServiceItem,
  categories: ServiceCategoryConfig[] = DEFAULT_CATEGORIES
) {
  const cleanId = service.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  const cleanName = service.name.trim().slice(0, 80);
  const resolvedOriginalPrice =
    typeof service.price === 'number' &&
    Number.isFinite(service.price) &&
    service.price >= 0
      ? service.price
      : typeof service.originalPrice === 'number' &&
          Number.isFinite(service.originalPrice) &&
          service.originalPrice >= 0
        ? service.originalPrice
        : 0;
  const discountFields = normalizeServiceDiscountFields({
    ...service,
    price: resolvedOriginalPrice,
  });
  const pricing = calculateServicePricing({
    ...service,
    ...discountFields,
  });
  const resolvedCategoryId = (
    service.categoryId?.trim() ||
    resolveServiceCategoryId({ ...service, id: cleanId, name: cleanName }, categories)
  ).slice(0, 80);
  const matchedCategory = categories.find((c) => c.id === resolvedCategoryId);
  const enabledFlag = Boolean(service.enabled);

  const syncedMedia = syncServicePhotosAndCover(
    sanitizeServicePhotosList(service.photos),
    service.imageUrl || ''
  );
  const cleanFeatures = sanitizeServiceFeatures(service.features);

  return {
    id: cleanId,
    serviceId: cleanId,
    name: cleanName,
    serviceName: cleanName,
    categoryId: resolvedCategoryId,
    category: (matchedCategory?.name || service.category || 'Other Designing Services')
      .trim()
      .slice(0, 80),
    ...(service.iconKey ? { iconKey: service.iconKey } : {}),
    ...discountFields,
    originalPrice: discountFields.price,
    discountedPrice: pricing.finalOfferPrice,
    specialOfferBadge: String(service.specialOfferBadge || '').trim().slice(0, 60),
    description:
      service.description.trim().slice(0, 2000) || 'Custom graphic design service.',
    imageUrl: syncedMedia.imageUrl,
    photos: syncedMedia.photos,
    enabled: enabledFlag,
    isActive: enabledFlag,
    orderEnabled: service.orderEnabled !== false,
    status: enabledFlag ? 'active' : 'inactive',
    displayOrder: Math.max(0, Math.min(10000, Number(service.displayOrder) || 0)),
    turnaround: (service.turnaround || '24 hrs').trim().slice(0, 60),
    deliverables: (service.deliverables || []).slice(0, 8).map((d) => d.slice(0, 120)),
    features: cleanFeatures,
    createdAt: isFirestoreTimestampLike(service.createdAt)
      ? service.createdAt
      : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function upsertService(
  service: ServiceItem,
  categories: ServiceCategoryConfig[] = DEFAULT_CATEGORIES
): Promise<void> {
  const initialPayload = buildServiceFirestorePayload(service, categories);
  const path = `services/${initialPayload.id}`;
  try {
    await ensureFreshAdminAuthToken();
    const docRef = doc(db, 'services', initialPayload.id);
    const lockedPhotos = await fetchCurrentLockedPhotos();
    const existingSnap = await getDoc(docRef);
    let finalService = service;

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<ServiceItem>;
      const existingPhotos = Array.isArray(existingData.photos)
        ? existingData.photos.filter((p): p is string => typeof p === 'string')
        : existingData.imageUrl
          ? [String(existingData.imageUrl)]
          : [];
      const incomingPhotos = Array.isArray(initialPayload.photos) ? initialPayload.photos : [];
      const preservedPhotos = enforceLockedServicePhotos(
        initialPayload.id,
        existingPhotos,
        incomingPhotos,
        lockedPhotos
      );
      if (preservedPhotos.length !== incomingPhotos.length || preservedPhotos.some((u, i) => u !== incomingPhotos[i])) {
        const lockedCoverUrls = getLockedServicePhotoUrls(initialPayload.id, existingPhotos, lockedPhotos);
        const existingCover = String(existingData.imageUrl || '').trim();
        const coverIsLocked = Boolean(existingCover && lockedCoverUrls.includes(existingCover));
        finalService = {
          ...service,
          photos: preservedPhotos,
          imageUrl: coverIsLocked ? existingCover : service.imageUrl || preservedPhotos[0] || '',
        };
      }
    }

    const payload = buildServiceFirestorePayload(finalService, categories);
    await setDoc(docRef, payload);
    const confirmed = await getDocFromServer(docRef);
    if (!confirmed.exists()) {
      throw new Error(`Service "${payload.name}" could not be confirmed after save.`);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteServiceItem(serviceId: string): Promise<void> {
  const path = `services/${serviceId}`;
  try {
    await ensureFreshAdminAuthToken();
    const docRef = doc(db, 'services', serviceId);
    const [lockedPhotos, existingSnap] = await Promise.all([
      fetchCurrentLockedPhotos(),
      getDoc(docRef),
    ]);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<ServiceItem>;
      const existingPhotos = Array.isArray(existingData.photos)
        ? existingData.photos.filter((p): p is string => typeof p === 'string')
        : existingData.imageUrl
          ? [String(existingData.imageUrl)]
          : [];
      const lockedUrls = getLockedServicePhotoUrls(serviceId, existingPhotos, lockedPhotos);
      if (lockedUrls.length > 0) {
        throw new Error(
          formatPhotoLockedWarning(`${existingData.name || 'Service'} (${lockedUrls.length} locked photo${lockedUrls.length > 1 ? 's' : ''})`)
        );
      }
    }
    const batch = writeBatch(db);
    batch.delete(docRef);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Safely deletes a category document entry from site settings and optionally deletes
 * its sub-service documents from `/services`. NEVER touches `/orders` or `/order_tracking`,
 * so all historical customer orders remain 100% intact.
 */
export async function deleteCategoryAndOptionalServices(
  nextSettingsWithRemainingCategories: SiteSettings,
  serviceIdsToDelete: string[]
): Promise<void> {
  try {
    await ensureFreshAdminAuthToken();
    await updateSiteSettings(nextSettingsWithRemainingCategories);

    const uniqueIds = Array.from(
      new Set(serviceIdsToDelete.map((id) => String(id || '').trim()).filter(Boolean))
    );
    const CHUNK_SIZE = 400;
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const id of uniqueIds.slice(i, i + CHUNK_SIZE)) {
        batch.delete(doc(db, 'services', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'settings/site');
  }
}

/**
 * Safely syncs missing categories & sub-services for the 5 Main Categories / 77 Sub-Services
 * catalog without overwriting any existing service prices, discounts, logos, orders, or customer data.
 */
export async function syncFiveMainCatalogNonDestructive(
  currentSettings: SiteSettings,
  nextCategories: ServiceCategoryConfig[],
  servicesToAdd: ServiceItem[]
): Promise<void> {
  try {
    await ensureFreshAdminAuthToken();
    await updateSiteSettings({
      ...currentSettings,
      categories: nextCategories,
    });

    const CHUNK_SIZE = 400;
    for (let i = 0; i < servicesToAdd.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const svc of servicesToAdd.slice(i, i + CHUNK_SIZE)) {
        const payload = buildServiceFirestorePayload(svc, nextCategories);
        batch.set(doc(db, 'services', payload.id), payload);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'services');
  }
}

export async function batchUpdateServicePrices(
  updates: Array<{ service: ServiceItem; newPrice: number }>
): Promise<void> {
  const path = 'services';
  try {
    await ensureFreshAdminAuthToken();
    const batch = writeBatch(db);
    for (const { service, newPrice } of updates) {
      const safePrice = Math.max(0, Math.min(1000000, Number(newPrice) || 0));
      const discountFields = normalizeServiceDiscountFields({
        ...service,
        price: safePrice,
      });
      const pricing = calculateServicePricing({
        ...service,
        ...discountFields,
      });
      batch.update(doc(db, 'services', service.id), {
        price: safePrice,
        originalPrice: safePrice,
        discountedPrice: pricing.finalOfferPrice,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    if (updates.length > 0 && updates.length <= 10) {
      await Promise.all(
        updates.map(({ service }) => getDocFromServer(doc(db, 'services', service.id)))
      );
    } else if (updates.length > 10) {
      await getDocsFromServer(collection(db, 'services'));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpdateServiceOffers(
  updatedServices: ServiceItem[],
  categories: ServiceCategoryConfig[] = DEFAULT_CATEGORIES
): Promise<void> {
  const path = 'services';
  try {
    await ensureFreshAdminAuthToken();
    const chunkSize = 35;
    for (let i = 0; i < updatedServices.length; i += chunkSize) {
      const chunk = updatedServices.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const svc of chunk) {
        const payload = buildServiceFirestorePayload(svc, categories);
        batch.set(doc(db, 'services', payload.id), payload);
      }
      await batch.commit();
    }
    if (updatedServices.length > 0 && updatedServices.length <= 10) {
      await Promise.all(
        updatedServices.map((svc) => getDocFromServer(doc(db, 'services', svc.id)))
      );
    } else if (updatedServices.length > 10) {
      await getDocsFromServer(collection(db, 'services'));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpdateCategoryAndServices(
  targetCategoryId: string,
  nextCategories: ServiceCategoryConfig[],
  allServices: ServiceItem[],
  currentSettings: SiteSettings
): Promise<void> {
  const targetCat = nextCategories.find((c) => c.id === targetCategoryId);
  const isCategoryEnabled = targetCat ? targetCat.enabled !== false : true;

  await updateSiteSettings({
    ...currentSettings,
    categories: nextCategories,
  });

  const servicesInCategory = allServices.filter(
    (s) => resolveServiceCategoryId(s, nextCategories) === targetCategoryId
  );

  if (servicesInCategory.length > 0) {
    const updatedServices = servicesInCategory.map((svc) => {
      if (!isCategoryEnabled) {
        const prevEnabled = svc.enabled !== false && svc.isActive !== false;
        return {
          ...svc,
          enabled: false,
          isActive: false,
          status: 'inactive' as const,
          previousEnabled: svc.previousEnabled !== undefined ? svc.previousEnabled : prevEnabled,
        };
      } else {
        const restored = svc.previousEnabled !== false;
        return {
          ...svc,
          enabled: restored,
          isActive: restored,
          status: restored ? ('active' as const) : ('inactive' as const),
          previousEnabled: undefined,
        };
      }
    });

    await batchUpdateServiceOffers(updatedServices, nextCategories);
  }
}

export async function reorderServices(orderedServices: ServiceItem[]): Promise<void> {
  const path = 'services';
  try {
    const updates = orderedServices
      .map((svc, idx) => ({ id: svc.id, nextOrder: idx + 1, prevOrder: svc.displayOrder }))
      .filter((entry) => entry.prevOrder !== entry.nextOrder);
    if (updates.length === 0) return;

    await ensureFreshAdminAuthToken();
    const chunkSize = 35;
    for (let i = 0; i < updates.length; i += chunkSize) {
      const chunk = updates.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.update(doc(db, path, item.id), {
          displayOrder: item.nextOrder,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchLatestLockedPhotosFromServer(): Promise<PhotoLockMap> {
  const siteRef = doc(db, 'settings', 'site');
  try {
    const snap = await getDocFromServer(siteRef);
    if (!snap.exists()) return {};
    return normalizeLockedPhotosMap(snap.data()?.lockedPhotos);
  } catch {
    const fallbackSnap = await getDoc(siteRef);
    if (!fallbackSnap.exists()) return {};
    return normalizeLockedPhotosMap(fallbackSnap.data()?.lockedPhotos);
  }
}

async function fetchCurrentLockedPhotos(): Promise<PhotoLockMap> {
  return fetchLatestLockedPhotosFromServer();
}

export async function setPhotoLockStatus(
  lockKey: string,
  url: string,
  lock: boolean
): Promise<PhotoLockMap> {
  const path = 'settings/site';
  try {
    await ensureFreshAdminAuthToken();
    const siteRef = doc(db, 'settings', 'site');
    const committedLocks = await runTransaction(db, async (tx) => {
      const snap = await tx.get(siteRef);
      const existingData = snap.exists() ? (snap.data() as Partial<SiteSettings>) : {};
      const currentLocks = normalizeLockedPhotosMap(existingData.lockedPhotos);
      const updatedLocks = togglePhotoLockInMap(currentLocks, lockKey, url, lock);
      if (snap.exists()) {
        tx.update(siteRef, {
          lockedPhotos: updatedLocks,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(siteRef, {
          ...buildSiteSettingsFirestorePayload({
            ...DEFAULT_SITE_SETTINGS,
            lockedPhotos: updatedLocks,
          }),
          updatedAt: serverTimestamp(),
        });
      }
      return updatedLocks;
    });

    return normalizeLockedPhotosMap(committedLocks);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function saveSplashLogoUrl(nextUrl: string): Promise<string> {
  const path = 'settings/site';
  const cleanUrl = sanitizePersistedMediaUrl(nextUrl, 1000);
  try {
    await ensureFreshAdminAuthToken();
    const siteRef = doc(db, 'settings', 'site');
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(siteRef);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as Partial<SiteSettings>)
        : null;
      const liveLocks = normalizeLockedPhotosMap(existingData?.lockedPhotos);
      if (getLockedPhotoEntry(liveLocks, 'splashLogo')) {
        throw new Error(formatPhotoLockedWarning('Splash Screen Logo'));
      }
      const nextSplashScreenSettings = {
        ...normalizeSplashScreenConfig(existingData?.splashScreenSettings),
        logoUrl: cleanUrl,
      };
      if (existingSnap.exists()) {
        tx.update(siteRef, {
          splashLogoUrl: cleanUrl,
          splashScreenSettings: nextSplashScreenSettings,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(siteRef, {
          ...buildSiteSettingsFirestorePayload({
            ...DEFAULT_SITE_SETTINGS,
            splashLogoUrl: cleanUrl,
            splashScreenSettings: nextSplashScreenSettings,
            lockedPhotos: liveLocks,
          }),
          updatedAt: serverTimestamp(),
        });
      }
    });
    const confirmedSnap = await getDocFromServer(siteRef);
    if (!confirmedSnap.exists()) {
      throw new Error('Splash Screen Logo could not be confirmed after save.');
    }
    return sanitizePersistedMediaUrl(
      (confirmedSnap.data() as Partial<SiteSettings>)?.splashLogoUrl,
      1000
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function updateSiteSettings(settings: SiteSettings): Promise<void> {
  const path = 'settings/site';
  try {
    await ensureFreshAdminAuthToken();
    const siteRef = doc(db, 'settings', 'site');
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(siteRef);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as Partial<SiteSettings>)
        : null;
      const liveLocks = normalizeLockedPhotosMap(existingData?.lockedPhotos);
      const enforcedSettings = enforceLockedPhotosOnSettings(existingData, settings, liveLocks);
      tx.set(siteRef, {
        ...buildSiteSettingsFirestorePayload({
          ...enforcedSettings,
          lockedPhotos: liveLocks,
        }),
        updatedAt: serverTimestamp(),
      });
    });
    const confirmedSnap = await getDocFromServer(siteRef);
    if (!confirmedSnap.exists()) {
      throw new Error('Website settings document could not be confirmed after save.');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAiDesignTheme(
  nextTheme: NonNullable<SiteSettings['aiDesignTheme']>,
  backupPreviousTheme?: NonNullable<SiteSettings['aiDesignTheme']> | null
): Promise<void> {
  const path = 'settings/site';
  try {
    await ensureFreshAdminAuthToken();
    const siteRef = doc(db, 'settings', 'site');
    const safeNext = normalizeAiDesignTheme(nextTheme);
    const safeBackup = backupPreviousTheme
      ? normalizeAiDesignTheme(backupPreviousTheme)
      : undefined;

    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(siteRef);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as Partial<SiteSettings>)
        : {};
      const liveLocks = normalizeLockedPhotosMap(existingData.lockedPhotos);
      const merged: Partial<SiteSettings> = {
        ...DEFAULT_SITE_SETTINGS,
        ...existingData,
        lockedPhotos: liveLocks,
        aiDesignTheme: safeNext,
        ...(safeBackup ? { previousAiDesignTheme: safeBackup } : {}),
      };
      tx.set(siteRef, {
        ...buildSiteSettingsFirestorePayload(merged),
        updatedAt: serverTimestamp(),
      });
    });

    const confirmedSnap = await getDocFromServer(siteRef);
    if (!confirmedSnap.exists()) {
      throw new Error('Website theme could not be confirmed after save.');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function saveCustomFontSettings(
  nextFontSettings: NonNullable<SiteSettings['fontSettings']>
): Promise<NonNullable<SiteSettings['fontSettings']>> {
  const path = 'settings/site';
  try {
    await ensureFreshAdminAuthToken();
    const siteRef = doc(db, 'settings', 'site');
    const safeNext = normalizeCustomFontSettings({
      ...nextFontSettings,
      updatedAtIso: new Date().toISOString(),
    });

    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(siteRef);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as Partial<SiteSettings>)
        : {};
      const liveLocks = normalizeLockedPhotosMap(existingData.lockedPhotos);
      const merged: Partial<SiteSettings> = {
        ...DEFAULT_SITE_SETTINGS,
        ...existingData,
        lockedPhotos: liveLocks,
        fontSettings: safeNext,
      };
      const payload = buildSiteSettingsFirestorePayload(merged);
      if (safeNext.fonts.length === 0) {
        delete payload.fontSettings;
      }
      tx.set(siteRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    });

    const confirmedSnap = await getDocFromServer(siteRef);
    if (!confirmedSnap.exists()) {
      throw new Error('Custom font settings could not be confirmed after save.');
    }
    return safeNext;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function saveIconBackgroundSettings(
  nextIconBgSettings: NonNullable<SiteSettings['iconBackgroundSettings']>
): Promise<NonNullable<SiteSettings['iconBackgroundSettings']>> {
  const path = 'settings/site';
  try {
    await ensureFreshAdminAuthToken();
    const siteRef = doc(db, 'settings', 'site');
    const safeNext = normalizeIconBackgroundSettings({
      ...nextIconBgSettings,
      updatedAtIso: new Date().toISOString(),
    });

    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(siteRef);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as Partial<SiteSettings>)
        : {};
      const liveLocks = normalizeLockedPhotosMap(existingData.lockedPhotos);
      const merged: Partial<SiteSettings> = {
        ...DEFAULT_SITE_SETTINGS,
        ...existingData,
        lockedPhotos: liveLocks,
        iconBackgroundSettings: safeNext,
      };
      const payload = buildSiteSettingsFirestorePayload(merged);
      tx.set(siteRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    });

    const confirmedSnap = await getDocFromServer(siteRef);
    if (!confirmedSnap.exists()) {
      throw new Error('Icon & Background customization settings could not be confirmed after save.');
    }
    return safeNext;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export function subscribeServiceLogos(
  onData: (logosById: Record<string, ServiceLogoRecord>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'service_logos';
  const q = query(collection(db, path));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, ServiceLogoRecord> = {};
      for (const d of snap.docs) {
        const normalized = normalizeServiceLogoRecord(
          d.data() as Partial<ServiceLogoRecord>,
          d.id
        );
        if (normalized) {
          map[normalized.targetId] = normalized;
        }
      }
      onData(map);
    },
    (error) => {
      logFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function saveServiceLogoRecord(
  record: ServiceLogoRecord
): Promise<ServiceLogoRecord> {
  const payload = buildServiceLogoFirestorePayload(record);
  const path = `service_logos/${payload.targetId}`;
  try {
    await ensureFreshAdminAuthToken();
    const lockedPhotos = await fetchCurrentLockedPhotos();
    const lockedLogo = getLockedPhotoEntry(lockedPhotos, serviceLogoLockKey(payload.targetId));
    if (lockedLogo && lockedLogo.url !== String(payload.logoUrl || '').trim()) {
      throw new Error(formatPhotoLockedWarning(payload.serviceName || 'Service Logo'));
    }
    const docRef = doc(db, 'service_logos', payload.targetId);
    await setDoc(docRef, {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    const confirmed = await getDocFromServer(docRef);
    if (!confirmed.exists()) {
      throw new Error(`Logo for "${payload.serviceName}" could not be confirmed after save.`);
    }
    return {
      ...payload,
      updatedAt: confirmed.data()?.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function deleteServiceLogoRecord(targetId: string): Promise<void> {
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return;
  const path = `service_logos/${cleanId}`;
  try {
    await ensureFreshAdminAuthToken();
    const lockedPhotos = await fetchCurrentLockedPhotos();
    if (isPhotoLocked(lockedPhotos, serviceLogoLockKey(cleanId))) {
      throw new Error(formatPhotoLockedWarning('Service Logo'));
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'service_logos', cleanId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function updateTargetDisplayName(params: {
  targetType: ServiceLogoTargetType;
  targetId: string;
  nextName: string;
  services: ServiceItem[];
  settings: SiteSettings;
}): Promise<void> {
  const { targetType, targetId, nextName, services, settings } = params;
  const cleanName = nextName.trim().slice(0, 80);
  if (!cleanName) return;

  if (targetType === 'category') {
    const categories = normalizeCategories(settings.categories);
    const updatedCategories = categories.map((cat) =>
      cat.id === targetId ? { ...cat, name: cleanName } : cat
    );
    await updateSiteSettings({
      ...settings,
      categories: updatedCategories,
    });
    return;
  }

  const matchedService = services.find((svc) => svc.id === targetId);
  if (!matchedService) return;
  if (matchedService.name.trim() === cleanName) return;

  await upsertService(
    {
      ...matchedService,
      name: cleanName,
      serviceName: cleanName,
    },
    normalizeCategories(settings.categories)
  );
}

/**
 * Resets existing seeded catalog services to default ₹150–₹800 starting prices
 * while preserving each service's discount rules, description, order, and active state.
 */
export async function resetCatalogToDefaultPrices(
  currentServices: ServiceItem[]
): Promise<number> {
  const seedPriceMap = new Map(SEED_SERVICES.map((svc) => [svc.id, svc.price]));
  const updatedList: ServiceItem[] = [];

  for (const svc of currentServices) {
    const defaultPrice = seedPriceMap.get(svc.id);
    if (typeof defaultPrice === 'number') {
      updatedList.push({
        ...svc,
        price: defaultPrice,
        originalPrice: defaultPrice,
      });
    }
  }

  if (updatedList.length > 0) {
    await batchUpdateServiceOffers(updatedList);
  }
  return updatedList.length;
}

export async function seedDefaultsIfNeeded(force = false): Promise<void> {
  try {
    const existingServices = await getDocs(collection(db, 'services'));
    const siteRef = doc(db, 'settings', 'site');
    const existingSettings = await getDocFromServer(siteRef).catch(() => getDoc(siteRef));
    const prevData = existingSettings.exists()
      ? (existingSettings.data() as Partial<SiteSettings>)
      : {};
    const needsVideoEditingSeed = !prevData.videoEditingSeeded;
    const needsDefaultPricesSeed = !prevData.defaultPricesSeeded;
    const existingDocIds = new Set(existingServices.docs.map((d) => d.id));
    const seedPriceMap = new Map(SEED_SERVICES.map((svc) => [svc.id, svc.price]));

    const prevCategories = normalizeCategoryConfigList(
      prevData.categories || DEFAULT_SITE_SETTINGS.categories,
      { allowLegacyVideoUpgrade: needsVideoEditingSeed }
    );
    const toWrite: ServiceItem[] = [];
    const seenToWriteIds = new Set<string>();
    const enqueueWrite = (svc: ServiceItem) => {
      if (!seenToWriteIds.has(svc.id)) {
        seenToWriteIds.add(svc.id);
        toWrite.push(svc);
      }
    };

    if (force || existingServices.empty) {
      for (const svc of SEED_SERVICES) {
        if (force || !existingDocIds.has(svc.id)) {
          enqueueWrite(svc);
        }
      }
    } else {
      if (needsVideoEditingSeed) {
        for (const svc of SEED_SERVICES) {
          if (
            svc.categoryId === PLATFORM_CATEGORY_IDS.VIDEO_EDITING &&
            !existingDocIds.has(svc.id)
          ) {
            enqueueWrite(svc);
          }
        }
      }
      if (needsDefaultPricesSeed) {
        for (const docSnap of existingServices.docs) {
          const existingSvc = normalizeServiceRecord(
            docSnap.data() as ServiceItem,
            undefined,
            prevCategories
          );
          const defaultPrice = seedPriceMap.get(existingSvc.id);
          if (typeof defaultPrice === 'number') {
            enqueueWrite({
              ...existingSvc,
              price: defaultPrice,
              originalPrice: defaultPrice,
            });
          }
        }
      }
      // Backfill canonical categoryId / status fields so Firestore where('categoryId', '==', ...) matches every service
      for (const docSnap of existingServices.docs) {
        const rawDoc = docSnap.data() as ServiceItem;
        if (!rawDoc.categoryId || !rawDoc.status) {
          enqueueWrite(normalizeServiceRecord(rawDoc, undefined, prevCategories));
        }
      }
    }

    if (toWrite.length > 0) {
      const chunkSize = 35;
      for (let i = 0; i < toWrite.length; i += chunkSize) {
        const chunk = toWrite.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const svc of chunk) {
          const payload = buildServiceFirestorePayload(svc, prevCategories);
          batch.set(doc(db, 'services', payload.id), payload);
        }
        await batch.commit();
      }
    }

    if (force || !existingSettings.exists() || needsVideoEditingSeed || needsDefaultPricesSeed) {
      await runTransaction(db, async (tx) => {
        const liveSnap = await tx.get(siteRef);
        const liveData = liveSnap.exists()
          ? (liveSnap.data() as Partial<SiteSettings>)
          : {};
        const liveLocks = normalizeLockedPhotosMap(liveData.lockedPhotos);
        tx.set(siteRef, {
          ...buildSiteSettingsFirestorePayload(
            {
              ...prevData,
              ...liveData,
              lockedPhotos: liveLocks,
            },
            {
              useDefaultLogoIfMissing: true,
              useDefaultQrIfMissing: true,
              forceSeededFlags: true,
            }
          ),
          updatedAt: serverTimestamp(),
        });
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedDefaultsIfNeeded');
  }
}
