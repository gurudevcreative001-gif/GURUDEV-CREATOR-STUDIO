import {
  collection,
  doc,
  getDoc,
  getDocs,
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
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { BOOTSTRAPPED_ADMIN_EMAIL, db, storage } from '../lib/firebase';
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
  NotificationItem,
  OrderRecord,
  OrderStatus,
  OrderTrackingRecord,
  PaymentMethodOption,
  PaymentVerificationStatus,
  PhoneOrderIndex,
  ServiceCategoryConfig,
  ServiceItem,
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
} from '../utils/categoryUtils';
import { normalizeDemoGalleryItem } from '../utils/demoGalleryUtils';
import { normalizeMenuVisibility } from '../utils/menuConfig';
import {
  normalizeMediaBackupsMap,
  sanitizePersistedMediaUrl,
} from '../utils/permanentMediaUtils';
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
  calculateServicePricing,
  normalizeServiceDiscountFields,
} from '../utils/pricing';
import {
  sanitizeServiceFeatures,
  sanitizeServicePhotosList,
  syncServicePhotosAndCover,
} from '../utils/serviceDetailsUtils';
import { resolveWhatsAppCommunityUrl } from '../utils/whatsappConfig';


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

export function normalizeCategories(raw: unknown): ServiceCategoryConfig[] {
  return normalizeCategoryConfigList(raw);
}

export function normalizeSliderImages(raw: unknown): WebsiteSliderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 20)
    .map((entry, idx) => {
      const item = (entry || {}) as Partial<WebsiteSliderItem>;
      const imageUrl = sanitizePersistedMediaUrl(item.imageUrl, 1000);
      if (!imageUrl) return null;
      return {
        id: String(item.id || `slide_${idx + 1}`).trim().slice(0, 64) || `slide_${idx + 1}`,
        title: String(item.title || '').trim().slice(0, 120),
        subtitle: String(item.subtitle || '').trim().slice(0, 200),
        imageUrl,
        linkUrl: String(item.linkUrl || '').trim().slice(0, 300),
        enabled: item.enabled !== false,
        displayOrder: typeof item.displayOrder === 'number' ? item.displayOrder : idx + 1,
      } satisfies WebsiteSliderItem;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function normalizeGalleryImages(raw: unknown): WebsiteGalleryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 60)
    .map((entry, idx) => {
      const item = (entry || {}) as Partial<WebsiteGalleryItem>;
      const imageUrl = sanitizePersistedMediaUrl(item.imageUrl, 1000);
      if (!imageUrl) return null;
      return {
        id: String(item.id || `gal_${idx + 1}`).trim().slice(0, 64) || `gal_${idx + 1}`,
        title: String(item.title || 'Studio Design').trim().slice(0, 120),
        category: String(item.category || 'Portfolio').trim().slice(0, 80),
        imageUrl,
        enabled: item.enabled !== false,
        displayOrder: typeof item.displayOrder === 'number' ? item.displayOrder : idx + 1,
      } satisfies WebsiteGalleryItem;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function normalizeSectionPhotos(raw: unknown): WebsiteSectionPhotos {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<WebsiteSectionPhotos>;
  return {
    aboutImageUrl: sanitizePersistedMediaUrl(obj.aboutImageUrl, 1000),
    whatsappBannerUrl: sanitizePersistedMediaUrl(obj.whatsappBannerUrl, 1000),
    categoryFallbackUrl: sanitizePersistedMediaUrl(obj.categoryFallbackUrl, 1000),
  };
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
        const timeA = timestampToMs(a.createdAt) || (a.date ? new Date(a.date).getTime() : 0);
        const timeB = timestampToMs(b.createdAt) || (b.date ? new Date(b.date).getTime() : 0);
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
  const hasTimestampLike =
    typeof item.createdAt === 'object' &&
    item.createdAt !== null &&
    ('toMillis' in item.createdAt || 'seconds' in item.createdAt);
  const payload: Record<string, unknown> = {
    id,
    title: item.title?.trim() || 'Announcement',
    message: item.message?.trim() || '',
    date: item.date || new Date().toISOString().slice(0, 10),
    enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
    createdAt: hasTimestampLike ? item.createdAt : serverTimestamp(),
  };
  try {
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
    createdAt: item.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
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
        logoUrl: sanitizePersistedMediaUrl(raw.logoUrl, 1000) || DEFAULT_SITE_SETTINGS.logoUrl,
        bannerImageUrl: sanitizePersistedMediaUrl(raw.bannerImageUrl, 1000),
        mediaBackups: normalizeMediaBackupsMap(raw.mediaBackups),
        whatsappNumber:
          !raw.whatsappNumber || raw.whatsappNumber === '919876543210'
            ? DEFAULT_SITE_SETTINGS.whatsappNumber
            : raw.whatsappNumber,
        whatsappCommunityUrl: resolveWhatsAppCommunityUrl(raw.whatsappCommunityUrl),
        contactPhone:
          !raw.contactPhone || raw.contactPhone === '+91 98765 43210'
            ? DEFAULT_SITE_SETTINGS.contactPhone
            : raw.contactPhone,
        paymentQrUrl:
          sanitizePersistedMediaUrl(raw.paymentQrUrl, 1000) ||
          DEFAULT_SITE_SETTINGS.paymentQrUrl,
        razorpayEnabled:
          typeof raw.razorpayEnabled === 'boolean'
            ? raw.razorpayEnabled
            : DEFAULT_SITE_SETTINGS.razorpayEnabled,
        razorpayKeyId: typeof raw.razorpayKeyId === 'string' ? raw.razorpayKeyId : '',
        razorpayMerchantName:
          typeof raw.razorpayMerchantName === 'string' && raw.razorpayMerchantName.trim()
            ? raw.razorpayMerchantName
            : DEFAULT_SITE_SETTINGS.razorpayMerchantName,
        discountPercent: Number(raw.discountPercent) || 0,
        discountFlat: Number(raw.discountFlat) || 0,
        discountLabel: typeof raw.discountLabel === 'string' ? raw.discountLabel : '',
        sliderImages: normalizeSliderImages(raw.sliderImages),
        galleryImages: normalizeGalleryImages(raw.galleryImages),
        sectionPhotos: normalizeSectionPhotos(raw.sectionPhotos),
        categories: normalizeCategories(raw.categories),
        videoEditingSeeded: Boolean(raw.videoEditingSeeded),
        defaultPricesSeeded: Boolean(raw.defaultPricesSeeded),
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

export async function checkIsAdmin(
  _uid: string,
  email: string | null,
  emailVerified = true
): Promise<boolean> {
  return Boolean(
    emailVerified &&
      email &&
      email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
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
      ...(isPublicAsset ? { cacheControl: 'public,max-age=31536000' } : {}),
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

  const initialStatus: OrderStatus = isVerifiedRazorpay
    ? 'In Progress'
    : 'Pending';
  const initialPaymentStatus: PaymentVerificationStatus = isVerifiedRazorpay
    ? 'PAYMENT VERIFIED'
    : 'PAYMENT VERIFICATION PENDING';

  const servicePrice = Math.max(0, Math.min(1000000, Math.round(Number(payload.servicePrice) || 0)));
  const discountAmount = Math.max(
    0,
    Math.min(1000000, Math.round(Number(payload.discountAmount) || 0))
  );
  const finalAmount = Math.max(0, Math.min(1000000, Math.round(Number(payload.finalAmount) || 0)));
  const cleanCategoryId = (payload.categoryId || '').trim().slice(0, 80);
  const cleanCategory = (payload.serviceCategory || 'Design Service').trim().slice(0, 80) || 'Design Service';
  const orderIdKey = await computeOrderIdKey(orderId);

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
    designSize: payload.designSize.trim().slice(0, 100),
    language: payload.language,
    designText: payload.designText.trim().slice(0, 2000),
    requirements: payload.requirements.trim().slice(0, 3000),
    specialInstructions: payload.specialInstructions.trim().slice(0, 1500),
    referencePhotos: payload.referencePhotos.slice(0, 10).map((u) => u.slice(0, 1000)),
    logoUrl: payload.logoUrl.trim().slice(0, 1000),
    paymentMethod: payload.paymentMethod,
    paymentReference: (isVerifiedRazorpay
      ? payload.razorpayPaymentId || ''
      : payload.paymentReference
    )
      .trim()
      .slice(0, 80),
    paymentScreenshotUrl: payload.paymentScreenshotUrl.trim().slice(0, 1000),
    paymentStatus: initialPaymentStatus,
    status: initialStatus,
    adminNotes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (isVerifiedRazorpay) {
    orderData.razorpayOrderId = payload.razorpayOrderId!.trim().slice(0, 80);
    orderData.razorpayPaymentId = payload.razorpayPaymentId!.trim().slice(0, 80);
    orderData.razorpaySignature = payload.razorpaySignature!.trim().slice(0, 128);
  }

  // Sanitized tracking doc — excludes raw mobile, private uploaded files, UTR/Razorpay secrets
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
    designSize: orderData.designSize,
    language: orderData.language,
    requirements: orderData.requirements,
    paymentStatus: initialPaymentStatus,
    status: initialStatus,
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
      designSize: raw.designSize,
      language: raw.language,
      requirements: raw.requirements,
      paymentStatus: raw.paymentStatus || 'PAYMENT VERIFICATION PENDING',
      status: normalizedStatus,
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
                designSize: raw.designSize,
                language: raw.language,
                requirements: raw.requirements,
                paymentStatus: raw.paymentStatus || 'PAYMENT VERIFICATION PENDING',
                status: normalizedStatus,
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
            designSize: raw.designSize,
            language: raw.language,
            requirements: raw.requirements,
            paymentStatus: raw.paymentStatus || 'PAYMENT VERIFICATION PENDING',
            status: normalizedStatus,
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
  designSize?: string;
  language?: DesignLanguage;
  requirements?: string;
  status: OrderStatus;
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
  deliveryStatus: string;
  maskedMobile?: string;
  phoneKey?: string;
}> {
  const path = `orders/${orderDocId}`;
  const cleanStatus = normalizeOrderStatus(updates.status);
  const cleanDeliveryStatus =
    (updates.deliveryStatus || '').trim().slice(0, 120) || getDeliveryStatusText(cleanStatus);

  try {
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

    const trackingRef = doc(db, 'order_tracking', trackingKey);
    const trackingSnap = await getDoc(trackingRef);
    if (!trackingSnap.exists()) {
      const orderRef = doc(db, 'orders', orderDocId);
      const existingOrderSnap = await getDoc(orderRef);
      const existingOrder = existingOrderSnap.exists()
        ? (existingOrderSnap.data() as Partial<OrderRecord>)
        : {};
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
        paymentStatus:
          updates.paymentStatus || existingOrder.paymentStatus || 'PAYMENT VERIFICATION PENDING',
        status: cleanStatus,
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
      batch.set(trackingRef, fullTrackingDoc);
    } else {
      batch.set(trackingRef, trackingPatch, { merge: true });
    }

    batch.update(doc(db, 'orders', orderDocId), orderPatch);
    await batch.commit();
    return {
      status: cleanStatus,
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
  const cleanName = service.name.trim().slice(0, 120);
  const resolvedOriginalPrice =
    typeof service.originalPrice === 'number' &&
    Number.isFinite(service.originalPrice) &&
    service.originalPrice >= 0
      ? service.originalPrice
      : service.price;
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
    description: service.description.trim().slice(0, 2000),
    imageUrl: syncedMedia.imageUrl,
    photos: syncedMedia.photos,
    enabled: enabledFlag,
    isActive: enabledFlag,
    status: enabledFlag ? 'active' : 'inactive',
    displayOrder: Math.max(0, Math.min(10000, Number(service.displayOrder) || 0)),
    turnaround: (service.turnaround || '24 hrs').trim().slice(0, 60),
    deliverables: (service.deliverables || []).slice(0, 8).map((d) => d.slice(0, 120)),
    features: cleanFeatures,
    createdAt: service.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function upsertService(
  service: ServiceItem,
  categories: ServiceCategoryConfig[] = DEFAULT_CATEGORIES
): Promise<void> {
  const payload = buildServiceFirestorePayload(service, categories);
  const path = `services/${payload.id}`;
  try {
    await setDoc(doc(db, 'services', payload.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteServiceItem(serviceId: string): Promise<void> {
  const path = `services/${serviceId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'services', serviceId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchUpdateServicePrices(
  updates: Array<{ service: ServiceItem; newPrice: number }>
): Promise<void> {
  const path = 'services';
  try {
    const batch = writeBatch(db);
    for (const { service, newPrice } of updates) {
      const safePrice = Math.max(0, Math.min(1000000, Number(newPrice) || 0));
      batch.update(doc(db, 'services', service.id), {
        price: safePrice,
        originalPrice: safePrice,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderServices(orderedServices: ServiceItem[]): Promise<void> {
  const path = 'services';
  try {
    const updates = orderedServices
      .map((svc, idx) => ({ id: svc.id, nextOrder: idx + 1, prevOrder: svc.displayOrder }))
      .filter((entry) => entry.prevOrder !== entry.nextOrder);
    if (updates.length === 0) return;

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

export async function updateSiteSettings(settings: SiteSettings): Promise<void> {
  const path = 'settings/site';
  try {
    await setDoc(doc(db, 'settings', 'site'), {
      brandName: settings.brandName.trim().slice(0, 80),
      logoUrl: sanitizePersistedMediaUrl(settings.logoUrl, 1000),
      ownerName: OFFICIAL_OWNER_NAME,
      ownerEmail: OFFICIAL_OWNER_EMAIL,
      ownerProfilePhotoUrl: sanitizePersistedMediaUrl(settings.ownerProfilePhotoUrl, 1000),
      mediaBackups: normalizeMediaBackupsMap(settings.mediaBackups),
      whatsappNumber: settings.whatsappNumber.trim().slice(0, 20),
      whatsappCommunityUrl: resolveWhatsAppCommunityUrl(settings.whatsappCommunityUrl),
      instagramUrl: settings.instagramUrl.trim().slice(0, 300),
      contactEmail: settings.contactEmail.trim().slice(0, 120),
      contactPhone: settings.contactPhone.trim().slice(0, 100),
      contactAddress: settings.contactAddress.trim().slice(0, 250),
      websiteDescription: settings.websiteDescription.trim().slice(0, 600),
      paymentQrUrl: sanitizePersistedMediaUrl(settings.paymentQrUrl, 1000),
      upiId: settings.upiId.trim().slice(0, 100),
      razorpayEnabled: Boolean(settings.razorpayEnabled ?? true),
      razorpayKeyId: (settings.razorpayKeyId || '').trim().slice(0, 100),
      razorpayMerchantName: (settings.razorpayMerchantName || settings.brandName || 'gurudev_designs')
        .trim()
        .slice(0, 100),
      discountPercent: Math.max(0, Math.min(90, Number(settings.discountPercent) || 0)),
      discountFlat: Math.max(0, Math.min(100000, Math.round(Number(settings.discountFlat) || 0))),
      discountLabel: (settings.discountLabel || '').trim().slice(0, 80),
      bannerTitle: settings.bannerTitle.trim().slice(0, 120),
      bannerSubtitle: settings.bannerSubtitle.trim().slice(0, 200),
      bannerImageUrl: sanitizePersistedMediaUrl(settings.bannerImageUrl, 1000),
      sliderImages: normalizeSliderImages(settings.sliderImages),
      galleryImages: normalizeGalleryImages(settings.galleryImages),
      sectionPhotos: normalizeSectionPhotos(settings.sectionPhotos),
      categories: normalizeCategories(settings.categories),
      videoEditingSeeded: Boolean(settings.videoEditingSeeded),
      defaultPricesSeeded:
        typeof settings.defaultPricesSeeded === 'boolean' ? settings.defaultPricesSeeded : true,
      menuVisibility: normalizeMenuVisibility(settings.menuVisibility, DEFAULT_MENU_VISIBILITY),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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
    const existingSettings = await getDoc(doc(db, 'settings', 'site'));
    const prevData = existingSettings.exists()
      ? (existingSettings.data() as Partial<SiteSettings>)
      : {};
    const needsVideoEditingSeed = !prevData.videoEditingSeeded;
    const needsDefaultPricesSeed = !prevData.defaultPricesSeeded;
    const existingDocIds = new Set(existingServices.docs.map((d) => d.id));
    const seedPriceMap = new Map(SEED_SERVICES.map((svc) => [svc.id, svc.price]));

    const prevCategories = normalizeCategoryConfigList(
      prevData.categories || DEFAULT_SITE_SETTINGS.categories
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
      await setDoc(doc(db, 'settings', 'site'), {
        brandName: (prevData.brandName || DEFAULT_SITE_SETTINGS.brandName).trim().slice(0, 80),
        logoUrl: sanitizePersistedMediaUrl(prevData.logoUrl, 1000) || DEFAULT_SITE_SETTINGS.logoUrl,
        ownerName: OFFICIAL_OWNER_NAME,
        ownerEmail: OFFICIAL_OWNER_EMAIL,
        ownerProfilePhotoUrl: sanitizePersistedMediaUrl(prevData.ownerProfilePhotoUrl, 1000),
        mediaBackups: normalizeMediaBackupsMap(prevData.mediaBackups),
        whatsappNumber: (prevData.whatsappNumber || DEFAULT_SITE_SETTINGS.whatsappNumber).trim().slice(0, 20),
        whatsappCommunityUrl: resolveWhatsAppCommunityUrl(prevData.whatsappCommunityUrl),
        instagramUrl: (prevData.instagramUrl || DEFAULT_SITE_SETTINGS.instagramUrl).trim().slice(0, 300),
        contactEmail: (prevData.contactEmail || DEFAULT_SITE_SETTINGS.contactEmail).trim().slice(0, 120),
        contactPhone: (prevData.contactPhone || DEFAULT_SITE_SETTINGS.contactPhone).trim().slice(0, 100),
        contactAddress: (prevData.contactAddress || DEFAULT_SITE_SETTINGS.contactAddress).trim().slice(0, 250),
        websiteDescription: (prevData.websiteDescription || DEFAULT_SITE_SETTINGS.websiteDescription).trim().slice(0, 600),
        paymentQrUrl:
          sanitizePersistedMediaUrl(prevData.paymentQrUrl, 1000) ||
          DEFAULT_SITE_SETTINGS.paymentQrUrl,
        upiId: (prevData.upiId || DEFAULT_SITE_SETTINGS.upiId).trim().slice(0, 100),
        razorpayEnabled: typeof prevData.razorpayEnabled === 'boolean' ? prevData.razorpayEnabled : DEFAULT_SITE_SETTINGS.razorpayEnabled,
        razorpayKeyId: (prevData.razorpayKeyId || DEFAULT_SITE_SETTINGS.razorpayKeyId || '').trim().slice(0, 100),
        razorpayMerchantName: (prevData.razorpayMerchantName || DEFAULT_SITE_SETTINGS.razorpayMerchantName || 'gurudev_designs').trim().slice(0, 100),
        discountPercent: typeof prevData.discountPercent === 'number' ? Math.max(0, Math.min(90, prevData.discountPercent)) : DEFAULT_SITE_SETTINGS.discountPercent,
        discountFlat: typeof prevData.discountFlat === 'number' ? Math.max(0, Math.min(100000, Math.round(prevData.discountFlat))) : DEFAULT_SITE_SETTINGS.discountFlat,
        discountLabel: (prevData.discountLabel || DEFAULT_SITE_SETTINGS.discountLabel || '').trim().slice(0, 80),
        bannerTitle: (prevData.bannerTitle || DEFAULT_SITE_SETTINGS.bannerTitle).trim().slice(0, 120),
        bannerSubtitle: (prevData.bannerSubtitle || DEFAULT_SITE_SETTINGS.bannerSubtitle).trim().slice(0, 200),
        bannerImageUrl: sanitizePersistedMediaUrl(prevData.bannerImageUrl, 1000),
        sliderImages: normalizeSliderImages(prevData.sliderImages),
        galleryImages: normalizeGalleryImages(prevData.galleryImages),
        sectionPhotos: normalizeSectionPhotos(prevData.sectionPhotos),
        categories: normalizeCategories(prevData.categories || DEFAULT_SITE_SETTINGS.categories),
        videoEditingSeeded: true,
        defaultPricesSeeded: true,
        menuVisibility: normalizeMenuVisibility(prevData.menuVisibility, DEFAULT_MENU_VISIBILITY),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedDefaultsIfNeeded');
  }
}
