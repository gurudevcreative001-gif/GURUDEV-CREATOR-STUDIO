import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { auth } from '../../lib/firebase';
import {
  deleteOrderRecord,
  resolveStorageUrl,
  updateOrderDetailsByAdmin,
} from '../../services/firebaseService';
import {
  DESIGN_LANGUAGES,
  ORDER_STATUSES,
  PAYMENT_VERIFICATION_STATUSES,
  type DesignLanguage,
  type OrderRecord,
  type OrderStatus,
  type OrderTrackingStage,
  type PaymentVerificationStatus,
  type ServiceItem,
  type SiteSettings,
} from '../../types/design';
import {
  normalizeCategoryConfigList,
  resolveServiceCategoryId,
} from '../../utils/categoryUtils';
import {
  buildWhatsAppUrl,
  formatPaymentMethodLabel,
  formatPriceINR,
  getDeliveryStatusText,
  getLiveOrderStepsState,
  getOrderProgressPercent,
  isCodPaymentMethod,
  isPaymentPending,
  isPaymentSettled,
  normalizeOrderStatus,
} from '../../utils/orderUtils';
import {
  TRACKING_STAGE_LIST,
  TRACKING_STAGE_MAP,
  combineLocalDateAndTimeToIso,
  formatCurrentLocalDateInput,
  formatCurrentLocalTimeInput,
  isValidTrackingStageValue,
  isVideoMediaUrl,
  mapOrderStatusToStage,
  mapStageToOrderStatus,
} from '../../utils/orderTrackingTimeline';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import { BouncingDots } from '../Loaders';
import { OrderTrackingTimeline } from '../OrderTrackingTimeline';

export type AdminOrdersFilterMode =
  | 'ALL'
  | 'PENDING'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'CANCELLED';

export type AdminPaymentFilterMode =
  | 'ALL'
  | 'COD_ONLY'
  | 'PAYMENT VERIFICATION PENDING'
  | 'PAYMENT VERIFIED'
  | 'PAYMENT REJECTED';

interface AdminOrdersPanelProps {
  orders: OrderRecord[];
  services: ServiceItem[];
  settings?: SiteSettings;
  statusFilterMode: AdminOrdersFilterMode;
  viewVariant?: 'orders' | 'bookings' | 'payments';
  focusOrderId?: string | null;
  onClearFocusOrder?: () => void;
  titleOverride?: string;
  onComposeOrderEmail?: (order: OrderRecord) => void;
}

const FILTER_TABS: ReadonlyArray<{ label: string; mode: AdminOrdersFilterMode }> = [
  { label: 'All', mode: 'ALL' },
  { label: 'Pending', mode: 'PENDING' },
  { label: 'Confirmed', mode: 'CONFIRMED' },
  { label: 'In Progress', mode: 'IN_PROGRESS' },
  { label: 'Processing', mode: 'PROCESSING' },
  { label: 'Completed', mode: 'COMPLETED' },
  { label: 'Cancelled', mode: 'CANCELLED' },
];

const PAYMENT_FILTER_TABS: ReadonlyArray<{ label: string; mode: AdminPaymentFilterMode }> = [
  { label: 'All Payments', mode: 'ALL' },
  { label: 'Cash on Delivery (COD)', mode: 'COD_ONLY' },
  { label: 'Pending / Verification', mode: 'PAYMENT VERIFICATION PENDING' },
  { label: 'Paid / Verified', mode: 'PAYMENT VERIFIED' },
  { label: 'Rejected', mode: 'PAYMENT REJECTED' },
];

const QUICK_STATUS_PILLS: Array<{
  label: string;
  status: OrderStatus;
}> = [
  { label: 'Pending', status: 'Pending' },
  { label: 'Confirmed', status: 'Confirmed' },
  { label: 'In Progress', status: 'In Progress' },
  { label: 'Processing', status: 'Processing' },
  { label: 'Completed', status: 'Completed' },
  { label: 'Cancelled', status: 'Cancelled' },
];

const StorageAttachmentPreview: React.FC<{
  urlOrPath: string;
  alt: string;
  label: string;
  imgClassName: string;
  compactDownloadLabel?: string;
}> = ({
  urlOrPath,
  alt,
  label,
  imgClassName,
  compactDownloadLabel = 'Download',
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string>(
    urlOrPath.startsWith('storage://') ? '' : urlOrPath
  );
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    if (!urlOrPath.startsWith('storage://')) {
      setResolvedUrl(urlOrPath);
      setLoadFailed(false);
      return;
    }
    resolveStorageUrl(urlOrPath)
      .then((url) => {
        if (active) {
          setResolvedUrl(url);
          setLoadFailed(false);
        }
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [urlOrPath]);

  const cleanResolvedUrl = resolveAssetUrl(resolvedUrl);
  const isVideoFile = isVideoMediaUrl(cleanResolvedUrl || urlOrPath);

  return (
    <div className="space-y-2">
      {cleanResolvedUrl ? (
        isVideoFile ? (
          <video
            src={cleanResolvedUrl}
            controls
            playsInline
            preload="metadata"
            className={`${imgClassName} bg-slate-900`}
          />
        ) : (
          <img src={cleanResolvedUrl} alt={alt} referrerPolicy="no-referrer" className={imgClassName} />
        )
      ) : (
        <div className="w-full h-28 rounded-lg bg-[#ACC0ED]/25 border border-[#ACC0ED] flex items-center justify-center text-[11px] text-[#000000]/65 px-2 text-center">
          {loadFailed ? (
            'Protected file unavailable'
          ) : (
            <BouncingDots size="xs" variant="blue" label="Loading file..." />
          )}
        </div>
      )}
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="text-[#000000]/75 truncate">{label}</span>
        {cleanResolvedUrl && (
          <a
            href={cleanResolvedUrl}
            target="_blank"
            rel="noopener noreferrer"
            download
            className="text-[#4975B9] hover:text-[#121B30] hover:underline inline-flex items-center gap-1 font-semibold shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {compactDownloadLabel}
          </a>
        )}
      </div>
    </div>
  );
};

function formatOrderTimestamp(ts: unknown): { label: string; isoDate: string } {
  if (!ts || typeof ts !== 'object' || !('toDate' in ts)) {
    return { label: 'Just now', isoDate: '' };
  }
  const d = (ts as { toDate: () => Date }).toDate();
  return {
    label: d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    isoDate: d.toISOString().slice(0, 10),
  };
}

export const AdminOrdersPanel: React.FC<AdminOrdersPanelProps> = ({
  orders,
  services,
  settings,
  statusFilterMode,
  viewVariant = 'orders',
  focusOrderId,
  onClearFocusOrder,
  titleOverride,
  onComposeOrderEmail,
}) => {
  const { withLoading } = useLoading();
  const [activeFilterMode, setActiveFilterMode] =
    useState<AdminOrdersFilterMode>(statusFilterMode);
  const [paymentFilterMode, setPaymentFilterMode] = useState<AdminPaymentFilterMode>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);

  const [editCustomerName, setEditCustomerName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editServiceName, setEditServiceName] = useState('');
  const [editServiceCategory, setEditServiceCategory] = useState('');
  const [editDesignSize, setEditDesignSize] = useState('');
  const [editLanguage, setEditLanguage] = useState<DesignLanguage>('Gujarati');
  const [editRequirements, setEditRequirements] = useState('');
  const [editServicePrice, setEditServicePrice] = useState('0');
  const [editDiscountAmount, setEditDiscountAmount] = useState('0');
  const [editFinalAmount, setEditFinalAmount] = useState('0');
  const [editQuantity, setEditQuantity] = useState('1');
  const [editStartCount, setEditStartCount] = useState('0');
  const [editOrderLink, setEditOrderLink] = useState('');
  const [editStatus, setEditStatus] = useState<OrderStatus>('Pending');
  const [editTrackingStage, setEditTrackingStage] =
    useState<OrderTrackingStage>('order_confirmed');
  const [editTrackingMessage, setEditTrackingMessage] = useState('');
  const [editTrackingDate, setEditTrackingDate] = useState('');
  const [editTrackingTime, setEditTrackingTime] = useState('');
  const [editDeliveryStatus, setEditDeliveryStatus] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentVerificationStatus>(
    'PAYMENT VERIFICATION PENDING'
  );
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [quickBusyOrderId, setQuickBusyOrderId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<OrderRecord | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [checkingRazorpay, setCheckingRazorpay] = useState(false);
  const [razorpayLiveCheck, setRazorpayLiveCheck] = useState<{
    status: string;
    captured: boolean;
    mode: string;
    amountInInr: number;
    method: string;
    orderId: string | null;
  } | null>(null);

  useEffect(() => {
    setActiveFilterMode(statusFilterMode);
  }, [statusFilterMode]);

  useEffect(() => {
    if (!focusOrderId) return;
    const match = orders.find((o) => o.orderId === focusOrderId);
    if (match) {
      openOrderModal(match);
      onClearFocusOrder?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusOrderId, orders]);

  const serviceCategoryByIdOrName = useMemo(() => {
    const map = new Map<string, string>();
    for (const svc of services) {
      if (svc.id && svc.category) map.set(svc.id, svc.category);
      if (svc.name && svc.category) map.set(svc.name.trim().toLowerCase(), svc.category);
    }
    return map;
  }, [services]);

  const liveCategories = useMemo(
    () => normalizeCategoryConfigList(settings?.categories),
    [settings?.categories]
  );

  const resolveOrderCategory = (order: OrderRecord): string => {
    if (order.serviceCategory && order.serviceCategory.trim()) {
      return order.serviceCategory.trim();
    }
    return (
      serviceCategoryByIdOrName.get(order.serviceId) ||
      serviceCategoryByIdOrName.get((order.serviceName || '').trim().toLowerCase()) ||
      'Design Service'
    );
  };

  const resolveOrderCategoryId = (
    order: OrderRecord,
    categoryNameOverride?: string,
    serviceNameOverride?: string
  ): string => {
    const matchedCatByName = categoryNameOverride
      ? liveCategories.find(
          (c) => c.name.trim().toLowerCase() === categoryNameOverride.trim().toLowerCase()
        )
      : undefined;
    if (matchedCatByName) return matchedCatByName.id;
    if (order.categoryId && liveCategories.some((c) => c.id === order.categoryId)) {
      return order.categoryId;
    }
    return resolveServiceCategoryId(
      {
        id: order.serviceId || '',
        serviceId: order.serviceId || '',
        name: serviceNameOverride || order.serviceName || '',
        categoryId: order.categoryId,
        category: categoryNameOverride || resolveOrderCategory(order),
      },
      liveCategories
    );
  };

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      const normalized = normalizeOrderStatus(o.status);
      if (activeFilterMode === 'PENDING' && normalized !== 'Pending') return false;
      if (activeFilterMode === 'CONFIRMED' && normalized !== 'Confirmed') return false;
      if (activeFilterMode === 'IN_PROGRESS' && normalized !== 'In Progress') return false;
      if (activeFilterMode === 'PROCESSING' && normalized !== 'Processing') return false;
      if (activeFilterMode === 'COMPLETED' && normalized !== 'Completed') return false;
      if (activeFilterMode === 'CANCELLED' && normalized !== 'Cancelled') return false;

      if (viewVariant === 'payments' && paymentFilterMode !== 'ALL') {
        const pStatus =
          o.paymentStatus ||
          (isCodPaymentMethod(o.paymentMethod) ? 'Pending' : 'PAYMENT VERIFICATION PENDING');
        if (paymentFilterMode === 'COD_ONLY' && !isCodPaymentMethod(o.paymentMethod)) return false;
        if (paymentFilterMode === 'PAYMENT VERIFICATION PENDING' && !isPaymentPending(pStatus)) {
          return false;
        }
        if (paymentFilterMode === 'PAYMENT VERIFIED' && !isPaymentSettled(pStatus)) return false;
        if (paymentFilterMode === 'PAYMENT REJECTED' && pStatus !== 'PAYMENT REJECTED') return false;
      }

      if (serviceFilter !== 'ALL' && o.serviceId !== serviceFilter) return false;

      if (dateFilter) {
        const { isoDate } = formatOrderTimestamp(o.createdAt);
        if (isoDate !== dateFilter) return false;
      }

      if (q) {
        const matchId = o.orderId.toLowerCase().includes(q);
        const matchMobile = o.mobile.toLowerCase().includes(q);
        const matchName = o.customerName.toLowerCase().includes(q);
        const matchRef = (o.paymentReference || '').toLowerCase().includes(q);
        const matchRzp = (o.razorpayPaymentId || '').toLowerCase().includes(q);
        const matchRzpOrder = (o.razorpayOrderId || '').toLowerCase().includes(q);
        const matchMethod =
          (o.paymentMethod || '').toLowerCase().includes(q) ||
          formatPaymentMethodLabel(o.paymentMethod).toLowerCase().includes(q);
        if (
          !matchId &&
          !matchMobile &&
          !matchName &&
          !matchRef &&
          !matchRzp &&
          !matchRzpOrder &&
          !matchMethod
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    orders,
    activeFilterMode,
    viewVariant,
    paymentFilterMode,
    serviceFilter,
    dateFilter,
    searchTerm,
  ]);

  const paymentSummary = useMemo(() => {
    let totalCollectedInr = 0;
    let razorpayVerifiedCount = 0;
    let razorpayVerifiedInr = 0;
    let pendingVerificationCount = 0;
    let codCount = 0;
    let codCollectedInr = 0;

    for (const o of orders) {
      const normalizedStatus = normalizeOrderStatus(o.status);
      if (normalizedStatus === 'Cancelled') continue;
      const amt =
        typeof o.finalAmount === 'number'
          ? o.finalAmount
          : typeof o.servicePrice === 'number'
            ? o.servicePrice
            : 0;
      const isCod = isCodPaymentMethod(o.paymentMethod);
      const pStatus =
        o.paymentStatus || (isCod ? 'Pending' : 'PAYMENT VERIFICATION PENDING');
      const settled = isPaymentSettled(pStatus);

      if (settled) {
        totalCollectedInr += amt;
      }
      if (isCod) {
        codCount += 1;
        if (settled) codCollectedInr += amt;
      }
      if (!isCod && o.razorpayPaymentId && pStatus === 'PAYMENT VERIFIED') {
        razorpayVerifiedCount += 1;
        razorpayVerifiedInr += amt;
      }
      if (isPaymentPending(pStatus)) {
        pendingVerificationCount += 1;
      }
    }

    return {
      totalCollectedInr,
      razorpayVerifiedCount,
      razorpayVerifiedInr,
      pendingVerificationCount,
      codCount,
      codCollectedInr,
    };
  }, [orders]);

  const openOrderModal = (order: OrderRecord) => {
    const normalized = normalizeOrderStatus(order.status);
    const origPrice = typeof order.servicePrice === 'number' ? order.servicePrice : 0;
    const discountAmt = typeof order.discountAmount === 'number' ? order.discountAmount : 0;
    const finalAmt =
      typeof order.finalAmount === 'number' ? order.finalAmount : Math.max(0, origPrice - discountAmt);

    setSelectedOrder(order);
    setEditCustomerName(order.customerName || '');
    setEditMobile(order.mobile || '');
    setEditServiceName(order.serviceName || '');
    setEditServiceCategory(resolveOrderCategory(order));
    setEditDesignSize(order.designSize || '');
    setEditLanguage(order.language || 'Gujarati');
    setEditRequirements(order.requirements || '');
    setEditServicePrice(String(origPrice));
    setEditDiscountAmount(String(discountAmt));
    setEditFinalAmount(String(finalAmt));
    setEditQuantity(
      String(typeof order.quantity === 'number' && order.quantity >= 1 ? order.quantity : 1)
    );
    setEditStartCount(
      String(typeof order.startCount === 'number' && order.startCount >= 0 ? order.startCount : 0)
    );
    setEditOrderLink(order.orderLink || '');
    setEditStatus(normalized);
    setEditTrackingStage(
      isValidTrackingStageValue(order.trackingStage)
        ? order.trackingStage
        : mapOrderStatusToStage(normalized)
    );
    setEditTrackingMessage('');
    const now = new Date();
    setEditTrackingDate(formatCurrentLocalDateInput(now));
    setEditTrackingTime(formatCurrentLocalTimeInput(now));
    setEditDeliveryStatus(getDeliveryStatusText(normalized));
    setEditPaymentStatus(order.paymentStatus || 'PAYMENT VERIFICATION PENDING');
    setEditNotes(order.adminNotes || '');
    setActionMessage(null);
    setActionError(null);
    setRazorpayLiveCheck(null);
  };

  const handleCheckRazorpayStatus = async () => {
    if (!selectedOrder?.razorpayPaymentId) return;
    setCheckingRazorpay(true);
    setActionMessage(null);
    setRazorpayLiveCheck(null);
    try {
      await withLoading(async () => {
        const idToken = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/payments/razorpay/verify-admin', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken || ''}`,
          },
          body: JSON.stringify({ razorpayPaymentId: selectedOrder.razorpayPaymentId }),
        });
        const data = (await res.json()) as {
          status?: string;
          captured?: boolean;
          mode?: string;
          orderId?: string | null;
          amountInInr?: number;
          method?: string;
          error?: string;
        };
        if (!res.ok) {
          setActionError(data.error || 'Could not query Razorpay payment status.');
        } else {
          setActionError(null);
          setRazorpayLiveCheck({
            status: data.status || 'unknown',
            captured: Boolean(data.captured),
            mode: (data.mode || 'live').toUpperCase(),
            amountInInr: Number(data.amountInInr) || 0,
            method: data.method || 'online',
            orderId: data.orderId || null,
          });
          setActionMessage(
            `Razorpay ${(data.mode || 'live').toUpperCase()} API: status="${data.status}" (${data.captured ? 'Captured' : 'Not Captured'}), amount=₹${data.amountInInr}, method=${data.method || 'online'}`
          );
        }
      }, 'Checking Razorpay payment...');
    } catch (err) {
      setActionError(formatFirestoreUiError(err, 'Unable to contact Razorpay verification endpoint.'));
    } finally {
      setCheckingRazorpay(false);
    }
  };

  const handleQuickPaymentUpdate = async (
    order: OrderRecord,
    nextPaymentStatus: PaymentVerificationStatus
  ) => {
    if (!order.docId) return;
    setQuickBusyOrderId(order.orderId);
    setActionMessage(null);
    setActionError(null);
    try {
      await withLoading(async () => {
        const currentStatus = normalizeOrderStatus(order.status);
        const nextStatus: OrderStatus =
          nextPaymentStatus === 'PAYMENT VERIFIED' && currentStatus === 'Pending'
            ? 'In Progress'
            : currentStatus;
        await updateOrderDetailsByAdmin(order.docId!, order.trackingKey, {
          orderId: order.orderId,
          customerName: order.customerName,
          mobile: order.mobile,
          previousMobile: order.mobile,
          serviceName: order.serviceName,
          categoryId: resolveOrderCategoryId(order),
          serviceCategory: resolveOrderCategory(order),
          servicePrice: order.servicePrice,
          discountAmount: order.discountAmount,
          finalAmount: order.finalAmount,
          designSize: order.designSize,
          language: order.language,
          requirements: order.requirements,
          status: nextStatus,
          deliveryStatus: getDeliveryStatusText(nextStatus),
          paymentStatus: nextPaymentStatus,
          adminNotes: order.adminNotes || '',
        });
        setActionMessage(
          `Payment status updated to "${nextPaymentStatus}" for ${order.orderId} and synced live.`
        );
      }, 'Updating payment status...');
    } catch (err) {
      setActionError(
        formatFirestoreUiError(
          err,
          'Failed to update payment status. Check your connection and owner authorization.'
        )
      );
    } finally {
      setQuickBusyOrderId(null);
    }
  };

  const handleSaveOrderChanges = async (
    overrideStatus?: OrderStatus,
    overridePaymentStatus?: PaymentVerificationStatus,
    feedbackText?: string,
    overrideStage?: OrderTrackingStage
  ) => {
    if (!selectedOrder?.docId) return;
    const nextStage =
      overrideStage ||
      (overrideStatus && overrideStatus !== editStatus
        ? mapOrderStatusToStage(overrideStatus)
        : editTrackingStage);
    const nextStatus = overrideStatus || (overrideStage ? mapStageToOrderStatus(overrideStage) : editStatus);
    const nextPaymentStatus = overridePaymentStatus || editPaymentStatus;
    const stageMeta = TRACKING_STAGE_MAP[nextStage];
    const cleanTrackingMsg = editTrackingMessage.trim();
    const nextDeliveryStatus =
      cleanTrackingMsg ||
      (overrideStage && overrideStage !== editTrackingStage
        ? stageMeta.defaultMessage
        : overrideStatus && overrideStatus !== editStatus
          ? getDeliveryStatusText(overrideStatus)
          : editDeliveryStatus.trim() || stageMeta.defaultMessage || getDeliveryStatusText(nextStatus));

    const parsedServicePrice = Math.max(0, Math.round(Number(editServicePrice) || 0));
    const parsedDiscount = Math.max(0, Math.round(Number(editDiscountAmount) || 0));
    const parsedFinalAmount = Math.max(0, Math.round(Number(editFinalAmount) || 0));
    const parsedQuantity = Math.max(1, Math.min(1000000, Math.round(Number(editQuantity) || 1)));
    const parsedStartCount = Math.max(0, Math.min(100000000, Math.round(Number(editStartCount) || 0)));

    const customTrackingTimestamp = combineLocalDateAndTimeToIso(
      editTrackingDate,
      editTrackingTime
    );
    const resolvedCatId = resolveOrderCategoryId(
      selectedOrder,
      editServiceCategory,
      editServiceName
    );
    setSaving(true);
    setActionMessage(null);
    setActionError(null);
    try {
      await withLoading(async () => {
        const result = await updateOrderDetailsByAdmin(
          selectedOrder.docId!,
          selectedOrder.trackingKey,
          {
            orderId: selectedOrder.orderId,
            customerName: editCustomerName,
            mobile: editMobile,
            previousMobile: selectedOrder.mobile,
            serviceName: editServiceName,
            categoryId: resolvedCatId,
            serviceCategory: editServiceCategory,
            servicePrice: parsedServicePrice,
            discountAmount: parsedDiscount,
            finalAmount: parsedFinalAmount,
            quantity: parsedQuantity,
            startCount: parsedStartCount,
            orderLink: editOrderLink.trim().slice(0, 500),
            designSize: editDesignSize,
            language: editLanguage,
            requirements: editRequirements,
            status: nextStatus,
            trackingStage: nextStage,
            trackingMessage: cleanTrackingMsg,
            ...(customTrackingTimestamp ? { trackingTimestamp: customTrackingTimestamp } : {}),
            deliveryStatus: nextDeliveryStatus,
            paymentStatus: nextPaymentStatus,
            adminNotes: editNotes,
          }
        );

        setEditStatus(result.status);
        setEditTrackingStage(result.trackingStage);
        setEditTrackingMessage('');
        const nowAfter = new Date();
        setEditTrackingDate(formatCurrentLocalDateInput(nowAfter));
        setEditTrackingTime(formatCurrentLocalTimeInput(nowAfter));
        setEditDeliveryStatus(result.deliveryStatus);
        setEditPaymentStatus(nextPaymentStatus);
        setSelectedOrder({
          ...selectedOrder,
          customerName: editCustomerName.trim() || selectedOrder.customerName,
          mobile: editMobile.trim() || selectedOrder.mobile,
          maskedMobile: result.maskedMobile || selectedOrder.maskedMobile,
          phoneKey: result.phoneKey || selectedOrder.phoneKey,
          serviceName: editServiceName.trim() || selectedOrder.serviceName,
          categoryId: resolvedCatId,
          serviceCategory: editServiceCategory.trim() || selectedOrder.serviceCategory,
          servicePrice: parsedServicePrice,
          discountAmount: parsedDiscount,
          finalAmount: parsedFinalAmount,
          quantity: parsedQuantity,
          startCount: parsedStartCount,
          orderLink: editOrderLink.trim().slice(0, 500),
          designSize: editDesignSize.trim() || selectedOrder.designSize,
          language: editLanguage,
          requirements: editRequirements.trim() || selectedOrder.requirements,
          status: result.status,
          trackingStage: result.trackingStage,
          trackingHistory: result.trackingHistory,
          paymentStatus: nextPaymentStatus,
          adminNotes: editNotes,
        });
        setActionMessage(
          feedbackText || 'All Changes Saved Successfully — Order synced live to Customer My Orders.'
        );
      }, 'Saving order changes...');
    } catch (err) {
      setActionError(
        formatFirestoreUiError(
          err,
          'Failed to update order. Check your connection and owner authorization.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete?.docId) return;
    setSaving(true);
    setActionMessage(null);
    setActionError(null);
    try {
      await withLoading(async () => {
        await deleteOrderRecord(
          confirmDelete.docId!,
          confirmDelete.trackingKey,
          confirmDelete.mobile,
          confirmDelete.orderId
        );
        if (selectedOrder?.docId === confirmDelete.docId) {
          setSelectedOrder(null);
        }
        setActionMessage(`Order ${confirmDelete.orderId} deleted permanently.`);
        setConfirmDelete(null);
      }, 'Deleting order...');
    } catch (err) {
      setActionError(
        formatFirestoreUiError(
          err,
          'Failed to delete order. Check your connection and owner authorization.'
        )
      );
      setConfirmDelete(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {titleOverride && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {viewVariant === 'bookings' ? (
              <CalendarClock className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
            ) : viewVariant === 'payments' ? (
              <CreditCard className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
            ) : null}
            <h3 className="font-display font-bold text-xl text-[#000000]">{titleOverride}</h3>
          </div>
          <span className="text-xs font-semibold text-[#000000]/75">
            Showing {filteredOrders.length} of {orders.length} records
          </span>
        </div>
      )}

      {actionMessage && !selectedOrder && (
        <p role="status" className="text-xs font-semibold text-[#000000] bg-[#41D181]/20 border border-[#41D181] rounded-xl px-3.5 py-2">
          {actionMessage}
        </p>
      )}
      {actionError && !selectedOrder && (
        <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2">
          {actionError}
        </p>
      )}

      {/* Payment Overview & Filter Bar (only on Payment Status tab) */}
      {viewVariant === 'payments' && (
        <>
          <div
            data-testid="admin-payments-summary"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3.5 shadow-[0_4px_16px_rgba(18,27,48,0.06)]">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#000000]/60">
                Total Verified Revenue
              </p>
              <p className="font-mono-tabular font-bold text-lg text-[#0F5132] mt-1">
                {formatPriceINR(paymentSummary.totalCollectedInr)}
              </p>
            </div>
            <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3.5 shadow-[0_4px_16px_rgba(18,27,48,0.06)]">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#000000]/60">
                Razorpay Verified
              </p>
              <p className="font-mono-tabular font-bold text-lg text-[#4975B9] mt-1">
                {formatPriceINR(paymentSummary.razorpayVerifiedInr)}
              </p>
              <p className="text-[11px] text-[#000000]/65">
                {paymentSummary.razorpayVerifiedCount} online orders
              </p>
            </div>
            <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3.5 shadow-[0_4px_16px_rgba(18,27,48,0.06)]">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#000000]/60">
                Pending Verification
              </p>
              <p className="font-mono-tabular font-bold text-lg text-amber-800 mt-1">
                {paymentSummary.pendingVerificationCount}
              </p>
              <p className="text-[11px] text-[#000000]/65">Awaiting confirmation</p>
            </div>
            <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3.5 shadow-[0_4px_16px_rgba(18,27,48,0.06)]">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#000000]/60">
                Cash on Delivery
              </p>
              <p className="font-mono-tabular font-bold text-lg text-[#000000] mt-1">
                {formatPriceINR(paymentSummary.codCollectedInr)}
              </p>
              <p className="text-[11px] text-[#000000]/65">
                {paymentSummary.codCount} COD orders
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3 flex flex-wrap items-center gap-2 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
            {PAYMENT_FILTER_TABS.map((tab) => {
              const active = paymentFilterMode === tab.mode;
              return (
                <button
                  key={tab.mode}
                  type="button"
                  onClick={() => setPaymentFilterMode(tab.mode)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#4975B9] border-[#4975B9] text-white shadow-sm'
                      : 'bg-[#ACC0ED]/25 text-[#000000] border-[#ACC0ED] hover:border-[#4975B9]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Status Filter Tabs */}
      <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_TABS.map((tab) => {
            const active = activeFilterMode === tab.mode;
            return (
              <button
                key={tab.mode}
                type="button"
                onClick={() => setActiveFilterMode(tab.mode)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#4975B9] border-[#4975B9] text-white shadow-sm'
                    : 'bg-[#ACC0ED]/25 text-[#000000] border-[#ACC0ED] hover:border-[#4975B9]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search by Order ID/Customer Name, Service Filter, Date Filter */}
      <div className="bg-white border border-[#ACC0ED] rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <div className="relative md:col-span-2 min-w-0">
          <Search
            className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Order ID, Razorpay ID, Customer, Mobile or UTR..."
            aria-label="Search orders"
            className="w-full h-10 pl-10 pr-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/25 shadow-xs"
          />
        </div>

        <select
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          aria-label="Filter by service"
          className="w-full min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] shadow-xs"
        >
          <option value="ALL">All Services</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <div className="flex gap-2 min-w-0">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] shadow-xs"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="px-2.5 h-10 rounded-xl bg-[#ACC0ED]/35 border border-[#ACC0ED] text-xs font-semibold text-[#000000] hover:border-[#4975B9] hover:text-[#4975B9] cursor-pointer shrink-0"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-[#ACC0ED] rounded-2xl p-8 text-center text-[#000000]/70 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          No orders match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const { label } = formatOrderTimestamp(order.createdAt);
            const normalizedStatus = normalizeOrderStatus(order.status);
            const isCod = isCodPaymentMethod(order.paymentMethod);
            const pStatus =
              order.paymentStatus || (isCod ? 'Pending' : 'PAYMENT VERIFICATION PENDING');
            const pSettled = isPaymentSettled(pStatus);
            const catLabel = resolveOrderCategory(order);
            const customerWaUrl = buildWhatsAppUrl(
              order.mobile,
              `Hello ${order.customerName}, update on your gurudev_designs order ${order.orderId} (${order.serviceName}): Order Status is ${normalizedStatus}, Payment Method is ${formatPaymentMethodLabel(order.paymentMethod)}, Payment Status is ${pStatus}.`
            );
            const isQuickBusy = quickBusyOrderId === order.orderId;

            return (
              <div
                key={order.docId || order.orderId}
                data-testid={`admin-order-row-${order.orderId}`}
                className="bg-white border border-[#ACC0ED] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_4px_16px_rgba(18,27,48,0.08)]"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-bold text-[#4975B9]">
                      {order.orderId}
                    </span>
                    <span className="text-[#000000]/30">·</span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                        normalizedStatus === 'Completed'
                          ? 'bg-[#41D181] text-[#000000] border-[#2EBB6C]'
                          : normalizedStatus === 'Cancelled'
                            ? 'bg-slate-100 text-[#000000]/70 border-slate-300'
                            : normalizedStatus === 'Confirmed'
                              ? 'bg-[#4975B9] text-white border-[#4975B9]'
                              : normalizedStatus === 'Pending'
                                ? 'bg-[#ACC0ED]/40 text-[#000000] border-[#ACC0ED]'
                                : 'bg-[#121B30] text-white border-[#121B30]'
                      }`}
                    >
                      {normalizedStatus}
                    </span>
                    <span className="text-[#000000]/30">·</span>
                    {isCod && (
                      <>
                        <span className="px-2 py-0.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1">
                          <Banknote className="w-3 h-3" aria-hidden="true" />
                          COD
                        </span>
                        <span className="text-[#000000]/30">·</span>
                      </>
                    )}
                    <span
                      data-testid={`admin-order-payment-badge-${order.orderId}`}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        pSettled
                          ? 'bg-[#41D181]/25 text-[#000000] border-[#41D181]'
                          : pStatus === 'PAYMENT REJECTED'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-[#ACC0ED]/30 text-[#000000] border-[#4975B9]/40'
                      }`}
                    >
                      {pStatus}
                    </span>
                    <span className="text-[#000000]/30">·</span>
                    <span className="text-[#000000]/65">{label}</span>
                  </div>

                  <p className="font-semibold text-[#000000] text-base">
                    {order.customerName}{' '}
                    <span className="font-mono-tabular text-sm text-[#000000]/65 font-normal">
                      ({order.mobile})
                    </span>
                  </p>

                  <p className="text-xs sm:text-sm text-[#000000]/75">
                    <strong className="text-[#000000]">{order.serviceName}</strong> ({catLabel})
                    {typeof order.servicePrice === 'number'
                      ? ` · MRP: ${formatPriceINR(order.servicePrice)}`
                      : ''}
                    {typeof order.discountAmount === 'number' && order.discountAmount > 0
                      ? ` · Discount: -${formatPriceINR(order.discountAmount)}`
                      : ''}
                    {typeof order.finalAmount === 'number'
                      ? ` · Final: ${formatPriceINR(order.finalAmount)}`
                      : ''}
                    {!isCod && order.paymentReference ? ` · Ref: ${order.paymentReference}` : ''}
                    {` · ${order.designSize} · ${order.language}`}
                  </p>

                  {viewVariant === 'bookings' && order.requirements && (
                    <p className="text-xs text-[#000000] bg-[#ACC0ED]/25 border border-[#ACC0ED] rounded-lg px-2.5 py-1.5 line-clamp-2">
                      Brief: {order.requirements}
                    </p>
                  )}

                  {(viewVariant === 'payments' || order.razorpayPaymentId || order.razorpayOrderId) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                      <span className="px-2 py-0.5 rounded-md bg-[#ACC0ED]/25 border border-[#ACC0ED] text-[#000000] font-medium">
                        Method: {formatPaymentMethodLabel(order.paymentMethod)}
                      </span>
                      {order.razorpayOrderId && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-[#ACC0ED] text-[#000000] font-mono-tabular">
                          RZP Order: {order.razorpayOrderId}
                        </span>
                      )}
                      {order.razorpayPaymentId && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-[#ACC0ED] text-[#000000] font-mono-tabular">
                          Payment ID: {order.razorpayPaymentId}
                        </span>
                      )}
                      {order.razorpaySignature && (
                        <span className="px-2 py-0.5 rounded-md bg-[#41D181]/20 border border-[#2EBB6C] text-[#0F5132] font-bold inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          Signature Verified
                        </span>
                      )}
                      {order.paymentScreenshotUrl && (
                        <span className="px-2 py-0.5 rounded-md bg-[#ACC0ED]/35 border border-[#4975B9]/40 text-[#000000] font-semibold">
                          Screenshot Attached
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isCod ? (
                    pSettled ? (
                      <button
                        type="button"
                        disabled={isQuickBusy}
                        data-testid={`mark-cod-pending-${order.orderId}`}
                        onClick={() => void handleQuickPaymentUpdate(order, 'Pending')}
                        className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                      >
                        {isQuickBusy ? (
                          <BouncingDots size="xs" variant="blue" />
                        ) : (
                          <>
                            <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mark Pending</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isQuickBusy}
                        data-testid={`mark-cod-paid-${order.orderId}`}
                        onClick={() => void handleQuickPaymentUpdate(order, 'Paid')}
                        className="gd-glow-btn-whatsapp px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isQuickBusy ? (
                          <BouncingDots size="xs" variant="blue" />
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mark Paid</span>
                          </>
                        )}
                      </button>
                    )
                  ) : (
                    viewVariant === 'payments' &&
                    pStatus !== 'PAYMENT VERIFIED' && (
                      <button
                        type="button"
                        disabled={isQuickBusy}
                        onClick={() => void handleQuickPaymentUpdate(order, 'PAYMENT VERIFIED')}
                        className="gd-glow-btn-whatsapp px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isQuickBusy ? (
                          <BouncingDots size="xs" variant="blue" />
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Verify</span>
                          </>
                        )}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => openOrderModal(order)}
                    className="gd-glow-btn-royal px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit &amp; Manage
                  </button>

                  <a
                    href={customerWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gd-glow-btn-whatsapp px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    WhatsApp
                  </a>

                  <button
                    type="button"
                    onClick={() => setConfirmDelete(order)}
                    aria-label={`Delete order ${order.orderId}`}
                    className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Detail, Payment Verification & Full Edit Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-order-title"
        >
          <div className="bg-white border border-[#ACC0ED] rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-7 space-y-5 relative shadow-2xl">
            <button
              type="button"
              onClick={() => setSelectedOrder(null)}
              aria-label="Close order details"
              className="absolute top-4 right-4 w-10 h-10 rounded-xl bg-[#ACC0ED]/35 border border-[#ACC0ED] text-[#000000] hover:bg-[#4975B9] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="pr-10">
              <p className="font-mono-tabular text-xs text-[#4975B9] font-bold">
                {selectedOrder.orderId}
              </p>
              <h3 id="admin-order-title" className="font-display font-bold text-xl sm:text-2xl text-[#000000]">
                {editCustomerName || selectedOrder.customerName} —{' '}
                {editServiceName || selectedOrder.serviceName}
              </h3>
              <p className="text-xs text-[#000000]/70 mt-1">
                Progress: {getOrderProgressPercent(editStatus)}% ({editStatus}) · Changes sync live to Customer My Orders.
              </p>
            </div>

            {/* Editable Customer, Service & Pricing Details */}
            <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 space-y-4">
              <h4 className="font-display font-bold text-sm text-[#4975B9]">
                Edit Customer, Service &amp; Price Details
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-name" className="block font-semibold text-[#000000]/80">
                    Customer Name
                  </label>
                  <input
                    id="admin-edit-name"
                    type="text"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-mobile" className="block font-semibold text-[#000000]/80">
                    Mobile Number
                  </label>
                  <input
                    id="admin-edit-mobile"
                    type="tel"
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-service" className="block font-semibold text-[#000000]/80">
                    Service Name
                  </label>
                  <input
                    id="admin-edit-service"
                    type="text"
                    value={editServiceName}
                    onChange={(e) => setEditServiceName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-category" className="block font-semibold text-[#000000]/80">
                    Service Category
                  </label>
                  <input
                    id="admin-edit-category"
                    type="text"
                    value={editServiceCategory}
                    onChange={(e) => setEditServiceCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-size" className="block font-semibold text-[#000000]/80">
                    Design Size
                  </label>
                  <input
                    id="admin-edit-size"
                    type="text"
                    value={editDesignSize}
                    onChange={(e) => setEditDesignSize(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-language" className="block font-semibold text-[#000000]/80">
                    Language
                  </label>
                  <select
                    id="admin-edit-language"
                    value={editLanguage}
                    onChange={(e) => setEditLanguage(e.target.value as DesignLanguage)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  >
                    {DESIGN_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Editable Prices */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-mrp" className="block font-semibold text-[#000000]/80">
                    Original Price (₹)
                  </label>
                  <input
                    id="admin-edit-mrp"
                    type="number"
                    min={0}
                    max={1000000}
                    value={editServicePrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditServicePrice(val);
                      const mrp = Math.max(0, Number(val) || 0);
                      const disc = Math.max(0, Number(editDiscountAmount) || 0);
                      setEditFinalAmount(String(Math.max(0, mrp - disc)));
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-discount" className="block font-semibold text-[#000000]/80">
                    Discount (₹)
                  </label>
                  <input
                    id="admin-edit-discount"
                    type="number"
                    min={0}
                    max={1000000}
                    value={editDiscountAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditDiscountAmount(val);
                      const mrp = Math.max(0, Number(editServicePrice) || 0);
                      const disc = Math.max(0, Number(val) || 0);
                      setEditFinalAmount(String(Math.max(0, mrp - disc)));
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-final" className="block font-semibold text-[#4975B9]">
                    Final Order Price (₹)
                  </label>
                  <input
                    id="admin-edit-final"
                    type="number"
                    min={0}
                    max={1000000}
                    value={editFinalAmount}
                    onChange={(e) => setEditFinalAmount(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border-2 border-[#4975B9] text-sm font-mono-tabular font-bold text-[#000000] focus:outline-none focus:border-[#121B30]"
                  />
                </div>
              </div>

              {/* Editable Quantity & Start Count */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-quantity" className="block font-semibold text-[#000000]/80">
                    Quantity
                  </label>
                  <input
                    id="admin-edit-quantity"
                    data-testid="admin-edit-quantity"
                    type="number"
                    min={1}
                    max={1000000}
                    value={editQuantity}
                    onChange={(e) => setEditQuantity(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label htmlFor="admin-edit-start-count" className="block font-semibold text-[#000000]/80">
                    Start Count
                  </label>
                  <input
                    id="admin-edit-start-count"
                    data-testid="admin-edit-start-count"
                    type="number"
                    min={0}
                    max={100000000}
                    value={editStartCount}
                    onChange={(e) => setEditStartCount(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <label htmlFor="admin-edit-order-link" className="block font-semibold text-[#000000]/80">
                  Customer Order Link
                </label>
                <input
                  id="admin-edit-order-link"
                  data-testid="admin-edit-order-link"
                  type="text"
                  maxLength={500}
                  value={editOrderLink}
                  onChange={(e) => setEditOrderLink(e.target.value)}
                  placeholder="https://instagram.com/..., Google Drive link, or reference URL"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>

              <div className="space-y-1 text-xs">
                <label htmlFor="admin-edit-requirements" className="block font-semibold text-[#000000]/80">
                  Order Requirements
                </label>
                <textarea
                  id="admin-edit-requirements"
                  rows={2}
                  value={editRequirements}
                  onChange={(e) => setEditRequirements(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
            </div>

            {/* Payment Verification Panel */}
            <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display font-bold text-sm text-[#4975B9]">
                  Payment Verification Details
                </h4>
                <select
                  value={editPaymentStatus}
                  onChange={(e) =>
                    setEditPaymentStatus(e.target.value as PaymentVerificationStatus)
                  }
                  aria-label="Payment Status"
                  className="h-9 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                >
                  {PAYMENT_VERIFICATION_STATUSES.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-[#000000]/65">Payment Method</p>
                  <p data-testid="admin-modal-payment-method" className="font-semibold text-[#000000]">
                    {formatPaymentMethodLabel(selectedOrder.paymentMethod)}
                  </p>
                </div>
                <div>
                  <p className="text-[#000000]/65">Payable Amount (INR)</p>
                  <p
                    data-testid="admin-modal-payment-amount"
                    className="font-mono-tabular text-sm font-bold text-[#121B30]"
                  >
                    {formatPriceINR(Number(editFinalAmount) || 0)}
                    {Number(editDiscountAmount) > 0 && (
                      <span className="ml-1.5 text-[11px] font-normal text-[#0F5132]">
                        (Saved {formatPriceINR(Number(editDiscountAmount))})
                      </span>
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[#000000]/65">
                    {isCodPaymentMethod(selectedOrder.paymentMethod)
                      ? 'Collection Mode'
                      : 'Payment Reference / UTR'}
                  </p>
                  <p className="font-mono-tabular text-sm font-bold text-[#000000] break-all">
                    {isCodPaymentMethod(selectedOrder.paymentMethod)
                      ? 'Pay on Delivery (Cash / UPI)'
                      : selectedOrder.paymentReference || 'Not entered'}
                  </p>
                </div>
                {selectedOrder.razorpayOrderId && (
                  <div>
                    <p className="text-[#000000]/65">Razorpay Order ID</p>
                    <p
                      data-testid="admin-modal-rzp-order-id"
                      className="font-mono-tabular text-xs text-[#000000] font-semibold break-all"
                    >
                      {selectedOrder.razorpayOrderId}
                    </p>
                  </div>
                )}
                {selectedOrder.razorpayPaymentId && (
                  <div>
                    <p className="text-[#000000]/65">Razorpay Payment ID</p>
                    <p
                      data-testid="admin-modal-rzp-payment-id"
                      className="font-mono-tabular text-xs text-[#000000] font-semibold break-all"
                    >
                      {selectedOrder.razorpayPaymentId}
                    </p>
                  </div>
                )}
                {(selectedOrder.razorpayOrderId || selectedOrder.razorpayPaymentId) && (
                  <div>
                    <p className="text-[#000000]/65">Gateway Signature Check</p>
                    {selectedOrder.razorpaySignature ? (
                      <span
                        data-testid="admin-modal-rzp-signature-badge"
                        className="inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-md bg-[#41D181]/25 border border-[#2EBB6C] text-[#0F5132] text-[11px] font-bold"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Verified (HMAC-SHA256)
                      </span>
                    ) : (
                      <span className="inline-block mt-0.5 text-xs font-semibold text-amber-800">
                        Not signed
                      </span>
                    )}
                  </div>
                )}
              </div>

              {razorpayLiveCheck && (
                <div
                  data-testid="admin-modal-rzp-live-result"
                  className="rounded-xl bg-white border border-[#41D181] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#121B30] text-white font-bold uppercase tracking-wider text-[10px]">
                      {razorpayLiveCheck.mode}
                    </span>
                    <span className="font-bold text-[#0F5132]">
                      Status: {razorpayLiveCheck.status} ({razorpayLiveCheck.captured ? 'Captured' : 'Not Captured'})
                    </span>
                    <span className="font-mono-tabular text-[#000000]/80">
                      Amount: {formatPriceINR(razorpayLiveCheck.amountInInr)} · Method: {razorpayLiveCheck.method}
                    </span>
                  </div>
                  {razorpayLiveCheck.orderId && (
                    <span className="font-mono-tabular text-[11px] text-[#000000]/70">
                      Order: {razorpayLiveCheck.orderId}
                    </span>
                  )}
                </div>
              )}

              {selectedOrder.paymentScreenshotUrl && (
                <div className="space-y-2">
                  <p className="text-xs text-[#000000]/75 font-medium">Customer Payment Screenshot</p>
                  <div className="max-w-xs">
                    <StorageAttachmentPreview
                      urlOrPath={selectedOrder.paymentScreenshotUrl}
                      alt="Customer Payment Screenshot"
                      label="Payment Proof"
                      imgClassName="w-40 h-40 object-contain rounded-xl bg-white border border-[#ACC0ED]"
                      compactDownloadLabel="View / Download Screenshot"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-2 border-t border-[#ACC0ED]">
                {isCodPaymentMethod(selectedOrder.paymentMethod) ? (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      data-testid="admin-modal-mark-cod-paid"
                      onClick={() =>
                        handleSaveOrderChanges(
                          editStatus,
                          'Paid',
                          'COD payment marked as Paid and synced live to customer My Orders.'
                        )
                      }
                      className="gd-glow-btn-whatsapp min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Mark COD as Paid
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      data-testid="admin-modal-mark-cod-pending"
                      onClick={() =>
                        handleSaveOrderChanges(
                          editStatus,
                          'Pending',
                          'COD payment marked as Pending and synced live to customer My Orders.'
                        )
                      }
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <Banknote className="w-4 h-4" aria-hidden="true" />
                      Mark COD as Pending
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        handleSaveOrderChanges(
                          editStatus === 'Pending' ? 'In Progress' : editStatus,
                          'PAYMENT VERIFIED',
                          'Payment verified and synced live to customer My Orders.'
                        )
                      }
                      className="gd-glow-btn-whatsapp min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Verify Payment
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        handleSaveOrderChanges(
                          'Pending',
                          'PAYMENT REJECTED',
                          'Payment marked as REJECTED.'
                        )
                      }
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      Reject Payment
                    </button>
                    {selectedOrder.razorpayPaymentId && (
                      <button
                        type="button"
                        disabled={checkingRazorpay}
                        onClick={handleCheckRazorpayStatus}
                        className="gd-glow-btn-blue min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {checkingRazorpay ? (
                          <BouncingDots size="xs" variant="blue" label="Checking..." />
                        ) : (
                          <>
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Verify Razorpay API</span>
                          </>
                        )}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {(selectedOrder.designText || selectedOrder.specialInstructions) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white border border-[#ACC0ED] rounded-2xl p-4 text-sm shadow-xs">
                <div>
                  <p className="text-xs text-[#4975B9] font-semibold mb-1">Text to Include</p>
                  <p className="text-[#000000] whitespace-pre-wrap">
                    {selectedOrder.designText || 'None provided'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#4975B9] font-semibold mb-1">Special Instructions</p>
                  <p className="text-[#000000]">
                    {selectedOrder.specialInstructions || 'None'}
                  </p>
                </div>
              </div>
            )}

            {(selectedOrder.referencePhotos.length > 0 || selectedOrder.logoUrl) && (
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-[#000000]">Uploaded Reference Files &amp; Logo</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {selectedOrder.referencePhotos.map((url, idx) => (
                    <div
                      key={url}
                      className="bg-white border border-[#ACC0ED] rounded-xl p-2 shadow-xs"
                    >
                      <StorageAttachmentPreview
                        urlOrPath={url}
                        alt={`Reference ${idx + 1}`}
                        label={`Ref #${idx + 1}`}
                        imgClassName="w-full h-28 object-cover rounded-lg"
                      />
                    </div>
                  ))}
                  {selectedOrder.logoUrl && (
                    <div className="bg-white border border-[#ACC0ED] rounded-xl p-2 shadow-xs">
                      <StorageAttachmentPreview
                        urlOrPath={selectedOrder.logoUrl}
                        alt="Customer Logo"
                        label="Logo"
                        imgClassName="w-full h-28 object-contain rounded-lg bg-[#ACC0ED]/25"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 6-Stage Live Order Tracking Timeline Controls */}
            <div className="space-y-3 pt-2 border-t border-[#ACC0ED]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#121B30]">
                    Live 6-Stage Order Tracking Timeline Control
                  </p>
                  <p className="text-[11px] text-[#000000]/65">
                    દરેક Stage Update History માં સુરક્ષિત રહેશે — જૂની વિગત કે Timestamp ક્યારેય Delete થશે નહીં.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#41D181]/20 border border-[#2EBB6C]/50 text-[#0F5132] text-[10px] font-bold">
                  {TRACKING_STAGE_MAP[editTrackingStage].stepNumber}/6 • {TRACKING_STAGE_MAP[editTrackingStage].shortLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TRACKING_STAGE_LIST.map((stageItem) => {
                  const isSelected = editTrackingStage === stageItem.stage;
                  return (
                    <button
                      key={stageItem.stage}
                      type="button"
                      disabled={saving}
                      data-testid={`admin-stage-btn-${stageItem.stage}`}
                      onClick={() => {
                        setEditTrackingStage(stageItem.stage);
                        setEditStatus(stageItem.mappedStatus);
                        setEditDeliveryStatus(stageItem.defaultMessage);
                      }}
                      className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer disabled:opacity-60 flex items-start gap-2.5 ${
                        isSelected
                          ? 'bg-[#121B30] text-white border-[#121B30] shadow-xs'
                          : 'bg-white text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9] hover:bg-[#F4F8FF]'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                          isSelected
                            ? 'bg-[#41D181] text-[#121B30]'
                            : 'bg-[#ACC0ED]/40 text-[#121B30]'
                        }`}
                      >
                        {stageItem.stepNumber}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-snug">
                          {stageItem.title}
                        </span>
                        <span
                          className={`block text-[10px] mt-0.5 leading-snug ${
                            isSelected ? 'text-white/75' : 'text-[#000000]/60'
                          }`}
                        >
                          Status: {stageItem.mappedStatus}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#F4F8FF] border border-[#ACC0ED] rounded-xl p-3 space-y-2.5">
                <label
                  htmlFor="admin-tracking-stage-msg"
                  className="block text-xs font-bold text-[#121B30]"
                >
                  Custom Gujarati Message, Date &amp; Time (Saved to Tracking History)
                </label>
                <input
                  id="admin-tracking-stage-msg"
                  data-testid="admin-tracking-message-input"
                  type="text"
                  maxLength={240}
                  value={editTrackingMessage}
                  onChange={(e) => setEditTrackingMessage(e.target.value)}
                  placeholder={`e.g. ${TRACKING_STAGE_MAP[editTrackingStage].defaultMessage}`}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                  <div className="space-y-1">
                    <label htmlFor="admin-tracking-date" className="block text-[10px] font-bold text-[#121B30]/75 uppercase tracking-wider">
                      Date
                    </label>
                    <input
                      id="admin-tracking-date"
                      data-testid="admin-tracking-date-input"
                      type="date"
                      value={editTrackingDate}
                      onChange={(e) => setEditTrackingDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-tracking-time" className="block text-[10px] font-bold text-[#121B30]/75 uppercase tracking-wider">
                      Time
                    </label>
                    <input
                      id="admin-tracking-time"
                      data-testid="admin-tracking-time-input"
                      type="time"
                      value={editTrackingTime}
                      onChange={(e) => setEditTrackingTime(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    data-testid="admin-push-stage-btn"
                    onClick={() => {
                      const stageMeta = TRACKING_STAGE_MAP[editTrackingStage];
                      void handleSaveOrderChanges(
                        stageMeta.mappedStatus,
                        editPaymentStatus,
                        `Stage "${stageMeta.shortLabel}" added to tracking history and synced live.`,
                        editTrackingStage
                      );
                    }}
                    className="h-10 px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    Update Timeline Live
                  </button>
                </div>
              </div>

              <OrderTrackingTimeline order={selectedOrder} compact />
            </div>

            {/* 1-Click Live Status & Progress Update */}
            <div className="space-y-2 pt-2 border-t border-[#ACC0ED]">
              <p className="text-xs font-semibold text-[#4975B9]">
                Quick Live Status &amp; Progress Update (Syncs Instantly to Customer My Orders)
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_STATUS_PILLS.map((pill) => {
                  const isCurrent = editStatus === pill.status;
                  return (
                    <button
                      key={pill.label}
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        const mappedStage = mapOrderStatusToStage(pill.status);
                        setEditStatus(pill.status);
                        setEditTrackingStage(mappedStage);
                        setEditDeliveryStatus(getDeliveryStatusText(pill.status));
                        void handleSaveOrderChanges(
                          pill.status,
                          editPaymentStatus,
                          `Order updated to "${pill.label}" and synced live to customer.`,
                          mappedStage
                        );
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                        isCurrent
                          ? 'bg-[#4975B9] text-white border-[#4975B9] shadow-xs'
                          : 'bg-white text-[#000000] border-[#ACC0ED] hover:border-[#4975B9]'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Status, Progress Message & Internal Admin Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#ACC0ED]">
              <div className="space-y-1.5 min-w-0">
                <label htmlFor="admin-status-select" className="block text-xs font-semibold text-[#000000]/80">
                  Order Status (Live synced to My Orders)
                </label>
                <select
                  id="admin-status-select"
                  value={editStatus}
                  onChange={(e) => {
                    const nextSt = e.target.value as OrderStatus;
                    setEditStatus(nextSt);
                    setEditTrackingStage(mapOrderStatusToStage(nextSt));
                    setEditDeliveryStatus(getDeliveryStatusText(nextSt));
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                >
                  {ORDER_STATUSES.map((st) => {
                    const stepLabel = getLiveOrderStepsState(st, editPaymentStatus).friendlyLabel;
                    return (
                      <option key={st} value={st}>
                        {st} ({stepLabel})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <label htmlFor="admin-progress-msg" className="block text-xs font-semibold text-[#000000]/80">
                  Customer Progress Status Message
                </label>
                <input
                  id="admin-progress-msg"
                  type="text"
                  maxLength={120}
                  value={editDeliveryStatus}
                  onChange={(e) => setEditDeliveryStatus(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="admin-notes-input" className="block text-xs font-semibold text-[#000000]/80">
                  Internal Admin Notes
                </label>
                <textarea
                  id="admin-notes-input"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Designer assigned, payment ref verification, revision notes..."
                  className="w-full p-2.5 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
                />
              </div>
            </div>

            {actionMessage && (
              <p role="status" className="text-xs font-semibold text-[#000000] bg-[#41D181]/20 border border-[#41D181] rounded-xl px-3 py-2">{actionMessage}</p>
            )}
            {actionError && (
              <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{actionError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildWhatsAppUrl(
                    editMobile || selectedOrder.mobile,
                    `Hello ${editCustomerName || selectedOrder.customerName}, regarding your gurudev_designs Order ${selectedOrder.orderId} (${editServiceName || selectedOrder.serviceName}), Order Status: ${editStatus}, Payment Status: ${editPaymentStatus}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-glow-btn-whatsapp px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  Chat with Customer
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>

                {onComposeOrderEmail && (
                  <button
                    type="button"
                    data-testid="admin-modal-gmail-btn"
                    onClick={() => {
                      const orderForDraft = {
                        ...selectedOrder,
                        customerName: editCustomerName || selectedOrder.customerName,
                        serviceName: editServiceName || selectedOrder.serviceName,
                        status: editStatus,
                        paymentStatus: editPaymentStatus,
                      };
                      setSelectedOrder(null);
                      onComposeOrderEmail(orderForDraft);
                    }}
                    className="gd-glow-btn-blue px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" aria-hidden="true" />
                    <span>Email Client (Gmail)</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleSaveOrderChanges()}
                disabled={saving}
                className="gd-glow-btn-royal px-6 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 min-w-[175px]"
              >
                {saving ? (
                  <BouncingDots size="xs" variant="white" label="Saving..." />
                ) : (
                  'Save Order Changes'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-order-title"
        >
          <div className="bg-white border border-[#ACC0ED] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 id="delete-order-title" className="font-display font-bold text-lg text-[#000000]">
              Delete Order {confirmDelete.orderId}?
            </h3>
            <p className="text-sm text-[#000000]/75">
              This will permanently remove the order for <strong className="text-[#000000]">{confirmDelete.customerName}</strong> and its tracking record.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="gd-glow-btn-blue px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm"
              >
                {saving ? (
                  <BouncingDots size="xs" variant="white" label="Deleting..." />
                ) : (
                  'Confirm Delete'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
