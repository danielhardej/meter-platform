import { describe, expect, it } from 'vitest';
import { NotificationStore } from './notificationStore.js';
import type { Notification } from './notificationStore.js';

const notification: Notification = {
  notificationId: 'test-notification-1',
  accountId: 'test-account-1',
  kind: 'bill-ready',
};
const now = new Date('2026-11-02T12:00:00Z');

describe('NotificationStore', () => {
  it('starts empty', () => {
    const store = new NotificationStore();

    const queued = store.allNewestFirst();

    expect(queued).toEqual([]);
  });

  it('records a notification with the supplied time', () => {
    const store = new NotificationStore();

    store.add(notification, now);

    expect(store.allNewestFirst()).toEqual([{ ...notification, queuedAt: now.toISOString() }]);
  });

  it('rejects duplicate IDs without replacing the original notification', () => {
    const store = new NotificationStore();
    store.add(notification, now);

    const accepted = store.add({ ...notification, kind: 'payment-received' }, now);

    expect(accepted).toBe(false);
    expect(store.allNewestFirst()).toEqual([{ ...notification, queuedAt: now.toISOString() }]);
  });

  it('returns the most recently queued notification first', () => {
    const store = new NotificationStore();
    store.add(notification, now);
    store.add({ ...notification, notificationId: 'test-notification-2' }, now);

    const queued = store.allNewestFirst();

    expect(queued.map((entry) => entry.notificationId)).toEqual(['test-notification-2', 'test-notification-1']);
  });

  it('copies incoming notifications', () => {
    const store = new NotificationStore();
    const input = { ...notification };
    store.add(input, now);

    input.accountId = 'test-account-2';

    expect(store.allNewestFirst()[0]?.accountId).toBe(notification.accountId);
  });

  it('does not expose stored notifications for mutation', () => {
    const store = new NotificationStore();
    store.add(notification, now);
    const [queued] = store.allNewestFirst();
    if (!queued) {
      throw new Error('Expected a queued notification');
    }

    queued.accountId = 'test-account-2';

    expect(store.allNewestFirst()[0]?.accountId).toBe(notification.accountId);
  });
});