import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUnreadCount,
  extractNotificationTimestampMs,
  formatNotificationBadgeCount,
  formatNotificationDateTime,
  isNotificationUnread,
  isNotificationRecentlyPublished,
} from './customerNotificationStorage';
import type { NotificationItem } from '../types/design';

test('computeUnreadCount accurately counts active unread notifications', () => {
  const notifications: NotificationItem[] = [
    { id: 'n1', title: 'Sale 1', message: 'Discount', date: '2026-11-20', enabled: true },
    { id: 'n2', title: 'Sale 2', message: 'Festive', date: '2026-11-21', enabled: true },
    { id: 'n3', title: 'Disabled', message: 'Old', date: '2026-11-19', enabled: false },
  ];

  const readIds = new Set<string>(['n1']);

  assert.equal(computeUnreadCount(notifications, readIds), 1);
  assert.equal(isNotificationUnread(notifications[0], readIds), false);
  assert.equal(isNotificationUnread(notifications[1], readIds), true);
});

test('isNotificationRecentlyPublished identifies dates within recent window', () => {
  const today = new Date().toISOString().slice(0, 10);
  const recentItem: NotificationItem = {
    id: 'recent',
    title: 'Recent Update',
    message: 'Hello',
    date: today,
    enabled: true,
  };
  const ancientItem: NotificationItem = {
    id: 'ancient',
    title: 'Old Notice',
    message: 'Hello',
    date: '2020-01-01',
    enabled: true,
  };

  assert.equal(isNotificationRecentlyPublished(recentItem), true);
  assert.equal(isNotificationRecentlyPublished(ancientItem), false);
});

test('extractNotificationTimestampMs parses Firestore-like timestamps and primitives', () => {
  const sample = new Date('2026-12-18T09:15:00Z');
  assert.equal(extractNotificationTimestampMs(sample.getTime()), sample.getTime());
  assert.equal(extractNotificationTimestampMs(sample), sample.getTime());
  assert.equal(extractNotificationTimestampMs(sample.toISOString()), sample.getTime());
  assert.equal(
    extractNotificationTimestampMs({ toMillis: () => sample.getTime() }),
    sample.getTime()
  );
  assert.equal(
    extractNotificationTimestampMs({ toDate: () => sample }),
    sample.getTime()
  );
  assert.equal(
    extractNotificationTimestampMs({ seconds: Math.floor(sample.getTime() / 1000) }),
    sample.getTime()
  );
  assert.equal(extractNotificationTimestampMs(null), null);
  assert.equal(extractNotificationTimestampMs('invalid-date'), null);
});

test('formatNotificationDateTime formats date and time with safe fallbacks', () => {
  const withCreatedAt: NotificationItem = {
    id: 'n1',
    title: 'Live Offer',
    message: 'Save 20%',
    date: '2026-12-18',
    enabled: true,
    createdAt: new Date(2026, 11, 18, 14, 5, 0),
  };
  assert.equal(formatNotificationDateTime(withCreatedAt), '18 Dec 2026 • 02:05 PM');

  const dateOnly: NotificationItem = {
    id: 'n2',
    title: 'Legacy Notice',
    message: 'Old format',
    date: '2026-11-05',
    enabled: true,
  };
  assert.equal(formatNotificationDateTime(dateOnly), '05 Nov 2026');

  const createdOnly: NotificationItem = {
    id: 'n3',
    title: 'Created Only',
    message: 'No date string',
    date: '',
    enabled: true,
    createdAt: new Date(2026, 0, 9, 9, 30, 0),
  };
  assert.equal(formatNotificationDateTime(createdOnly), '09 Jan 2026 • 09:30 AM');

  const empty: NotificationItem = {
    id: 'n4',
    title: 'Empty',
    message: 'No timestamps',
    date: '',
    enabled: true,
  };
  assert.equal(formatNotificationDateTime(empty), '');
});

test('formatNotificationBadgeCount caps at 99+ and hides non-positive counts', () => {
  assert.equal(formatNotificationBadgeCount(0), '');
  assert.equal(formatNotificationBadgeCount(-2), '');
  assert.equal(formatNotificationBadgeCount(3), '3');
  assert.equal(formatNotificationBadgeCount(99), '99');
  assert.equal(formatNotificationBadgeCount(120), '99+');
});

