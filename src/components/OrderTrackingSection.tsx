import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  PackageSearch,
  Plus,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLoading } from '../context/LoadingContext';
import {
  resolveTrackingKeyByOrderId,
  subscribeOrdersByTrackingKeys,
} from '../services/firebaseService';
import {
  ORDER_STATUSES,
  type OrderStatus,
  type OrderStatusFilter,
  type OrderTrackingRecord,
  type ServiceItem,
  type SiteSettings,
} from '../types/design';
import {
  detectCustomerOrderEvents,
  mergeUniqueCustomerAlerts,
  type CustomerNotificationItem,
} from '../utils/adminStats';
import {
  buildWhatsAppUrl,
  createInitialExpandedOrderMap,
  deduplicateTrackingOrders,
  formatPaymentMethodLabel,
  formatPriceINR,
  getDeliveryStatusText,
  getLiveOrderStepsState,
  getOrderProgressPercent,
  getStoredTrackingKeys,
  isOrderDetailsExpanded,
  isPaymentSettled,
  isValidOrderIdFormat,
  normalizeOrderStatus,
  saveAuthorizedTrackingKey,
  toggleExpandedOrderMap,
} from '../utils/orderUtils';
import { playNotificationChime, showBrowserNotification } from '../utils/soundPlayer';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppMediaSubmissionUrl,
} from '../utils/whatsappConfig';
import { BouncingDots, SectionLoader } from './Loaders';
import { WhatsAppIcon } from './WhatsAppIcon';

interface OrderTrackingSectionProps {
  initialOrderId?: string;
  initialTrackingKey?: string;
  settings: SiteSettings;
  services?: ServiceItem[];
  onCreateOrder: () => void;
}

const CUSTOMER_SOUND_KEY = 'gd_customer_sound_on';
const STATUS_FILTER_OPTIONS: ReadonlyArray<OrderStatusFilter> = [
  'All',
  ...ORDER_STATUSES,
];

function formatDate(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return String(ts);
}

function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-[#41D181] text-[#000000] border-transparent shadow-xs';
    case 'Confirmed':
      return 'bg-[#41D181]/25 text-[#000000] border-[#41D181] shadow-xs';
    case 'Processing':
      return 'bg-[#121B30] text-white border-transparent';
    case 'In Progress':
      return 'bg-[#4975B9] text-white border-transparent';
    case 'Cancelled':
      return 'bg-slate-100 text-slate-700 border-slate-300';
    case 'Pending':
    default:
      return 'bg-[#ACC0ED]/35 text-[#000000] border-[#4975B9]/40 shadow-xs';
  }
}

function getNotificationBadgeClass(type: CustomerNotificationItem['type']): string {
  if (type === 'Order Cancelled') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (type === 'Order Completed') return 'bg-[#41D181]/25 text-[#000000] border-[#41D181]';
  if (type === 'Payment Verified') return 'bg-[#41D181]/20 text-[#000000] border-[#41D181]';
  return 'bg-[#ACC0ED]/35 text-[#000000] border-[#ACC0ED]';
}

export const OrderTrackingSection: React.FC<OrderTrackingSectionProps> = ({
  initialOrderId = '',
  initialTrackingKey = '',
  settings,
  services = [],
  onCreateOrder,
}) => {
  const { withLoading } = useLoading();
  // Search input state
  const [searchInput, setSearchInput] = useState<string>(initialOrderId);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchSuccess, setSearchSuccess] = useState<string | null>(null);

  // Active tracking keys subscribed via Firestore onSnapshot
  const [trackingKeys, setTrackingKeys] = useState<string[]>(() => {
    const stored = getStoredTrackingKeys();
    if (initialTrackingKey && !stored.includes(initialTrackingKey)) {
      saveAuthorizedTrackingKey(initialTrackingKey);
      return [initialTrackingKey, ...stored];
    }
    return stored;
  });

  // Live order records from Firestore
  const [orders, setOrders] = useState<OrderTrackingRecord[]>([]);
  const [hasLoadedInitial, setHasLoadedInitial] = useState<boolean>(false);

  // Filter and card UI states (detailsExpanded = false by default for all cards)
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>('All');
  const [cardFilterQuery, setCardFilterQuery] = useState<string>('');
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>(
    createInitialExpandedOrderMap
  );
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Sound and live status alerts
  const [liveAlerts, setLiveAlerts] = useState<CustomerNotificationItem[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(CUSTOMER_SOUND_KEY);
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  const prevOrdersRef = useRef<OrderTrackingRecord[]>([]);
  const brandName = settings.brandName || 'Gurudev Studio';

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

  // Toggle detail card accordion
  const handleToggleExpand = (orderId: string) => {
    setExpandedOrderIds((prev) => toggleExpandedOrderMap(prev, orderId));
  };

  // Copy Order ID with visual feedback
  const handleCopyOrderId = async (orderId: string) => {
    try {
      await navigator.clipboard.writeText(orderId);
      setCopiedOrderId(orderId);
      setTimeout(() => setCopiedOrderId(null), 2000);
    } catch {
      // clipboard blocked
    }
  };

  // Auto-subscribe initial tracking key if provided
  useEffect(() => {
    if (initialTrackingKey && !trackingKeys.includes(initialTrackingKey)) {
      saveAuthorizedTrackingKey(initialTrackingKey);
      setTrackingKeys((prev) => [initialTrackingKey, ...prev]);
    }
  }, [initialTrackingKey, trackingKeys]);

  // Subscribe to live order updates via Firestore onSnapshot
  useEffect(() => {
    const activeKeys = trackingKeys;
    let cancelled = false;

    if (activeKeys.length === 0) {
      setOrders([]);
      setHasLoadedInitial(true);
      return undefined;
    }

    const unsubscribe = subscribeOrdersByTrackingKeys(
      activeKeys,
      (incoming) => {
        if (cancelled) return;
        const deduped = deduplicateTrackingOrders(incoming);

        // Detect real-time updates and trigger chime + browser alert
        if (prevOrdersRef.current.length > 0) {
          const events = detectCustomerOrderEvents(prevOrdersRef.current, deduped);
          if (events.length > 0) {
            setLiveAlerts((prev) => mergeUniqueCustomerAlerts(prev, events));
            if (soundEnabled) {
              playNotificationChime();
            }
            events.forEach((ev) => {
              showBrowserNotification(
                `Gurudev Studio — Order ${ev.orderId}`,
                ev.message
              );
            });
          }
        }

        prevOrdersRef.current = deduped;
        setOrders(deduped);
        setHasLoadedInitial(true);
      },
      (err) => {
        if (cancelled) return;
        console.error('[OrderTrackingSection] Subscription error:', err);
        setHasLoadedInitial(true);
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [trackingKeys, soundEnabled]);

  // Handle Search Order ID Form Submission
  const handleSearchOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchInput.trim().toUpperCase();

    if (!raw) {
      setSearchError('કૃપા કરીને તમારો Order ID દાખલ કરો (દા.ત. GD-261127-4829).');
      setSearchSuccess(null);
      return;
    }

    if (!isValidOrderIdFormat(raw)) {
      setSearchError('અમાન્ય Order ID ફોર્મેટ. Order ID "GD-" થી શરૂ થવો જોઈએ.');
      setSearchSuccess(null);
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    setSearchSuccess(null);

    await withLoading(async () => {
      try {
        const resolvedTrackingKey = await resolveTrackingKeyByOrderId(raw);
        if (!resolvedTrackingKey) {
          setSearchError(`Order ID "${raw}" મળ્યો નથી. કૃપા કરીને Order ID ચકાસી ફરી પ્રયાસ કરો.`);
        } else {
          saveAuthorizedTrackingKey(resolvedTrackingKey);
          setTrackingKeys((prev) =>
            prev.includes(resolvedTrackingKey) ? prev : [resolvedTrackingKey, ...prev]
          );
          setSearchSuccess(`Order ${raw} સફળતાપૂર્વક મળ્યો! લાઈવ સ્ટેટસ નીચે પ્રદર્શિત છે.`);
          setStatusFilter('All');
        }
      } catch (err) {
        console.error('[OrderTrackingSection] Search error:', err);
        setSearchError('ઓર્ડર શોધતી વખતે ખામી સર્જાઈ. કૃપા કરીને ફરી પ્રયાસ કરો.');
      } finally {
        setIsSearching(false);
      }
    });
  };

  // Compute status counts for filter tabs
  const statusCounts = useMemo(() => {
    const counts: Record<OrderStatusFilter, number> = {
      All: orders.length,
      Pending: 0,
      Confirmed: 0,
      'In Progress': 0,
      Processing: 0,
      Completed: 0,
      Cancelled: 0,
    };
    orders.forEach((o) => {
      const norm = normalizeOrderStatus(o.status);
      if (norm in counts) {
        counts[norm] += 1;
      }
    });
    return counts;
  }, [orders]);

  // Filter orders by active status tab & query
  const filteredOrders = useMemo(() => {
    let result = orders;
    if (statusFilter !== 'All') {
      result = result.filter((o) => normalizeOrderStatus(o.status) === statusFilter);
    }
    if (cardFilterQuery.trim()) {
      const q = cardFilterQuery.trim().toLowerCase();
      result = result.filter(
        (o) =>
          o.orderId.toLowerCase().includes(q) ||
          o.serviceName.toLowerCase().includes(q) ||
          (o.customerName || '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [orders, statusFilter, cardFilterQuery]);

  return (
    <section
      aria-labelledby="live-order-tracking-title"
      className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6"
    >
      {/* Header section with branding and live status indicator */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-[#ACC0ED] space-y-4 text-[#000000]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ACC0ED]/35 border border-[#4975B9]/40 text-[#000000] text-xs font-bold uppercase tracking-wider">
              <span className="w-2.5 h-2.5 rounded-full bg-[#41D181] gd-icon-blink-glow-green" />
              Real-Time Firestore Sync
            </div>
            <h1
              id="live-order-tracking-title"
              className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]"
            >
              LIVE ORDER TRACKING
            </h1>
            <p className="text-xs sm:text-sm text-[#000000]/75">
              તમારા Order ID વડે લાઈવ સ્ટેટસ અને ડિલિવરી પ્રોગ્રેસ તપાસો. Admin દ્વારા સ્ટેટસ બદલાતાં આપોઆપ અપડેટ થશે.
            </p>
          </div>

          {/* Sound alert toggle & New Order button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? 'Mute notification sound' : 'Enable notification sound'}
              title={soundEnabled ? 'Live sound alert ON' : 'Live sound alert OFF'}
              className="p-2.5 rounded-2xl border border-[#ACC0ED] bg-[#ACC0ED]/25 hover:bg-[#ACC0ED]/45 text-[#4975B9] transition-colors cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-6 h-6 text-[#4975B9] gd-svg-blink-glow" />
              ) : (
                <VolumeX className="w-6 h-6 text-slate-400" />
              )}
            </button>

            <button
              type="button"
              onClick={onCreateOrder}
              className="gd-glow-btn-royal px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <Plus className="w-5 h-5 gd-svg-blink-glow" />
              <span>Create Order</span>
            </button>
          </div>
        </div>

        {/* Live Event Alerts Banner */}
        {liveAlerts.length > 0 && (
          <div className="space-y-2 pt-2">
            {liveAlerts.map((alert, alertIndex) => (
              <div
                key={`${alert.id}-${alertIndex}`}
                role="status"
                className={`flex items-center justify-between gap-3 p-3 rounded-2xl border text-xs sm:text-sm font-semibold shadow-2xs transition-all ${getNotificationBadgeClass(
                  alert.type
                )}`}
              >
                <div className="flex items-center gap-2.5">
                  <Radio className="w-5 h-5 gd-svg-blink-glow shrink-0 text-[#4975B9]" />
                  <span>
                    <strong>{alert.orderId}:</strong> {alert.message}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLiveAlerts((prev) => prev.filter((a) => a.id !== alert.id))
                  }
                  className="p-1 rounded-lg hover:bg-white/60 cursor-pointer text-[#000000]/70"
                  aria-label="Dismiss alert"
                >
                  <X className="w-[18px] h-[18px]" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* SEARCH ORDER ID SECTION */}
        <form
          onSubmit={handleSearchOrder}
          data-testid="search-order-id-form"
          className="pt-2 space-y-3"
        >
          <label
            htmlFor="order-id-input"
            className="block text-xs uppercase tracking-wider font-extrabold text-[#000000]/75"
          >
            Search Order ID
          </label>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-6 h-6 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="order-id-input"
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (searchError) setSearchError(null);
                  if (searchSuccess) setSearchSuccess(null);
                }}
                placeholder="Enter your Order ID (e.g. GD-261127-4829)"
                data-testid="order-id-input-field"
                className="w-full h-12 pl-12 pr-4 rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 text-[#000000] font-mono-tabular text-sm font-bold uppercase placeholder:normal-case placeholder:font-normal placeholder:text-[#000000]/45 outline-none transition-all"
                autoComplete="off"
                spellCheck="false"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearchError(null);
                    setSearchSuccess(null);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#000000]/50 hover:text-[#000000] p-1 cursor-pointer"
                  aria-label="Clear input"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={isSearching}
              data-testid="search-order-id-btn"
              className="gd-glow-btn-royal h-12 px-7 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-60"
            >
              {isSearching ? (
                <>
                  <BouncingDots size="xs" variant="white" />
                  <span>Searching...</span>
                </>
              ) : (
                <>
                  <Search className="w-5 h-5 gd-svg-blink-glow" />
                  <span>Search</span>
                </>
              )}
            </button>
          </div>

          {searchError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold flex items-center gap-2"
            >
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}

          {searchSuccess && (
            <div
              role="status"
              className="p-3 rounded-xl bg-[#41D181]/25 border border-[#41D181] text-[#000000] text-xs sm:text-sm font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-5 h-5 text-[#000000] shrink-0" />
              <span>{searchSuccess}</span>
            </div>
          )}
        </form>
      </div>

      {/* STATUS FILTERS BAR: All | Pending | Confirmed | In Progress | Processing | Completed | Cancelled */}
      <div className="bg-white rounded-2xl p-2.5 sm:p-3 shadow-md border border-[#ACC0ED] flex flex-wrap items-center gap-1.5 sm:gap-2">
        {STATUS_FILTER_OPTIONS.map((filter) => {
          const active = statusFilter === filter;
          const count = statusCounts[filter];
          return (
            <button
              key={filter}
              type="button"
              onClick={() => setStatusFilter(filter)}
              data-testid={`status-filter-${filter.toLowerCase().replace(/\s+/g, '-')}`}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer inline-flex items-center gap-1.5 active:scale-95 ${
                active
                  ? 'bg-[#4975B9] text-white shadow-[0_4px_14px_rgba(73,117,185,0.3)]'
                  : 'bg-white text-[#000000] hover:border-[#4975B9] hover:text-[#4975B9] border border-[#ACC0ED]'
              }`}
            >
              <span>{filter}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold ${
                  active ? 'bg-white/25 text-white' : 'bg-[#ACC0ED]/40 text-[#000000]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Optional quick search / filter inside active tracked orders */}
      {orders.length > 1 && (
        <div className="relative">
          <Search className="w-5 h-5 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={cardFilterQuery}
            onChange={(e) => setCardFilterQuery(e.target.value)}
            placeholder="Filter tracked orders by service or name..."
            className="w-full h-10 pl-11 pr-4 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] font-medium placeholder:text-[#000000]/45 outline-none focus:border-[#4975B9]"
          />
        </div>
      )}

      {/* ORDER CARDS LIST */}
      {!hasLoadedInitial ? (
        <SectionLoader
          theme="light"
          size="md"
          message="Connecting to Live Order Feed..."
        />
      ) : filteredOrders.length === 0 ? (
        <div
          data-testid="no-orders-placeholder"
          className="bg-white rounded-3xl p-8 sm:p-12 text-center space-y-4 shadow-xl border border-[#ACC0ED] text-[#000000]"
        >
          <div className="w-20 h-20 rounded-full bg-[#ACC0ED]/35 text-[#4975B9] mx-auto flex items-center justify-center border-2 border-[#4975B9] gd-icon-blink-glow">
            <PackageSearch className="w-10 h-10" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display font-extrabold text-xl text-[#000000]">
              {orders.length === 0
                ? 'No Orders Tracked Yet'
                : `No ${statusFilter !== 'All' ? statusFilter : ''} Orders Found`}
            </h2>
            <p className="text-xs sm:text-sm text-[#000000]/75">
              {orders.length === 0
                ? 'Search your Order ID above or create a new design order to start tracking live.'
                : 'Try changing the status filter or clearing your search term.'}
            </p>
          </div>

          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onCreateOrder}
              className="gd-glow-btn-royal px-5 py-2.5 rounded-2xl font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <Plus className="w-5 h-5 gd-svg-blink-glow" />
              <span>Create New Order</span>
            </button>
            {statusFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setStatusFilter('All')}
                className="gd-glow-btn-blue px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm cursor-pointer"
              >
                Show All Orders
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4" data-testid="live-order-cards-container">
          {filteredOrders.map((order, orderIndex) => {
            const cardKey = order.orderId ? `${order.orderId}-${orderIndex}` : `order-${orderIndex}`;
            const isExpanded = isOrderDetailsExpanded(expandedOrderIds, order.orderId);
            const normalizedStatus = normalizeOrderStatus(order.status);
            const isCancelled = normalizedStatus === 'Cancelled';
            const progress = getLiveOrderStepsState(order.status, order.paymentStatus);
            const progressPercent = getOrderProgressPercent(order.status);

            const whatsappMessage = `*GURUDEV STUDIO - ORDER PHOTO & VIDEO SUBMISSION*
----------------------------------------
*Order ID:* ${order.orderId}
*Customer Name:* ${order.customerName}
*Service:* ${order.serviceName}
*Status:* ${normalizedStatus}
----------------------------------------
Hello Gurudev Studio team, I am sending photos and videos for my order ${order.orderId}.`;

            const whatsappSendUrl =
              buildWhatsAppMediaSubmissionUrl(
                settings.whatsappNumber || WHATSAPP_SUPPORT_NUMBERS[0].digits,
                {
                  brandName,
                  orderId: order.orderId,
                  customerName: order.customerName,
                  serviceName: order.serviceName,
                }
              ) ||
              buildWhatsAppUrl(
                settings.whatsappNumber || WHATSAPP_SUPPORT_NUMBERS[0].digits,
                whatsappMessage
              );

            return (
              <article
                key={cardKey}
                data-testid={`order-card-${order.orderId}`}
                className="bg-white rounded-3xl p-5 sm:p-6 shadow-md border border-[#ACC0ED] hover:border-[#4975B9] transition-all space-y-4 text-[#000000]"
              >
                {/* Top Bar: Service Name, Category Badge, Status Badge */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#000000]">
                        {order.serviceName}
                      </h2>
                      {order.serviceCategory && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#ACC0ED]/35 text-[#4975B9] text-[11px] font-bold border border-[#ACC0ED]">
                          {order.serviceCategory}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#000000]/65">
                      Placed on {formatDate(order.createdAt)}
                    </p>
                  </div>

                  {/* Current Status & Payment Badges */}
                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                    {order.paymentMethod && (
                      <span
                        data-testid={`order-payment-badge-${order.orderId}`}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                          isPaymentSettled(order.paymentStatus)
                            ? 'bg-[#41D181]/20 text-[#000000] border-[#41D181]'
                            : 'bg-[#ACC0ED]/25 text-[#121B30] border-[#ACC0ED]'
                        }`}
                      >
                        {order.paymentMethod === 'COD' ? 'COD' : order.paymentMethod} ·{' '}
                        {order.paymentStatus || 'Pending'}
                      </span>
                    )}
                    <span
                      data-testid={`order-status-badge-${order.orderId}`}
                      className={`px-3 py-1 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${getOrderStatusBadgeClass(
                        normalizedStatus
                      )}`}
                    >
                      <span className="w-2 h-2 rounded-full bg-current" />
                      {normalizedStatus}
                    </span>
                  </div>
                </div>

                {/* Key Metrics: Order ID, Price, Delivery Status Message */}
                <div className="bg-[#ACC0ED]/25 rounded-2xl p-4 border border-[#ACC0ED] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
                  {/* Order ID + Copy */}
                  <div className="space-y-1">
                    <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                      Order ID
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-extrabold text-[#4975B9] text-sm sm:text-base">
                        {order.orderId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyOrderId(order.orderId)}
                        aria-label={`Copy Order ID ${order.orderId}`}
                        className="p-1.5 rounded-md bg-white border border-[#ACC0ED] text-[#4975B9] hover:bg-[#4975B9] hover:text-white cursor-pointer transition-colors shadow-xs"
                      >
                        {copiedOrderId === order.orderId ? (
                          <Check className="w-4 h-4 text-[#41D181]" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Order Price */}
                  <div className="space-y-1">
                    <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                      Order Price
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono-tabular font-extrabold text-[#000000] text-sm sm:text-base">
                        {formatPriceINR(order.finalAmount ?? order.servicePrice ?? 0)}
                      </span>
                      {(order.discountAmount ?? 0) > 0 && typeof order.servicePrice === 'number' && (
                        <span className="text-[11px] text-[#000000]/45 line-through">
                          {formatPriceINR(order.servicePrice)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live Delivery Status Text */}
                  <div className="space-y-1 sm:col-span-1">
                    <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                      Live Delivery Progress
                    </span>
                    <p className="font-semibold text-[#000000]/80 line-clamp-2">
                      {order.deliveryStatus || getDeliveryStatusText(normalizedStatus)}
                    </p>
                  </div>
                </div>

                {/* Live 4-Step Progress Bar (compact view) */}
                {!isCancelled ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#000000]/75">
                      <span>Order Progress</span>
                      <span className="font-mono-tabular font-extrabold text-[#4975B9]">
                        {progressPercent}%
                      </span>
                    </div>
                    <div className="w-full bg-[#ACC0ED]/40 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-[#4975B9] h-2.5 rounded-full transition-all duration-500"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>This order was cancelled. Please contact WhatsApp support if you have questions.</span>
                  </div>
                )}

                {/* EXPAND BUTTON */}
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggleExpand(order.orderId)}
                    aria-expanded={isExpanded}
                    data-testid={`expand-btn-${order.orderId}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#ACC0ED]/35 border border-[#4975B9]/40 hover:bg-[#4975B9] hover:text-white text-[#000000] font-bold text-xs sm:text-sm cursor-pointer transition-all active:scale-95"
                  >
                    <span>{isExpanded ? 'Hide Details' : 'Show Details'}</span>
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                  </button>

                  <span className="text-[11px] text-[#000000]/65 font-medium">
                    Customer: <strong className="text-[#000000]">{order.customerName}</strong>
                  </span>
                </div>

                {/* EXPANDED SECTION */}
                {isExpanded && (
                  <div
                    data-testid={`expanded-details-${order.orderId}`}
                    className="pt-4 border-t border-[#ACC0ED] space-y-5 animate-in fade-in duration-200"
                  >
                    {/* 4-Step Visual Progress Stepper */}
                    {!isCancelled && (
                      <div className="bg-[#ACC0ED]/20 rounded-2xl p-4 sm:p-5 border border-[#ACC0ED] space-y-4">
                        <h3 className="text-xs uppercase tracking-wider font-extrabold text-[#000000]">
                          Live Progress Tracker
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {progress.steps.map((st, idx) => {
                            const stepHint =
                              st.label === 'Pending'
                                ? 'Order queued & awaiting review'
                                : st.label === 'In Progress'
                                  ? 'Designer assigned & working'
                                  : st.label === 'Processing'
                                    ? 'Final artwork & quality check'
                                    : 'Ready & completed';
                            return (
                              <div
                                key={`${cardKey}-${st.label}-${idx}`}
                                className={`p-3 rounded-xl border text-xs space-y-1 transition-all ${
                                  st.active
                                    ? 'bg-white border-[#4975B9] shadow-xs'
                                    : st.completed
                                    ? 'bg-white border-[#41D181]'
                                    : 'bg-white/60 border-[#ACC0ED] opacity-60'
                                }`}
                              >
                                <div className="flex items-center gap-1.5">
                                  {st.completed && !st.active ? (
                                    <CheckCircle2 className="w-5 h-5 text-[#41D181] shrink-0" />
                                  ) : st.active ? (
                                    st.label === 'Completed' ? (
                                      <CheckCircle2 className="w-5 h-5 text-[#41D181] shrink-0 gd-svg-blink-glow" />
                                    ) : (
                                      <Clock className="w-5 h-5 text-[#4975B9] shrink-0 gd-svg-blink-glow" />
                                    )
                                  ) : (
                                    <span className="w-5 h-5 rounded-full border border-[#ACC0ED] text-[10px] flex items-center justify-center text-[#000000]/60 font-mono-tabular">
                                      {idx + 1}
                                    </span>
                                  )}
                                  <span className="font-bold text-[#000000]">{st.label}</span>
                                </div>
                                <p className="text-[11px] text-[#000000]/70 line-clamp-2">
                                  {stepHint}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Order Specifications Table */}
                    <div className="bg-[#ACC0ED]/25 rounded-2xl p-4 border border-[#ACC0ED] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                          Customer Name
                        </span>
                        <p className="font-bold text-[#000000]">{order.customerName}</p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                          Payment Method
                        </span>
                        <p className="font-bold text-[#000000]">
                          {formatPaymentMethodLabel(order.paymentMethod)}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                          Payment Status
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isPaymentSettled(order.paymentStatus) ? (
                            <>
                              <ShieldCheck className="w-5 h-5 text-[#41D181] gd-svg-blink-glow" />
                              <span className="font-bold text-[#000000] px-2 py-0.5 rounded-lg bg-[#41D181]/25">
                                {order.paymentStatus}
                              </span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" />
                              <span className="font-bold text-[#4975B9]">
                                {order.paymentStatus ||
                                  (order.paymentMethod === 'COD'
                                    ? 'Pending'
                                    : 'PAYMENT VERIFICATION PENDING')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                          Design Size / Format
                        </span>
                        <p className="font-semibold text-[#000000]/85">
                          {order.designSize || 'Standard Preset'}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                          Language
                        </span>
                        <p className="font-semibold text-[#000000]/85">{order.language || 'Gujarati'}</p>
                      </div>

                      {order.requirements && (
                        <div className="space-y-1 sm:col-span-2">
                          <span className="text-[11px] uppercase tracking-wider font-extrabold text-[#000000]/65">
                            Order Requirements &amp; Instructions
                          </span>
                          <p className="text-[#000000]/85 bg-white p-3 rounded-xl border border-[#ACC0ED] whitespace-pre-line text-xs font-medium">
                            {order.requirements}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* WHATSAPP SUBMISSION & SUPPORT BUTTON (MANUAL CLICK ONLY) */}
                    <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#41D181] p-4 sm:p-5 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-xl bg-[#41D181] text-[#000000] flex items-center justify-center shrink-0 shadow-xs gd-icon-blink-glow-green">
                          <WhatsAppIcon animated className="w-6 h-6" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-display font-extrabold text-[#000000]">
                            WhatsApp Photo &amp; Video Submission
                          </p>
                          <p className="text-xs text-[#000000]/75">
                            આ ઓર્ડર માટે જરૂરી ફોટો અથવા વિડિયો મોકલવા નીચેના WhatsApp બટન પર ક્લિક કરો.
                          </p>
                        </div>
                      </div>

                      <a
                        href={whatsappSendUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`whatsapp-submit-btn-${order.orderId}`}
                        className="gd-glow-btn-whatsapp w-full min-h-[48px] px-4 py-3 rounded-2xl font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
                      >
                        <WhatsAppIcon animated className="w-6 h-6 shrink-0" />
                        <span>📸 SEND PHOTO &amp; VIDEO ON WHATSAPP</span>
                        <ExternalLink className="w-5 h-5 shrink-0" />
                      </a>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
