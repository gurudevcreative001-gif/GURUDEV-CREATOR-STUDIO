import type { NotificationItem } from '../types/design';

const READ_NOTIFICATIONS_STORAGE_KEY = 'gd_read_notifications_v1';

export function getReadNotificationIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(READ_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === 'string'));
    }
  } catch {
    // Fall back to empty set on JSON parse error
  }
  return new Set();
}

export function markNotificationAsRead(id: string): Set<string> {
  const current = getReadNotificationIds();
  current.add(id);
  saveReadNotificationIds(current);
  return current;
}

export function markAllNotificationsAsRead(ids: string[]): Set<string> {
  const current = getReadNotificationIds();
  ids.forEach((id) => current.add(id));
  saveReadNotificationIds(current);
  return current;
}

export function saveReadNotificationIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const arr = Array.from(ids).slice(-100); // retain last 100 read ids
    window.localStorage.setItem(READ_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function isNotificationUnread(
  notification: NotificationItem,
  readIds: Set<string>
): boolean {
  if (!notification.id) return false;
  return !readIds.has(notification.id);
}

export function computeUnreadCount(
  notifications: NotificationItem[],
  readIds: Set<string>
): number {
  return notifications.filter(
    (n) => n.enabled !== false && isNotificationUnread(n, readIds)
  ).length;
}

export function isNotificationRecentlyPublished(notification: NotificationItem): boolean {
  if (!notification.date) return false;
  try {
    const notifDate = new Date(notification.date).getTime();
    if (Number.isNaN(notifDate)) return false;
    const now = Date.now();
    // Consider "NEW" if within the last 7 days
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return now - notifDate < sevenDaysMs && now - notifDate >= -86400000;
  } catch {
    return false;
  }
}

export function extractNotificationTimestampMs(ts: unknown): number | null {
  if (ts === null || ts === undefined) return null;
  if (typeof ts === 'number') {
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  }
  if (ts instanceof Date) {
    const ms = ts.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof ts === 'object') {
    const obj = ts as {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
      nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.toDate === 'function') {
      const ms = obj.toDate().getTime();
      return Number.isFinite(ms) ? ms : null;
    }
    const sec =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
          ? obj._seconds
          : null;
    if (sec !== null && Number.isFinite(sec)) {
      const extraMs =
        typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds)
          ? Math.floor(obj.nanoseconds / 1e6)
          : 0;
      return sec * 1000 + extraMs;
    }
  }
  return null;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function formatDatePart(year: number, monthIndex: number, day: number): string {
  const dd = String(day).padStart(2, '0');
  const mon = MONTH_SHORT_NAMES[monthIndex] ?? 'Jan';
  return `${dd} ${mon} ${year}`;
}

function formatTimePart(date: Date): string {
  const hours24 = date.getHours();
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${String(hours12).padStart(2, '0')}:${mins} ${suffix}`;
}

/**
 * Formats a notification's display Date & Time safely.
 * Combines `notification.date` (if YYYY-MM-DD) with the clock time from `createdAt`
 * when available so customers always see both Date and Time clearly.
 */
export function formatNotificationDateTime(notification: NotificationItem): string {
  const createdMs = extractNotificationTimestampMs(notification.createdAt);
  const rawDate = (notification.date || '').trim();
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);

  let dateLabel = '';
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const monthIndex = Number(isoDateMatch[2]) - 1;
    const day = Number(isoDateMatch[3]);
    if (year > 1970 && monthIndex >= 0 && monthIndex <= 11 && day >= 1 && day <= 31) {
      dateLabel = formatDatePart(year, monthIndex, day);
    }
  }

  if (createdMs !== null) {
    const createdDate = new Date(createdMs);
    if (!Number.isNaN(createdDate.getTime())) {
      const resolvedDateLabel =
        dateLabel ||
        formatDatePart(
          createdDate.getFullYear(),
          createdDate.getMonth(),
          createdDate.getDate()
        );
      return `${resolvedDateLabel} • ${formatTimePart(createdDate)}`;
    }
  }

  if (dateLabel) return dateLabel;
  return rawDate;
}

export function formatNotificationBadgeCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  if (count > 99) return '99+';
  return String(Math.floor(count));
}

