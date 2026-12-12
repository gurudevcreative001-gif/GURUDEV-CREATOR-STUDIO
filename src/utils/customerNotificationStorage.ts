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
