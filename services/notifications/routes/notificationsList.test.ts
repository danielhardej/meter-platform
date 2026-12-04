import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../readings/app.js';
import type { QueuedNotification } from '../src/notificationStore.js';

const notification = {
  notificationId: 'test-notification-1',
  accountId: 'test-account-1',
  kind: 'bill-ready',
};
const queuedAt = '2026-11-02T12:00:00.000Z';
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp({ clock: () => new Date(queuedAt) });
});
afterEach(() => app.close());

describe('GET /notifications', () => {
  it('returns an empty queue', async () => {
    const response = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ notifications: [] });
  });

  it('lists a queued notification with its injected timestamp', async () => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });

    const response = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.json()).toEqual({ notifications: [{ ...notification, queuedAt }] });
  });

  it('lists notifications newest first', async () => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });
    await app.inject({ method: 'POST', url: '/notifications',
      payload: { ...notification, notificationId: 'test-notification-2' } });

    const response = await app.inject({ method: 'GET', url: '/notifications' });
    const body = response.json<{ notifications: QueuedNotification[] }>();

    expect(body.notifications.map((entry) => entry.notificationId))
      .toEqual(['test-notification-2', 'test-notification-1']);
  });

  it('does not list a duplicate notification twice', async () => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });

    const response = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.json()).toEqual({ notifications: [{ ...notification, queuedAt }] });
  });

  it('does not share queues between app instances', async () => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });
    const otherApp = buildApp();

    try {
      const response = await otherApp.inject({ method: 'GET', url: '/notifications' });

      expect(response.json()).toEqual({ notifications: [] });
    } finally {
      await otherApp.close();
    }
  });
});