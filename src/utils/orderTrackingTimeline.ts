import {
  ORDER_TRACKING_STAGES,
  type OrderStatus,
  type OrderTrackingHistoryEntry,
  type OrderTrackingStage,
} from '../types/design.ts';
import { isValidOrderIdFormat, normalizeOrderStatus } from './orderUtils.ts';

export const MAX_TRACKING_HISTORY_ENTRIES = 50;

export interface TrackingStageMeta {
  stage: OrderTrackingStage;
  stepNumber: number;
  title: string;
  shortLabel: string;
  description: string;
  mappedStatus: OrderStatus;
  defaultMessage: string;
}

export const TRACKING_STAGE_LIST: ReadonlyArray<TrackingStageMeta> = [
  {
    stage: 'order_confirmed',
    stepNumber: 1,
    title: 'ઓર્ડરની ખાતરી થઈ',
    shortLabel: 'Order Confirmed',
    description: 'તમારો ઓર્ડર અમને મળી ગયો છે અને તેની ખાતરી થઈ ગઈ છે.',
    mappedStatus: 'Confirmed',
    defaultMessage: 'તમારો ઓર્ડર થઈ ગયો.',
  },
  {
    stage: 'processing_started',
    stepNumber: 2,
    title: 'ઓર્ડર પર પ્રક્રિયા શરૂ થઈ',
    shortLabel: 'Processing Started',
    description: 'અમારી ટીમે તમારા ઓર્ડરની વિગતો તપાસવાનું શરૂ કર્યું છે.',
    mappedStatus: 'In Progress',
    defaultMessage: 'તમારા ઓર્ડર પર પ્રક્રિયા શરૂ થઈ ગઈ છે.',
  },
  {
    stage: 'editing_started',
    stepNumber: 3,
    title: 'Editing Started',
    shortLabel: 'Editing Started',
    description: 'ડિઝાઇનર/એડિટરે તમારા પ્રોજેક્ટ પર કામ શરૂ કર્યું છે.',
    mappedStatus: 'In Progress',
    defaultMessage: 'તમારા ઓર્ડર પર એડિટિંગનું કામ શરૂ થયું છે.',
  },
  {
    stage: 'editing_in_progress',
    stepNumber: 4,
    title: 'Editing In Progress',
    shortLabel: 'Editing In Progress',
    description: 'તમારી ડિઝાઇન/વિડિયો હાલ બની રહી છે અને ફાઇનલ ટચ ચાલુ છે.',
    mappedStatus: 'Processing',
    defaultMessage: 'તમારા ઓર્ડરનું કામ ચાલુ છે.',
  },
  {
    stage: 'completed',
    stepNumber: 5,
    title: 'Completed',
    shortLabel: 'Completed',
    description: 'તમારો ઓર્ડર ક્વોલિટી ચેક સાથે પૂર્ણ થઈ ગયો છે.',
    mappedStatus: 'Completed',
    defaultMessage: 'તમારો ઓર્ડર પૂર્ણ થઈ ગયો છે.',
  },
  {
    stage: 'delivered',
    stepNumber: 6,
    title: 'Delivered',
    shortLabel: 'Delivered',
    description: 'તમારો ફાઇનલ ઓર્ડર તમને ડિલિવર કરી દેવામાં આવ્યો છે.',
    mappedStatus: 'Completed',
    defaultMessage: 'તમારો ઓર્ડર ડિલિવર કરવામાં આવ્યો છે.',
  },
];

export const TRACKING_STAGE_MAP: Record<OrderTrackingStage, TrackingStageMeta> =
  TRACKING_STAGE_LIST.reduce(
    (acc, item) => {
      acc[item.stage] = item;
      return acc;
    },
    {} as Record<OrderTrackingStage, TrackingStageMeta>
  );

export function isValidTrackingStageValue(raw: unknown): raw is OrderTrackingStage {
  return (
    typeof raw === 'string' &&
    (ORDER_TRACKING_STAGES as ReadonlyArray<string>).includes(raw)
  );
}

export function mapOrderStatusToStage(rawStatus: OrderStatus | string): OrderTrackingStage {
  const status = normalizeOrderStatus(rawStatus);
  switch (status) {
    case 'Completed':
      return 'completed';
    case 'Processing':
      return 'editing_in_progress';
    case 'In Progress':
      return 'processing_started';
    case 'Confirmed':
    case 'Pending':
    case 'Cancelled':
    default:
      return 'order_confirmed';
  }
}

export function mapStageToOrderStatus(stage: OrderTrackingStage): OrderStatus {
  return TRACKING_STAGE_MAP[stage]?.mappedStatus || 'Pending';
}

export function getStageIndex(stage: OrderTrackingStage): number {
  const idx = ORDER_TRACKING_STAGES.indexOf(stage);
  return idx >= 0 ? idx : 0;
}

export function getStageProgressPercent(
  stage: OrderTrackingStage,
  status?: OrderStatus | string
): number {
  if (status && normalizeOrderStatus(status) === 'Cancelled') return 0;
  const idx = getStageIndex(stage);
  return Math.round(((idx + 1) / ORDER_TRACKING_STAGES.length) * 100);
}

export function normalizeTrackingHistoryList(
  raw: unknown
): OrderTrackingHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const normalized: OrderTrackingHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<OrderTrackingHistoryEntry>;
    if (!isValidTrackingStageValue(rec.stage)) continue;
    const meta = TRACKING_STAGE_MAP[rec.stage];
    const timestamp =
      typeof rec.timestamp === 'string' && rec.timestamp.trim().length >= 8
        ? rec.timestamp.trim().slice(0, 40)
        : new Date().toISOString();
    normalized.push({
      stage: rec.stage,
      status: normalizeOrderStatus(rec.status || meta.mappedStatus),
      title:
        typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim().slice(0, 120)
          : meta.title,
      message:
        typeof rec.message === 'string' ? rec.message.trim().slice(0, 500) : '',
      timestamp,
    });
  }
  return normalized.slice(-MAX_TRACKING_HISTORY_ENTRIES);
}

/**
 * Appends a new immutable tracking entry to history without ever removing prior entries or dates.
 */
export function appendTrackingHistoryEntry(
  existingRaw: unknown,
  entry: {
    stage: OrderTrackingStage;
    status?: OrderStatus;
    message?: string;
    timestamp?: string;
  }
): OrderTrackingHistoryEntry[] {
  const existing = normalizeTrackingHistoryList(existingRaw);
  const meta = TRACKING_STAGE_MAP[entry.stage];
  const nextEntry: OrderTrackingHistoryEntry = {
    stage: entry.stage,
    status: entry.status ? normalizeOrderStatus(entry.status) : meta.mappedStatus,
    title: meta.title,
    message: (entry.message || meta.defaultMessage).trim().slice(0, 500),
    timestamp: (entry.timestamp || new Date().toISOString()).slice(0, 40),
  };

  if (existing.length >= MAX_TRACKING_HISTORY_ENTRIES) {
    // Keep the very first creation entry plus the most recent 49 updates.
    return [existing[0], ...existing.slice(-(MAX_TRACKING_HISTORY_ENTRIES - 2)), nextEntry];
  }
  return [...existing, nextEntry];
}

export function extractTimestampIso(ts: unknown): string {
  if (!ts) return '';
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? '' : new Date(parsed).toISOString();
  }
  if (typeof ts === 'object' && ts !== null) {
    if ('toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      try {
        return (ts as { toDate: () => Date }).toDate().toISOString();
      } catch {
        return '';
      }
    }
    if ('seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
      return new Date((ts as { seconds: number }).seconds * 1000).toISOString();
    }
  }
  return '';
}

export interface TimelineStepView {
  stage: OrderTrackingStage;
  stepNumber: number;
  title: string;
  shortLabel: string;
  description: string;
  completed: boolean;
  active: boolean;
  timestamp: string;
  message: string;
  historyEntries: OrderTrackingHistoryEntry[];
}

export function buildTimelineSteps(order: {
  status: OrderStatus | string;
  trackingStage?: OrderTrackingStage;
  trackingHistory?: OrderTrackingHistoryEntry[];
  deliveryStatus?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}): {
  currentStage: OrderTrackingStage;
  currentStageIndex: number;
  isCancelled: boolean;
  progressPercent: number;
  steps: TimelineStepView[];
  fullHistory: OrderTrackingHistoryEntry[];
} {
  const normalizedStatus = normalizeOrderStatus(order.status);
  const isCancelled = normalizedStatus === 'Cancelled';
  const fullHistory = normalizeTrackingHistoryList(order.trackingHistory);

  const inferredStage: OrderTrackingStage = isValidTrackingStageValue(order.trackingStage)
    ? order.trackingStage
    : fullHistory.length > 0
      ? fullHistory[fullHistory.length - 1].stage
      : mapOrderStatusToStage(normalizedStatus);

  const currentStageIndex = isCancelled ? -1 : getStageIndex(inferredStage);
  const createdIso = extractTimestampIso(order.createdAt);
  const updatedIso = extractTimestampIso(order.updatedAt);

  const entriesByStage = new Map<OrderTrackingStage, OrderTrackingHistoryEntry[]>();
  for (const item of fullHistory) {
    const list = entriesByStage.get(item.stage) || [];
    list.push(item);
    entriesByStage.set(item.stage, list);
  }

  const steps: TimelineStepView[] = TRACKING_STAGE_LIST.map((meta, idx) => {
    const stageHistory = entriesByStage.get(meta.stage) || [];
    const latestEntry = stageHistory.length > 0 ? stageHistory[stageHistory.length - 1] : undefined;
    const completed = !isCancelled && idx <= currentStageIndex;
    const active = !isCancelled && idx === currentStageIndex;

    let timestamp = latestEntry?.timestamp || '';
    let message = latestEntry?.message || '';

    if (!timestamp && !isCancelled) {
      if (idx === 0 && createdIso) {
        timestamp = createdIso;
      } else if (active && updatedIso) {
        timestamp = updatedIso;
      }
    }

    if (!message && active && order.deliveryStatus) {
      message = order.deliveryStatus;
    }

    return {
      stage: meta.stage,
      stepNumber: meta.stepNumber,
      title: meta.title,
      shortLabel: meta.shortLabel,
      description: meta.description,
      completed,
      active,
      timestamp,
      message,
      historyEntries: stageHistory,
    };
  });

  return {
    currentStage: inferredStage,
    currentStageIndex,
    isCancelled,
    progressPercent: isCancelled ? 0 : getStageProgressPercent(inferredStage, normalizedStatus),
    steps,
    fullHistory,
  };
}

/**
 * Extracts a normalized Order ID (e.g. "GD-261127-4829") from raw ID input OR a pasted Order Link.
 */
export function extractOrderIdFromSearchInput(raw: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';

  // 1. Try parsing as URL with query params (?orderId=, ?track=, ?id=)
  if (/^https?:\/\//i.test(input) || input.includes('orderId=') || input.includes('track=')) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(input) ? input : `https://example.com/${input.replace(/^\/+/, '')}`;
      const parsed = new URL(normalizedUrl);
      const fromQuery =
        parsed.searchParams.get('orderId') ||
        parsed.searchParams.get('track') ||
        parsed.searchParams.get('id') ||
        '';
      if (fromQuery && isValidOrderIdFormat(fromQuery)) {
        return fromQuery.trim().toUpperCase();
      }
    } catch {
      // Fallback to regex extraction below
    }
  }

  // 2. Regex scan for GD-... order ID inside arbitrary text or link
  const match = input.toUpperCase().match(/\bGD-[A-Z0-9]{2,12}-[A-Z0-9]{2,12}\b/);
  if (match && isValidOrderIdFormat(match[0])) {
    return match[0];
  }

  // 3. Direct alphanumeric cleanup (e.g. "#gd-261127-4829")
  const direct = input.replace(/^#+/, '').trim().toUpperCase();
  if (isValidOrderIdFormat(direct)) {
    return direct;
  }

  return '';
}

export function buildOrderTrackingLink(origin: string, orderId: string): string {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const cleanId = encodeURIComponent(orderId.trim().toUpperCase());
  return `${cleanOrigin}/?track=${cleanId}`;
}

export interface OrderDashboardCounts {
  total: number;
  completed: number;
  active: number;
  pending: number;
  confirmed: number;
  inProgress: number;
  processing: number;
  cancelled: number;
}

export function computeOrderDashboardCounts(
  orders: ReadonlyArray<{ status: OrderStatus | string }>
): OrderDashboardCounts {
  const counts: OrderDashboardCounts = {
    total: orders.length,
    completed: 0,
    active: 0,
    pending: 0,
    confirmed: 0,
    inProgress: 0,
    processing: 0,
    cancelled: 0,
  };

  for (const order of orders) {
    const status = normalizeOrderStatus(order.status);
    switch (status) {
      case 'Completed':
        counts.completed += 1;
        break;
      case 'Cancelled':
        counts.cancelled += 1;
        break;
      case 'Pending':
        counts.pending += 1;
        counts.active += 1;
        break;
      case 'Confirmed':
        counts.confirmed += 1;
        counts.active += 1;
        break;
      case 'In Progress':
        counts.inProgress += 1;
        counts.active += 1;
        break;
      case 'Processing':
        counts.processing += 1;
        counts.active += 1;
        break;
    }
  }

  return counts;
}

export interface HorizontalMilestone {
  id: 'confirmed' | 'editing' | 'delivered';
  labelGu: string;
  labelEn: string;
  state: 'completed' | 'current' | 'pending';
  timestamp: string;
  message: string;
}

/**
 * Computes the 3 Flipkart-style horizontal tracking milestones from the order's 6-stage state:
 * 1. ઓર્ડરની ખાતરી થઈ (Order Confirmed)
 * 2. Editing Started
 * 3. Delivered / Completed
 */
export function buildHorizontalMilestones(order: {
  status: OrderStatus | string;
  trackingStage?: OrderTrackingStage;
  trackingHistory?: OrderTrackingHistoryEntry[];
  deliveryStatus?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}): {
  milestones: HorizontalMilestone[];
  lineProgressPercent: number;
  currentMessage: string;
  currentTimestamp: string;
  isCancelled: boolean;
} {
  const timeline = buildTimelineSteps(order);
  const confirmedStep = timeline.steps[0];
  const editingSteps = [timeline.steps[1], timeline.steps[2], timeline.steps[3]];
  const deliveredSteps = [timeline.steps[4], timeline.steps[5]];

  const pickLatest = (list: TimelineStepView[]) => {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].timestamp || list[i].historyEntries.length > 0) return list[i];
    }
    return list[0];
  };

  const editingLatest = pickLatest(editingSteps);
  const deliveredLatest = pickLatest(deliveredSteps);

  const stageIdx = timeline.currentStageIndex;
  const isCancelled = timeline.isCancelled;

  const confirmedState: HorizontalMilestone['state'] = isCancelled
    ? 'pending'
    : stageIdx === 0
      ? 'current'
      : 'completed';

  const editingState: HorizontalMilestone['state'] = isCancelled
    ? 'pending'
    : stageIdx >= 4
      ? 'completed'
      : stageIdx >= 1
        ? 'current'
        : 'pending';

  const deliveredState: HorizontalMilestone['state'] = isCancelled
    ? 'pending'
    : stageIdx >= 4
      ? stageIdx === 5
        ? 'completed'
        : 'current'
      : 'pending';

  const milestones: HorizontalMilestone[] = [
    {
      id: 'confirmed',
      labelGu: 'ઓર્ડરની ખાતરી થઈ',
      labelEn: 'Order Confirmed',
      state: confirmedState,
      timestamp: confirmedStep?.timestamp || '',
      message: confirmedStep?.message || TRACKING_STAGE_MAP.order_confirmed.defaultMessage,
    },
    {
      id: 'editing',
      labelGu: 'એડિટિંગ શરૂ',
      labelEn: 'Editing Started',
      state: editingState,
      timestamp: editingState === 'pending' ? '' : editingLatest?.timestamp || '',
      message: editingLatest?.message || TRACKING_STAGE_MAP.editing_started.defaultMessage,
    },
    {
      id: 'delivered',
      labelGu: 'પૂર્ણ / ડિલિવર્ડ',
      labelEn: 'Delivered / Completed',
      state: deliveredState,
      timestamp: deliveredState === 'pending' ? '' : deliveredLatest?.timestamp || '',
      message: deliveredLatest?.message || TRACKING_STAGE_MAP.delivered.defaultMessage,
    },
  ];

  const lineProgressPercent = isCancelled
    ? 0
    : stageIdx >= 4
      ? 100
      : stageIdx >= 1
        ? 50
        : 0;

  const latestHistory =
    timeline.fullHistory.length > 0
      ? timeline.fullHistory[timeline.fullHistory.length - 1]
      : undefined;
  const activeStep =
    stageIdx >= 0 ? timeline.steps[stageIdx] : undefined;

  return {
    milestones,
    lineProgressPercent,
    currentMessage:
      latestHistory?.message ||
      activeStep?.message ||
      order.deliveryStatus ||
      TRACKING_STAGE_MAP[timeline.currentStage].defaultMessage,
    currentTimestamp:
      latestHistory?.timestamp ||
      activeStep?.timestamp ||
      extractTimestampIso(order.updatedAt) ||
      extractTimestampIso(order.createdAt),
    isCancelled,
  };
}

export interface DetailedUpdateEntry {
  id: string;
  stage: OrderTrackingStage;
  status: OrderStatus;
  title: string;
  message: string;
  timestamp: string;
  isLatest: boolean;
  isCompleted: boolean;
}

/**
 * Returns chronological preserved tracking updates (never dropping old entries)
 * suitable for the Flipkart-style "See All Updates" vertical green timeline.
 */
export function buildDetailedUpdateFeed(order: {
  status: OrderStatus | string;
  trackingStage?: OrderTrackingStage;
  trackingHistory?: OrderTrackingHistoryEntry[];
  deliveryStatus?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}): DetailedUpdateEntry[] {
  const timeline = buildTimelineSteps(order);
  if (timeline.fullHistory.length > 0) {
    return timeline.fullHistory.map((item, idx) => ({
      id: `${item.stage}-${item.timestamp}-${idx}`,
      stage: item.stage,
      status: item.status,
      title: item.title || TRACKING_STAGE_MAP[item.stage].title,
      message: item.message || TRACKING_STAGE_MAP[item.stage].defaultMessage,
      timestamp: item.timestamp,
      isLatest: idx === timeline.fullHistory.length - 1,
      isCompleted: item.status !== 'Cancelled',
    }));
  }

  // Fallback for legacy orders created before trackingHistory existed
  const completedSteps = timeline.steps.filter((s) => s.completed);
  if (completedSteps.length > 0) {
    return completedSteps.map((step, idx) => ({
      id: `legacy-${step.stage}-${idx}`,
      stage: step.stage,
      status: TRACKING_STAGE_MAP[step.stage].mappedStatus,
      title: step.title,
      message: step.message || TRACKING_STAGE_MAP[step.stage].defaultMessage,
      timestamp: step.timestamp,
      isLatest: idx === completedSteps.length - 1,
      isCompleted: true,
    }));
  }

  return [
    {
      id: 'initial-order',
      stage: timeline.currentStage,
      status: normalizeOrderStatus(order.status),
      title: TRACKING_STAGE_MAP[timeline.currentStage].title,
      message:
        order.deliveryStatus ||
        (timeline.isCancelled
          ? 'ઓર્ડર રદ કરવામાં આવ્યો છે.'
          : TRACKING_STAGE_MAP[timeline.currentStage].defaultMessage),
      timestamp:
        extractTimestampIso(order.updatedAt) || extractTimestampIso(order.createdAt),
      isLatest: true,
      isCompleted: !timeline.isCancelled,
    },
  ];
}

export function splitDateAndTimeLabels(isoOrRaw: string): {
  dateLabel: string;
  timeLabel: string;
} {
  if (!isoOrRaw) return { dateLabel: '', timeLabel: '' };
  const parsed = Date.parse(isoOrRaw);
  if (Number.isNaN(parsed)) return { dateLabel: isoOrRaw, timeLabel: '' };
  const dt = new Date(parsed);
  return {
    dateLabel: dt.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    timeLabel: dt.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

export function formatOrderRelativeTime(isoOrRaw: string, nowMs: number = Date.now()): string {
  if (!isoOrRaw) return 'Just now';
  const parsed = Date.parse(isoOrRaw);
  if (Number.isNaN(parsed)) return isoOrRaw;
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec} ${diffSec === 1 ? 'second' : 'seconds'} ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? 'minute' : 'minutes'} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ${diffHr === 1 ? 'hour' : 'hours'} ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
  const { dateLabel } = splitDateAndTimeLabels(isoOrRaw);
  return dateLabel || 'Just now';
}

export function formatCurrentLocalDateInput(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatCurrentLocalTimeInput(now: Date = new Date()): string {
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

export function combineLocalDateAndTimeToIso(
  dateStr?: string,
  timeStr?: string
): string | undefined {
  const cleanDate = (dateStr || '').trim();
  const cleanTime = (timeStr || '').trim();
  if (!cleanDate) return undefined;
  const candidate = cleanTime ? `${cleanDate}T${cleanTime}:00` : `${cleanDate}T00:00:00`;
  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export type PremiumOrderStatusFilter =
  | 'All'
  | 'Pending'
  | 'In Progress'
  | 'Processing'
  | 'Completed'
  | 'Cancelled';

export const PREMIUM_ORDER_STATUS_FILTERS: ReadonlyArray<PremiumOrderStatusFilter> = [
  'All',
  'Pending',
  'In Progress',
  'Processing',
  'Completed',
  'Cancelled',
];

/**
 * Matches customer orders against the 6 Premium Dashboard filter tabs.
 * Note: "Confirmed" orders (such as COD orders on placement) appear under "In Progress"
 * alongside "In Progress" so no active order is hidden when filtering the 6 core statuses.
 */
export function matchesPremiumStatusFilter(
  orderStatus: OrderStatus | string,
  filter: PremiumOrderStatusFilter
): boolean {
  if (filter === 'All') return true;
  const normalized = normalizeOrderStatus(orderStatus);
  if (filter === 'In Progress') {
    return normalized === 'In Progress' || normalized === 'Confirmed';
  }
  return normalized === filter;
}

export interface OrderCardDisplayFields {
  quantity: number;
  startCount: number;
  orderLink: string;
  customerOrderLink: string;
  trackingLink: string;
  totalCharge: number;
  statusMessage: string;
  dateLabel: string;
  timeLabel: string;
  dateTimeLabel: string;
  relativeTimeLabel: string;
}

export function resolveOrderCardDisplayFields(
  order: {
    orderId: string;
    status: OrderStatus | string;
    finalAmount?: number;
    servicePrice?: number;
    quantity?: number;
    startCount?: number;
    orderLink?: string;
    deliveryStatus?: string;
    trackingStage?: OrderTrackingStage;
    trackingHistory?: OrderTrackingHistoryEntry[];
    createdAt?: unknown;
    updatedAt?: unknown;
  },
  origin = ''
): OrderCardDisplayFields {
  const trackingLink = buildOrderTrackingLink(origin, order.orderId);
  const customLink = typeof order.orderLink === 'string' ? order.orderLink.trim() : '';
  const orderLink = customLink || trackingLink;

  const quantity =
    typeof order.quantity === 'number' && Number.isFinite(order.quantity) && order.quantity >= 1
      ? Math.round(order.quantity)
      : 1;

  const startCount =
    typeof order.startCount === 'number' && Number.isFinite(order.startCount) && order.startCount >= 0
      ? Math.round(order.startCount)
      : 0;

  const totalCharge =
    typeof order.finalAmount === 'number' && Number.isFinite(order.finalAmount)
      ? order.finalAmount
      : typeof order.servicePrice === 'number' && Number.isFinite(order.servicePrice)
        ? order.servicePrice
        : 0;

  const milestones = buildHorizontalMilestones(order);
  const statusMessage =
    (typeof order.deliveryStatus === 'string' && order.deliveryStatus.trim()) ||
    milestones.currentMessage;

  const createdIso = extractTimestampIso(order.createdAt);
  const createdParts = splitDateAndTimeLabels(createdIso);
  const dateLabel = createdParts.dateLabel || 'Just now';
  const timeLabel = createdParts.timeLabel || '';
  const dateTimeLabel =
    createdParts.dateLabel && createdParts.timeLabel
      ? `${createdParts.dateLabel} · ${createdParts.timeLabel}`
      : createdParts.dateLabel || 'Just now';
  const relativeTimeLabel = formatOrderRelativeTime(createdIso);

  return {
    quantity,
    startCount,
    orderLink,
    customerOrderLink: customLink,
    trackingLink,
    totalCharge,
    statusMessage,
    dateLabel,
    timeLabel,
    dateTimeLabel,
    relativeTimeLabel,
  };
}

/**
 * Returns Tailwind classes for Order Status Badges:
 * - Blue -> Pending
 * - Orange -> Active (In Progress, Processing, Confirmed)
 * - Green -> Completed
 * - Rose -> Cancelled
 */
export function getOrderStatusBadgeClass(rawStatus: OrderStatus | string): string {
  const status = normalizeOrderStatus(rawStatus);
  switch (status) {
    case 'Completed':
      return 'bg-[#E7F8EE] text-[#15803D] border-[#86EFAC]';
    case 'Confirmed':
    case 'Processing':
    case 'In Progress':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Pending':
    default:
      return 'bg-blue-50 text-blue-700 border-blue-200';
  }
}

export function extractIndianMobileFromSearch(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return '';
  const digits = trimmed.replace(/\D/g, '');
  const last10 =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith('0')
        ? digits.slice(1)
        : digits;
  return /^[6-9]\d{9}$/.test(last10) ? last10 : '';
}

export function matchesOrderSearchQuery(
  order: {
    orderId: string;
    orderLink?: string;
    serviceName?: string;
    serviceCategory?: string;
    customerName?: string;
    maskedMobile?: string;
  },
  rawQuery: string,
  verifiedMobile = ''
): boolean {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) return true;

  const extractedId = extractOrderIdFromSearchInput(trimmed);
  const idTarget = (extractedId || trimmed).toLowerCase();
  const rawLower = trimmed.toLowerCase();
  const digitsQuery = trimmed.replace(/\D/g, '');
  const verifiedDigits = verifiedMobile.replace(/\D/g, '').slice(-10);

  if (extractedId && order.orderId.toUpperCase() === extractedId.toUpperCase()) {
    return true;
  }

  return (
    order.orderId.toLowerCase().includes(idTarget) ||
    (order.orderLink || '').toLowerCase().includes(rawLower) ||
    (order.serviceName || '').toLowerCase().includes(rawLower) ||
    (order.serviceCategory || '').toLowerCase().includes(rawLower) ||
    (order.customerName || '').toLowerCase().includes(rawLower) ||
    (order.maskedMobile || '').toLowerCase().includes(rawLower) ||
    (digitsQuery.length >= 6 &&
      verifiedDigits.length === 10 &&
      verifiedDigits.includes(digitsQuery.slice(-10)))
  );
}

export function isVideoMediaUrl(url: string): boolean {
  const clean = (url || '').trim().toLowerCase();
  if (!clean) return false;
  if (clean.startsWith('data:video/')) return true;
  try {
    const parsed = new URL(clean, 'https://example.com');
    const path = parsed.pathname.toLowerCase();
    return (
      path.endsWith('.mp4') ||
      path.endsWith('.mov') ||
      path.endsWith('.webm') ||
      path.endsWith('.m4v') ||
      clean.includes('.mp4?') ||
      clean.includes('.mp4&') ||
      clean.includes('video%2fmp4') ||
      clean.includes('video/mp4')
    );
  } catch {
    return /\.(mp4|mov|webm|m4v)(\?|$|#)/i.test(clean);
  }
}

export function isValidExternalHttpUrl(url: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
