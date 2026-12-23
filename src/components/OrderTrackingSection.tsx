import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Package,
  PackageCheck,
  PackageSearch,
  Plus,
  Radio,
  ReceiptText,
  Search,
  ShieldAlert,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLoading } from '../context/LoadingContext';
import { useServiceLogos } from '../context/ServiceLogosContext';
import {
  resolveTrackingKeyByOrderId,
  subscribeOrdersByPhoneKey,
  subscribeOrdersByTrackingKeys,
} from '../services/firebaseService';
import type {
  OrderTrackingRecord,
  ServiceItem,
  SiteSettings,
} from '../types/design';
import {
  detectCustomerOrderEvents,
  mergeUniqueCustomerAlerts,
  type CustomerNotificationItem,
} from '../utils/adminStats';
import { normalizeCategoryConfigList } from '../utils/categoryUtils';
import { loadCustomerLocalProfile, saveCustomerLocalProfile } from '../utils/profileUtils';
import {
  buildWhatsAppUrl,
  computePhoneKey,
  createInitialExpandedOrderMap,
  deduplicateTrackingOrders,
  formatPaymentMethodLabel,
  formatPriceINR,
  getStoredTrackingKeys,
  isOrderDetailsExpanded,
  isPaymentSettled,
  isValidIndianWhatsAppNumber,
  normalizeOrderStatus,
  saveAuthorizedTrackingKey,
  toggleExpandedOrderMap,
} from '../utils/orderUtils';
import {
  PREMIUM_ORDER_STATUS_FILTERS,
  buildTimelineSteps,
  computeOrderDashboardCounts,
  extractIndianMobileFromSearch,
  extractOrderIdFromSearchInput,
  getOrderStatusBadgeClass,
  isValidExternalHttpUrl,
  isVideoMediaUrl,
  matchesOrderSearchQuery,
  matchesPremiumStatusFilter,
  resolveOrderCardDisplayFields,
  type PremiumOrderStatusFilter,
} from '../utils/orderTrackingTimeline';
import { playNotificationChime, showBrowserNotification } from '../utils/soundPlayer';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppMediaSubmissionUrl,
} from '../utils/whatsappConfig';
import { resolveAssetUrl } from '../utils/assetUrl';
import { CategoryLogo } from './CategoryLogo';
import {
  DetailedTrackingHistoryView,
  FlipkartOrderDetailsView,
} from './FlipkartOrderDetailsView';
import { BouncingDots, SectionLoader } from './Loaders';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './WhatsAppIcon';

interface OrderTrackingSectionProps {
  initialOrderId?: string;
  initialTrackingKey?: string;
  settings: SiteSettings;
  services?: ServiceItem[];
  onCreateOrder: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

const CUSTOMER_SOUND_KEY = 'gd_customer_sound_on';

function getNotificationBadgeClass(type: CustomerNotificationItem['type']): string {
  if (type === 'Order Cancelled') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (type === 'Order Completed') return 'bg-[#E7F8EE] text-[#15803D] border-[#86EFAC]';
  if (type === 'Payment Verified') return 'bg-[#E7F8EE] text-[#15803D] border-[#86EFAC]';
  return 'bg-[#EEF4FF] text-[#1D4ED8] border-[#93C5FD]';
}

function readOrderIdFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const candidate = params.get('track') || params.get('orderId') || params.get('id') || '';
    return extractOrderIdFromSearchInput(candidate);
  } catch {
    return '';
  }
}

export const OrderTrackingSection: React.FC<OrderTrackingSectionProps> = ({
  initialOrderId = '',
  initialTrackingKey = '',
  settings,
  services = [],
  onCreateOrder,
  backHandlerRef,
}) => {
  const { withLoading } = useLoading();
  const { serviceLogosById } = useServiceLogos();

  const [searchInput, setSearchInput] = useState<string>(
    () => initialOrderId || readOrderIdFromUrl()
  );
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState<string>(
    () => initialOrderId || readOrderIdFromUrl()
  );
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchSuccess, setSearchSuccess] = useState<string | null>(null);
  const [notFoundOrderQuery, setNotFoundOrderQuery] = useState<string | null>(null);

  const [trackingKeys, setTrackingKeys] = useState<string[]>(() => {
    const stored = getStoredTrackingKeys();
    if (initialTrackingKey && !stored.includes(initialTrackingKey)) {
      saveAuthorizedTrackingKey(initialTrackingKey);
      return [initialTrackingKey, ...stored];
    }
    return stored;
  });

  const [searchedPhoneKey, setSearchedPhoneKey] = useState<string | null>(null);
  const [searchedPhoneMobile, setSearchedPhoneMobile] = useState<string>('');
  const [searchedPhoneOrders, setSearchedPhoneOrders] = useState<OrderTrackingRecord[]>([]);
  const [searchedPhoneLoaded, setSearchedPhoneLoaded] = useState<boolean>(true);

  const [keyOrders, setKeyOrders] = useState<OrderTrackingRecord[]>([]);
  const [phoneOrders, setPhoneOrders] = useState<OrderTrackingRecord[]>([]);
  const [keysLoaded, setKeysLoaded] = useState<boolean>(false);
  const [phoneLoaded, setPhoneLoaded] = useState<boolean>(false);

  const [statusFilter, setStatusFilter] = useState<PremiumOrderStatusFilter>('All');
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>(
    createInitialExpandedOrderMap
  );
  const [selectedDetailOrderId, setSelectedDetailOrderId] = useState<string | null>(null);
  const [detailSubView, setDetailSubView] = useState<'details' | 'updates'>('details');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!backHandlerRef) return undefined;
    backHandlerRef.current = () => {
      if (selectedDetailOrderId && detailSubView === 'updates') {
        setDetailSubView('details');
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      }
      if (selectedDetailOrderId) {
        setSelectedDetailOrderId(null);
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, selectedDetailOrderId, detailSubView]);

  const [liveAlerts, setLiveAlerts] = useState<CustomerNotificationItem[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CUSTOMER_SOUND_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const prevOrdersRef = useRef<OrderTrackingRecord[]>([]);
  const autoUrlLookupDoneRef = useRef<string>('');
  const brandName = settings.brandName || 'Gurudev Studio';
  const liveCategories = useMemo(
    () => normalizeCategoryConfigList(settings.categories),
    [settings.categories]
  );

  // Merge live Firebase orders from device tracking keys + saved customer profile phone + searched phone
  const orders = useMemo(
    () => deduplicateTrackingOrders([...keyOrders, ...phoneOrders, ...searchedPhoneOrders]),
    [keyOrders, phoneOrders, searchedPhoneOrders]
  );
  const hasLoadedInitial = keysLoaded && phoneLoaded && searchedPhoneLoaded;

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(CUSTOMER_SOUND_KEY, String(next));
      } catch {
        // storage disabled
      }
      return next;
    });
  };

  const handleToggleExpand = (orderId: string) => {
    setExpandedOrderIds((prev) => toggleExpandedOrderMap(prev, orderId));
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSubmittedSearchQuery('');
    setSearchError(null);
    setSearchSuccess(null);
    setNotFoundOrderQuery(null);
    setSearchedPhoneKey(null);
    setSearchedPhoneMobile('');
    setSearchedPhoneOrders([]);
    setSearchedPhoneLoaded(true);
  };

  useEffect(() => {
    if (initialTrackingKey && !trackingKeys.includes(initialTrackingKey)) {
      saveAuthorizedTrackingKey(initialTrackingKey);
      setTrackingKeys((prev) => [initialTrackingKey, ...prev]);
    }
  }, [initialTrackingKey, trackingKeys]);

  // If URL had ?track=GD-... resolve it directly via Firebase index & subscribe live
  useEffect(() => {
    const fromUrl = (initialOrderId || readOrderIdFromUrl()).trim();
    if (!fromUrl || autoUrlLookupDoneRef.current === fromUrl) return;
    autoUrlLookupDoneRef.current = fromUrl;
    setSearchInput(fromUrl);
    setSubmittedSearchQuery(fromUrl);

    if (orders.some((o) => o.orderId.toUpperCase() === fromUrl.toUpperCase())) {
      setExpandedOrderIds({ [fromUrl]: true });
      return;
    }

    let cancelled = false;
    resolveTrackingKeyByOrderId(fromUrl)
      .then((tk) => {
        if (cancelled) return;
        if (tk) {
          saveAuthorizedTrackingKey(tk);
          setTrackingKeys((prev) => (prev.includes(tk) ? prev : [tk, ...prev]));
          setExpandedOrderIds({ [fromUrl]: true });
          setNotFoundOrderQuery(null);
        } else {
          setNotFoundOrderQuery(fromUrl);
        }
      })
      .catch(() => {
        // Ignore network transient
      });

    return () => {
      cancelled = true;
    };
  }, [initialOrderId, orders]);

  // Live sound & browser alerts when Firebase status updates occur
  useEffect(() => {
    if (!hasLoadedInitial) return;
    if (prevOrdersRef.current.length > 0) {
      const events = detectCustomerOrderEvents(prevOrdersRef.current, orders);
      if (events.length > 0) {
        setLiveAlerts((prev) => mergeUniqueCustomerAlerts(prev, events));
        if (soundEnabled) {
          playNotificationChime();
        }
        events.forEach((ev) => {
          showBrowserNotification(`${brandName} — Order ${ev.orderId}`, ev.message);
        });
      }
    }
    prevOrdersRef.current = orders;
  }, [orders, hasLoadedInitial, soundEnabled, brandName]);

  // Real-time Firestore listener for verified tracking keys stored on device
  useEffect(() => {
    let cancelled = false;
    if (trackingKeys.length === 0) {
      setKeyOrders([]);
      setKeysLoaded(true);
      return undefined;
    }

    const unsubscribe = subscribeOrdersByTrackingKeys(
      trackingKeys,
      (incoming) => {
        if (cancelled) return;
        setKeyOrders(incoming);
        setKeysLoaded(true);
      },
      (err) => {
        if (cancelled) return;
        console.error('[OrderTrackingSection] TrackingKey subscription error:', err);
        setKeysLoaded(true);
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [trackingKeys]);

  // Real-time Firestore listener for saved Profile mobile number (if configured)
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    const profile = loadCustomerLocalProfile();
    if (!profile.mobile || !isValidIndianWhatsAppNumber(profile.mobile)) {
      setPhoneOrders([]);
      setPhoneLoaded(true);
      return undefined;
    }

    computePhoneKey(profile.mobile)
      .then((pk) => {
        if (cancelled) return;
        unsubscribe = subscribeOrdersByPhoneKey(
          pk,
          (incoming) => {
            if (cancelled) return;
            setPhoneOrders(incoming);
            setPhoneLoaded(true);
          },
          (err) => {
            if (cancelled) return;
            console.error('[OrderTrackingSection] PhoneKey subscription error:', err);
            setPhoneLoaded(true);
          }
        );
      })
      .catch(() => {
        if (!cancelled) setPhoneLoaded(true);
      });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // Real-time Firestore listener when customer searches by 10-digit WhatsApp number
  useEffect(() => {
    if (!searchedPhoneKey) {
      setSearchedPhoneOrders([]);
      setSearchedPhoneLoaded(true);
      return undefined;
    }

    let cancelled = false;
    setSearchedPhoneLoaded(false);

    const unsubscribe = subscribeOrdersByPhoneKey(
      searchedPhoneKey,
      (incoming) => {
        if (cancelled) return;
        setSearchedPhoneOrders(incoming);
        setSearchedPhoneLoaded(true);
        if (incoming.length === 0) {
          setNotFoundOrderQuery(searchedPhoneMobile);
          setSearchSuccess(null);
        } else {
          setNotFoundOrderQuery(null);
          setSearchSuccess(
            `${incoming.length} live ${incoming.length === 1 ? 'order' : 'orders'} loaded for ${searchedPhoneMobile}.`
          );
          const existingProfile = loadCustomerLocalProfile();
          if (!existingProfile.mobile) {
            saveCustomerLocalProfile({
              name: existingProfile.name || incoming[0].customerName || '',
              mobile: searchedPhoneMobile,
            });
          }
        }
      },
      (err) => {
        if (cancelled) return;
        console.error('[OrderTrackingSection] Searched phone subscription error:', err);
        setSearchedPhoneLoaded(true);
        setSearchError('ઓર્ડર લોડ કરતી વખતે ખામી સર્જાઈ. કૃપા કરીને ફરી પ્રયાસ કરો.');
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [searchedPhoneKey, searchedPhoneMobile]);

  const handleSearchOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawTrimmed = searchInput.trim();

    if (!rawTrimmed) {
      handleClearSearch();
      setSearchError('કૃપા કરીને Order ID, Order Link અથવા WhatsApp Number દાખલ કરો.');
      return;
    }

    setSearchError(null);
    setSearchSuccess(null);
    setNotFoundOrderQuery(null);
    setStatusFilter('All');

    // 1. Check if input is an Order ID (or URL containing Order ID)
    const extractedId = extractOrderIdFromSearchInput(rawTrimmed);
    if (extractedId) {
      setSearchedPhoneKey(null);
      setSearchedPhoneMobile('');
      setSubmittedSearchQuery(extractedId);

      const existingLocal = orders.find(
        (o) => o.orderId.toUpperCase() === extractedId.toUpperCase()
      );
      if (existingLocal) {
        setExpandedOrderIds({ [existingLocal.orderId]: true });
        setSearchSuccess(`Order ${existingLocal.orderId} મળી ગયો છે!`);
        return;
      }

      setIsSearching(true);
      await withLoading(async () => {
        try {
          const resolvedKey = await resolveTrackingKeyByOrderId(extractedId);
          if (!resolvedKey) {
            setNotFoundOrderQuery(extractedId);
            return;
          }
          saveAuthorizedTrackingKey(resolvedKey);
          setTrackingKeys((prev) =>
            prev.includes(resolvedKey) ? prev : [resolvedKey, ...prev]
          );
          setExpandedOrderIds({ [extractedId]: true });
          setSearchSuccess(`Order ${extractedId} મળી ગયો છે!`);
        } catch (err) {
          console.error('[OrderTrackingSection] Order ID lookup error:', err);
          setSearchError('ઓર્ડર શોધતી વખતે ખામી સર્જાઈ. કૃપા કરીને ફરી પ્રયાસ કરો.');
        } finally {
          setIsSearching(false);
        }
      });
      return;
    }

    // 2. Check if input is a 10-digit WhatsApp Number
    const mobile10 = extractIndianMobileFromSearch(rawTrimmed);
    if (mobile10) {
      setIsSearching(true);
      try {
        const pk = await computePhoneKey(mobile10);
        setSubmittedSearchQuery(mobile10);
        setSearchedPhoneMobile(mobile10);
        setSearchedPhoneKey(pk);
      } catch (err) {
        console.error('[OrderTrackingSection] Phone lookup error:', err);
        setSearchError('WhatsApp નંબર પરથી ઓર્ડર શોધતી વખતે ખામી સર્જાઈ.');
      } finally {
        setIsSearching(false);
      }
      return;
    }

    // 3. Otherwise search loaded orders by Customer Order Link, Service Name, or Customer Name
    setSearchedPhoneKey(null);
    setSearchedPhoneMobile('');
    setSubmittedSearchQuery(rawTrimmed);
    const localProfile = loadCustomerLocalProfile();
    const matched = orders.filter((o) =>
      matchesOrderSearchQuery(o, rawTrimmed, localProfile.mobile)
    );
    if (matched.length === 0) {
      setNotFoundOrderQuery(rawTrimmed);
    } else {
      setNotFoundOrderQuery(null);
      if (matched.length === 1) {
        setExpandedOrderIds({ [matched[0].orderId]: true });
      }
    }
  };

  // Dynamic Firebase Dashboard Summary Counters (Total, Completed, Active)
  const counts = useMemo(() => computeOrderDashboardCounts(orders), [orders]);

  const filterCountMap: Record<PremiumOrderStatusFilter, number> = useMemo(
    () => ({
      All: counts.total,
      Pending: counts.pending,
      'In Progress': counts.inProgress + counts.confirmed,
      Processing: counts.processing,
      Completed: counts.completed,
      Cancelled: counts.cancelled,
    }),
    [counts]
  );

  const localProfile = loadCustomerLocalProfile();
  const activeQuery = (submittedSearchQuery || searchInput).trim();

  const filteredOrders = useMemo(() => {
    if (notFoundOrderQuery) return [];

    let result = orders.filter((o) => matchesPremiumStatusFilter(o.status, statusFilter));

    if (activeQuery) {
      const mobileSearch10 = extractIndianMobileFromSearch(activeQuery);
      if (mobileSearch10 && searchedPhoneKey) {
        // When user actively searched a 10-digit WhatsApp number, display that number's live orders
        result = deduplicateTrackingOrders(searchedPhoneOrders).filter((o) =>
          matchesPremiumStatusFilter(o.status, statusFilter)
        );
      } else {
        result = result.filter((o) =>
          matchesOrderSearchQuery(o, activeQuery, searchedPhoneMobile || localProfile.mobile)
        );
      }
    }
    return result;
  }, [
    notFoundOrderQuery,
    orders,
    statusFilter,
    activeQuery,
    searchedPhoneKey,
    searchedPhoneOrders,
    searchedPhoneMobile,
    localProfile.mobile,
  ]);

  const resolveOrderServiceLogoProps = (order: OrderTrackingRecord) => {
    const matchedService = services.find(
      (s) => s.name.trim().toLowerCase() === order.serviceName.trim().toLowerCase()
    );
    const matchedCategory =
      liveCategories.find((c) => c.id === order.categoryId) ||
      liveCategories.find((c) => c.id === matchedService?.categoryId) ||
      liveCategories.find(
        (c) =>
          c.name.trim().toLowerCase() ===
          (order.serviceCategory || matchedService?.category || '').trim().toLowerCase()
      );

    const dynamicLogo =
      (matchedService?.id ? serviceLogosById[matchedService.id] : undefined) ||
      (matchedCategory?.id ? serviceLogosById[matchedCategory.id] : undefined);

    return {
      category: matchedCategory || {
        id: order.categoryId || matchedService?.categoryId || 'other-designing-services',
        name: order.serviceCategory || matchedService?.category || order.serviceName,
        logoUrl: matchedService?.imageUrl,
      },
      logoOverride: dynamicLogo ?? null,
    };
  };

  const selectedDetailOrder = useMemo(
    () =>
      selectedDetailOrderId
        ? orders.find((o) => o.orderId === selectedDetailOrderId) || null
        : null,
    [orders, selectedDetailOrderId]
  );

  const openOrderDetailsScreen = (orderId: string, view: 'details' | 'updates' = 'details') => {
    setSelectedDetailOrderId(orderId);
    setDetailSubView(view);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (selectedDetailOrder && detailSubView === 'updates') {
    return (
      <DetailedTrackingHistoryView
        order={selectedDetailOrder}
        brandName={brandName}
        settings={settings}
        onBack={() => {
          setDetailSubView('details');
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />
    );
  }

  if (selectedDetailOrder && detailSubView === 'details') {
    return (
      <FlipkartOrderDetailsView
        order={selectedDetailOrder}
        brandName={brandName}
        settings={settings}
        onBack={() => {
          setSelectedDetailOrderId(null);
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
        onSeeAllUpdates={() => {
          setDetailSubView('updates');
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <section
      aria-labelledby="orders-management-title"
      className="min-h-[calc(100vh-110px)] pb-28 md:pb-14 bg-gradient-to-b from-[#EEF4FF] via-[#CEDFFF] to-[#7BA5FF]"
    >
      <div className="max-w-3xl mx-auto px-3.5 sm:px-6 pt-3 sm:pt-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 sr-only">
          <h1 id="orders-management-title">My Orders Dashboard</h1>
        </div>

        {/* 1. THREE WHITE ROUNDED STATISTICS CARDS (TOTAL | COMPLETED | ACTIVE) ON GRADIENT */}
        <div
          data-testid="order-summary-counters"
          className="grid grid-cols-3 gap-2.5 sm:gap-3.5"
        >
          <div className="rounded-[18px] bg-white text-[#121B30] py-3.5 px-2 sm:py-4 sm:px-3 border-[1.5px] border-[#355BB8]/70 shadow-[0_4px_14px_rgba(18,27,48,0.06)] text-center flex flex-col items-center justify-center min-w-0">
            <p
              data-testid="counter-total-orders"
              className="font-display font-extrabold text-2xl sm:text-3xl font-mono-tabular text-[#121B30] leading-none"
            >
              {counts.total}
            </p>
            <span className="mt-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 leading-tight">
              TOTAL
            </span>
          </div>

          <div className="rounded-[18px] bg-white text-[#121B30] py-3.5 px-2 sm:py-4 sm:px-3 border-[1.5px] border-[#355BB8]/70 shadow-[0_4px_14px_rgba(18,27,48,0.06)] text-center flex flex-col items-center justify-center min-w-0">
            <p
              data-testid="counter-completed-orders"
              className="font-display font-extrabold text-2xl sm:text-3xl font-mono-tabular text-[#16A34A] leading-none"
            >
              {counts.completed}
            </p>
            <span className="mt-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 leading-tight">
              COMPLETED
            </span>
          </div>

          <div className="rounded-[18px] bg-white text-[#121B30] py-3.5 px-2 sm:py-4 sm:px-3 border-[1.5px] border-[#355BB8]/70 shadow-[0_4px_14px_rgba(18,27,48,0.06)] text-center flex flex-col items-center justify-center min-w-0">
            <p
              data-testid="counter-active-orders"
              className="font-display font-extrabold text-2xl sm:text-3xl font-mono-tabular text-[#F59E0B] leading-none"
            >
              {counts.active}
            </p>
            <span className="mt-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 leading-tight">
              ACTIVE
            </span>
          </div>
        </div>

        {/* Live Status Notification Banner */}
        {liveAlerts.length > 0 && (
          <div className="space-y-2">
            {liveAlerts.map((alert, alertIndex) => (
              <div
                key={`${alert.id}-${alertIndex}`}
                role="status"
                className={`flex items-center justify-between gap-3 p-3 rounded-2xl border text-xs sm:text-sm font-semibold shadow-xs ${getNotificationBadgeClass(
                  alert.type
                )}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Radio className="w-4 h-4 shrink-0 text-[#4975B9]" aria-hidden="true" />
                  <span className="truncate">
                    <strong>{alert.orderId}:</strong> {alert.message}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLiveAlerts((prev) => prev.filter((a) => a.id !== alert.id))
                  }
                  className="p-1.5 rounded-lg hover:bg-white/60 cursor-pointer shrink-0"
                  aria-label="Dismiss alert"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 2. INLINE SEARCH ROW: WHITE SEARCH INPUT + PURPLE/INDIGO SEARCH BUTTON */}
        <form
          onSubmit={handleSearchOrder}
          data-testid="search-order-id-form"
          className="space-y-2"
        >
          <label htmlFor="order-id-input" className="sr-only">
            Search Order ID or Link
          </label>
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="order-id-input"
                type="text"
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  setNotFoundOrderQuery(null);
                  if (!val.trim()) {
                    handleClearSearch();
                  } else {
                    setSubmittedSearchQuery(val);
                    if (searchError) setSearchError(null);
                    if (searchSuccess) setSearchSuccess(null);
                  }
                }}
                placeholder="Search Order ID or Link..."
                data-testid="order-id-input-field"
                className="w-full h-12 pl-10 pr-9 rounded-[16px] bg-white border-[1.5px] border-[#64748B]/45 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 text-[#121B30] text-sm font-semibold placeholder:font-normal placeholder:text-slate-400 outline-none shadow-[0_4px_12px_rgba(18,27,48,0.05)] transition-all"
                autoComplete="off"
                spellCheck="false"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="w-8 h-8 rounded-full absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#121B30] hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={isSearching}
              data-testid="search-order-id-btn"
              className="h-12 px-5 sm:px-6 rounded-[16px] bg-gradient-to-r from-[#4F46E5] to-[#5B4FE9] hover:brightness-110 active:scale-95 text-white font-display font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 shadow-[0_6px_16px_rgba(79,70,229,0.35)] transition-all"
            >
              {isSearching ? <BouncingDots size="xs" variant="white" /> : <span>Search</span>}
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? 'Mute notification sound' : 'Enable notification sound'}
              title={soundEnabled ? 'Live sound alert ON' : 'Live sound alert OFF'}
              className="w-11 h-12 rounded-[16px] bg-white border-[1.5px] border-[#64748B]/35 hover:border-[#355BB8] text-[#121B30] hidden sm:flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-[0_4px_12px_rgba(18,27,48,0.05)]"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
              )}
            </button>
          </div>

          {searchError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <span>{searchError}</span>
            </div>
          )}

          {searchSuccess && (
            <div
              role="status"
              className="p-3 rounded-xl bg-[#E7F8EE] border border-[#86EFAC] text-[#15803D] text-xs font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
              <span>{searchSuccess}</span>
            </div>
          )}
        </form>

        {/* 3. HORIZONTAL SCROLLABLE STATUS FILTER PILLS: All, Pending, In Progress, Processing, Completed, Cancelled */}
        <div
          aria-label="Order Status Filters"
          className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap"
        >
          {PREMIUM_ORDER_STATUS_FILTERS.map((filterValue) => {
            const active = statusFilter === filterValue;
            const count = filterCountMap[filterValue] || 0;
            return (
              <button
                key={filterValue}
                type="button"
                onClick={() => setStatusFilter(filterValue)}
                data-testid={`status-filter-${filterValue.toLowerCase().replace(/\s+/g, '-')}`}
                className={`min-h-[38px] px-4 sm:px-5 rounded-full text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border-[1.5px] transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-[#121B30] text-white border-[#121B30] shadow-[0_4px_12px_rgba(18,27,48,0.2)]'
                    : 'bg-white text-[#1E293B] border-[#355BB8]/75 hover:border-[#2563EB]'
                }`}
              >
                <span>{filterValue}</span>
                {count > 0 && (
                  <span
                    className={`text-[11px] font-mono-tabular font-extrabold ${
                      active ? 'text-[#93C5FD]' : 'text-[#355BB8]'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 4. ORDER CARDS LIST OR REAL EMPTY STATE */}
        {!hasLoadedInitial ? (
          <SectionLoader
            theme="light"
            size="md"
            message="Firebase માંથી ઓર્ડર લોડ થઈ રહ્યા છે..."
          />
        ) : filteredOrders.length === 0 ? (
          <div
            data-testid="no-orders-placeholder"
            className="bg-white rounded-[24px] p-6 sm:p-10 text-center space-y-4 shadow-[0_10px_28px_rgba(18,27,48,0.08)] border border-white text-[#121B30]"
          >
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-gradient-to-br from-[#EEF4FF] to-[#DCE8FB] text-[#355BB8] mx-auto flex items-center justify-center border border-[#ACC0ED] shadow-inner">
              <PackageSearch className="w-8 h-8 sm:w-10 sm:h-10" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-sm mx-auto">
              <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#121B30]">
                {notFoundOrderQuery || activeQuery
                  ? 'No Order Found'
                  : orders.length === 0
                    ? 'No Orders Yet'
                    : `No ${statusFilter !== 'All' ? statusFilter : ''} Orders Found`}
              </h2>
              <p className="text-xs sm:text-sm text-[#121B30]/65 leading-relaxed">
                {notFoundOrderQuery || activeQuery
                  ? `"${notFoundOrderQuery || activeQuery}" માટે કોઈ ઓર્ડર મળ્યો નથી. કૃપા કરીને યોગ્ય Order ID, Link અથવા WhatsApp Number તપાસો.`
                  : orders.length === 0
                    ? 'હજી સુધી કોઈ ઓર્ડર નથી. નીચે + New Order પર ક્લિક કરી Home Screen પરથી સર્વિસ પસંદ કરો અથવા ઉપર તમારો Order ID નાખો.'
                    : 'અન્ય Status filter પસંદ કરો અથવા search બોક્સ ક્લિયર કરો.'}
              </p>
            </div>

            <div className="pt-1 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                data-testid="create-first-order-btn"
                onClick={onCreateOrder}
                className="h-11 px-6 rounded-full bg-[#121B30] hover:bg-[#1D2D50] text-white font-display font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shadow-md transition-all"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                <span>New Order</span>
              </button>
              {(statusFilter !== 'All' || activeQuery || notFoundOrderQuery) && (
                <button
                  type="button"
                  data-testid="clear-search-filter-btn"
                  onClick={() => {
                    setStatusFilter('All');
                    handleClearSearch();
                  }}
                  className="h-11 px-5 rounded-full bg-[#EEF4FF] hover:bg-[#DCE8FB] border border-[#ACC0ED] text-[#121B30] font-bold text-xs sm:text-sm cursor-pointer"
                >
                  Show All Orders
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3.5" data-testid="live-order-cards-container">
            {filteredOrders.map((order, orderIndex) => {
              const cardKey = order.orderId ? `${order.orderId}-${orderIndex}` : `order-${orderIndex}`;
              const isExpanded = isOrderDetailsExpanded(expandedOrderIds, order.orderId);
              const normalizedStatus = normalizeOrderStatus(order.status);
              const isCancelled = normalizedStatus === 'Cancelled';
              const timelineInfo = buildTimelineSteps(order);
              const display = resolveOrderCardDisplayFields(order, origin);
              const logoProps = resolveOrderServiceLogoProps(order);

              const originalPrice = order.servicePrice ?? display.totalCharge;
              const discountAmount = Math.max(0, order.discountAmount ?? 0);
              const hasDiscount = discountAmount > 0 && display.totalCharge < originalPrice;
              const activePhoneCandidate = searchedPhoneMobile || localProfile.mobile;
              const displayWhatsappNumber =
                activePhoneCandidate &&
                order.maskedMobile &&
                activePhoneCandidate.slice(-4) === order.maskedMobile.slice(-4)
                  ? activePhoneCandidate
                  : order.maskedMobile || '—';

              const uploadedMedia = Array.isArray(order.referencePhotos)
                ? order.referencePhotos.filter(
                    (u): u is string => typeof u === 'string' && u.trim().length > 0
                  )
                : [];

              const whatsappDigits = settings.whatsappNumber || WHATSAPP_SUPPORT_NUMBERS[0].digits;
              const whatsappSendUrl =
                buildWhatsAppMediaSubmissionUrl(whatsappDigits, {
                  brandName,
                  orderId: order.orderId,
                  customerName: order.customerName || 'Customer',
                  serviceName: order.serviceName,
                }) ||
                buildWhatsAppUrl(
                  whatsappDigits,
                  `Hello ${brandName} team, I am sending photos and videos for my order ${order.orderId}.`
                );

              const linkPreviewText = display.customerOrderLink || display.orderLink;

              return (
                <article
                  key={cardKey}
                  data-testid={`order-card-${order.orderId}`}
                  className="bg-white rounded-[24px] shadow-[0_8px_24px_rgba(18,27,48,0.08)] border border-white/90 hover:border-[#ACC0ED] transition-all overflow-hidden text-[#121B30]"
                >
                  {/* COLLAPSED WHITE ROUNDED CARD MATCHING REFERENCE SCREENSHOT */}
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start gap-3.5">
                      <CategoryLogo
                        category={logoProps.category}
                        logoOverride={logoProps.logoOverride}
                        size="medium"
                        disableAnimation
                      />

                      <div className="flex-1 min-w-0 space-y-1.5">
                        {/* Row 1: Service Name + Status Pill Badge */}
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleExpand(order.orderId)}
                            className="min-w-0 text-left cursor-pointer focus:outline-none"
                          >
                            <h2 className="font-display font-extrabold text-[15px] sm:text-base text-[#121B30] leading-snug truncate">
                              {order.serviceName}
                            </h2>
                          </button>

                          <span
                            data-testid={`order-status-badge-${order.orderId}`}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold border shrink-0 ${getOrderStatusBadgeClass(
                              normalizedStatus
                            )}`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                            <span>{normalizedStatus}</span>
                          </span>
                        </div>

                        {/* Row 2: Order Link / Details Preview + Bold Price */}
                        <div className="flex items-center justify-between gap-3">
                          {display.customerOrderLink && isValidExternalHttpUrl(display.customerOrderLink) ? (
                            <a
                              href={display.customerOrderLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs sm:text-[13px] font-medium text-slate-600 hover:text-[#2563EB] hover:underline truncate min-w-0"
                            >
                              {display.customerOrderLink}
                            </a>
                          ) : (
                            <span className="text-xs sm:text-[13px] font-medium text-slate-600 truncate min-w-0">
                              {linkPreviewText}
                            </span>
                          )}

                          <p
                            data-testid={`order-price-${order.orderId}`}
                            className="font-display font-extrabold text-[15px] sm:text-base font-mono-tabular text-[#121B30] shrink-0"
                          >
                            {formatPriceINR(display.totalCharge)}
                          </p>
                        </div>

                        {/* Row 3: #OrderID Tag Pill + Clock Relative Time + Circular Expand Chevron */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F1F5F9] text-[#334155] text-[11px] font-mono-tabular font-bold shrink-0">
                              <ReceiptText className="w-3 h-3 text-[#475569]" aria-hidden="true" />
                              <span>#{order.orderId}</span>
                            </span>

                            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium text-slate-500 truncate">
                              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                              <span>{display.relativeTimeLabel}</span>
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleExpand(order.orderId)}
                            aria-expanded={isExpanded}
                            aria-controls={`expanded-panel-${order.orderId}`}
                            aria-label={isExpanded ? `Collapse order ${order.orderId}` : `Expand order ${order.orderId}`}
                            data-testid={`expand-btn-${order.orderId}`}
                            className="w-8 h-8 rounded-full bg-[#F1F5F9] hover:bg-[#E2E8F0] flex items-center justify-center text-[#334155] shrink-0 transition-colors cursor-pointer"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-300 ease-out ${
                                isExpanded ? 'rotate-180' : 'rotate-0'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SMOOTH CSS ACCORDION: EXPANDED FULL ORDER DETAILS */}
                  <div
                    id={`expanded-panel-${order.orderId}`}
                    aria-hidden={!isExpanded}
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div
                        data-testid={`expanded-details-${order.orderId}`}
                        className="px-4 sm:px-5 pb-5 pt-3 border-t border-[#DCE8FB] space-y-4 bg-gradient-to-b from-[#F8FBFF] to-white"
                      >
                        {/* Order Status Message & Delivery Progress Bar */}
                        <div className="rounded-2xl bg-white border border-[#ACC0ED]/80 p-3.5 space-y-2.5 shadow-2xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#4975B9]">
                                Live Order Status
                              </span>
                              <p
                                data-testid={`order-status-message-${order.orderId}`}
                                className="text-xs sm:text-sm font-bold text-[#121B30] leading-snug"
                              >
                                {display.statusMessage}
                              </p>
                            </div>
                            <span className="font-mono-tabular font-extrabold text-xs sm:text-sm text-[#15803D] shrink-0">
                              {isCancelled ? '0%' : `${timelineInfo.progressPercent}%`}
                            </span>
                          </div>

                          <div
                            className="w-full h-2.5 rounded-full bg-[#E1ECFF] overflow-hidden"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={isCancelled ? 0 : timelineInfo.progressPercent}
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                isCancelled
                                  ? 'bg-rose-400'
                                  : 'bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#16A34A]'
                              }`}
                              style={{
                                width: `${isCancelled ? 0 : timelineInfo.progressPercent}%`,
                              }}
                            />
                          </div>
                        </div>

                        {/* COMPLETE ORDER DETAILS GRID (ALL REQUIRED FIELDS) */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Customer Name
                            </span>
                            <p className="font-bold text-xs sm:text-sm text-[#121B30] break-words">
                              {order.customerName}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              WhatsApp Number
                            </span>
                            <p className="font-mono-tabular font-bold text-xs sm:text-sm text-[#121B30]">
                              {displayWhatsappNumber}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Selected Category
                            </span>
                            <p className="font-bold text-xs sm:text-sm text-[#4975B9]">
                              {order.serviceCategory || logoProps.category.name}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Original Price
                            </span>
                            <p className="font-mono-tabular font-bold text-sm text-[#121B30]">
                              {formatPriceINR(originalPrice)}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Discount
                            </span>
                            <p className="font-mono-tabular font-bold text-sm text-[#15803D]">
                              {hasDiscount ? `-${formatPriceINR(discountAmount)}` : '₹0'}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Final Price
                            </span>
                            <p
                              data-testid={`order-total-charge-${order.orderId}`}
                              className="font-mono-tabular font-extrabold text-sm text-[#15803D]"
                            >
                              {formatPriceINR(display.totalCharge)}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Order Date &amp; Time
                            </span>
                            <p
                              data-testid={`order-datetime-${order.orderId}`}
                              className="font-semibold text-xs text-[#121B30] leading-snug"
                            >
                              {display.dateTimeLabel}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-0.5 col-span-1 sm:col-span-2">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Customer Order Link
                            </span>
                            {display.customerOrderLink ? (
                              isValidExternalHttpUrl(display.customerOrderLink) ? (
                                <a
                                  href={display.customerOrderLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block font-bold text-xs text-[#2563EB] hover:underline break-all"
                                >
                                  {display.customerOrderLink}
                                </a>
                              ) : (
                                <p className="font-semibold text-xs text-[#121B30] break-all">
                                  {display.customerOrderLink}
                                </p>
                              )
                            ) : (
                              <p className="text-xs text-slate-400">Not provided</p>
                            )}
                          </div>
                        </div>

                        {/* Customer Requirements */}
                        {order.requirements && (
                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-1">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#121B30]/55">
                              Customer Requirements
                            </span>
                            <p className="text-xs text-[#121B30] whitespace-pre-line font-medium leading-relaxed">
                              {order.requirements}
                            </p>
                          </div>
                        )}

                        {/* Uploaded Photos / Videos Preview */}
                        {uploadedMedia.length > 0 && (
                          <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 space-y-2">
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#4975B9] inline-flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Uploaded Photos / Videos ({uploadedMedia.length})</span>
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {uploadedMedia.map((mediaUrl, idx) => {
                                const resolvedUrl = resolveAssetUrl(mediaUrl);
                                const isVid = isVideoMediaUrl(resolvedUrl || mediaUrl);
                                return (
                                  <div
                                    key={`${mediaUrl}-${idx}`}
                                    className="rounded-xl border border-[#DCE8FB] bg-[#F8FBFF] overflow-hidden"
                                  >
                                    {isVid ? (
                                      <div className="space-y-1">
                                        <video
                                          src={resolvedUrl || mediaUrl}
                                          controls
                                          playsInline
                                          preload="metadata"
                                          className="w-full h-24 object-cover bg-slate-900"
                                        />
                                        <div className="px-2 pb-1 flex items-center justify-between text-[10px] font-bold text-[#121B30]">
                                          <span className="inline-flex items-center gap-1">
                                            <Video className="w-3 h-3 text-[#4975B9]" aria-hidden="true" />
                                            Video #{idx + 1}
                                          </span>
                                          <a
                                            href={resolvedUrl || mediaUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-[#2563EB] hover:underline"
                                          >
                                            Open
                                          </a>
                                        </div>
                                      </div>
                                    ) : (
                                      <a
                                        href={resolvedUrl || mediaUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block"
                                      >
                                        <SafeImage
                                          src={resolvedUrl || mediaUrl}
                                          alt={`Uploaded media ${idx + 1}`}
                                          className="w-full h-24 object-cover"
                                          fallbackLabel={`Photo #${idx + 1}`}
                                        />
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Payment & Order ID Strip */}
                        <div className="rounded-2xl bg-white border border-[#DCE8FB] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[#121B30]/60 font-semibold">Order ID:</span>
                            <span className="font-mono-tabular font-extrabold text-[#121B30]">
                              {order.orderId}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyText(`id-${order.orderId}`, order.orderId)}
                              aria-label={`Copy Order ID ${order.orderId}`}
                              className="p-1 rounded-lg bg-[#F2F6FE] border border-[#ACC0ED] text-[#4975B9] hover:bg-[#4975B9] hover:text-white cursor-pointer transition-colors"
                            >
                              {copiedKey === `id-${order.orderId}` ? (
                                <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>

                          {order.paymentMethod && (
                            <span
                              data-testid={`order-payment-badge-${order.orderId}`}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                                isPaymentSettled(order.paymentStatus)
                                  ? 'bg-[#E8F8EE] text-[#15803D] border-[#86EFAC]'
                                  : 'bg-[#F2F6FE] text-[#121B30] border-[#ACC0ED]'
                              }`}
                            >
                              {formatPaymentMethodLabel(order.paymentMethod)} ·{' '}
                              {order.paymentStatus || 'Pending'}
                            </span>
                          )}
                        </div>

                        {/* Expanded Footer Buttons: View Details, See All Updates & WhatsApp */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => openOrderDetailsScreen(order.orderId, 'details')}
                            data-testid={`view-details-btn-${order.orderId}`}
                            className="flex-1 min-h-[46px] px-5 rounded-2xl bg-gradient-to-r from-[#121B30] to-[#1E3A8A] hover:from-[#182644] hover:to-[#1D4ED8] text-white font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all active:scale-[0.98]"
                          >
                            <span>View Details</span>
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openOrderDetailsScreen(order.orderId, 'updates')}
                            data-testid={`open-all-updates-btn-${order.orderId}`}
                            className="min-h-[46px] px-4 rounded-2xl bg-[#E8F8EF] hover:bg-[#16A34A] text-[#15803D] hover:text-white border border-[#86EFAC] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                          >
                            <span>See All Updates</span>
                          </button>

                          <a
                            href={whatsappSendUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`whatsapp-submit-btn-${order.orderId}`}
                            className="gd-glow-btn-whatsapp min-h-[46px] px-4 rounded-2xl font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
                          >
                            <WhatsAppIcon animated className="w-5 h-5 shrink-0" />
                            <span>WhatsApp Media</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
