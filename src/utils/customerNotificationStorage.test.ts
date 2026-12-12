import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUnreadCount,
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
