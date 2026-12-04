import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../readings/app.js';
import { NotificationStore } from '../src/notificationStore.js';

const notification = {
  notificationId: 'test-notification-1',
  accountId: 'test-account-1',
  kind: 'bill-ready',
};
let store: NotificationStore;
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  store = new NotificationStore();
  app = buildApp({ notifications: store, clock: () => new Date('2026-11-02T12:00:00Z') });
});
afterEach(() => app.close());

describe('POST /notifications', () => {
  it.each(['bill-ready', 'payment-received'])('queues the supported kind %s', async (kind) => {
    const payload = { ...notification, kind };

    const response = await app.inject({ method: 'POST', url: '/notifications', payload });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ status: 'queued' });
  });

  it('accepts IDs at the 64-character limit', async () => {
    const payload = { ...notification,
      notificationId: 'test-notification-'.padEnd(64, 'a'), accountId: 'test-account-'.padEnd(64, 'a') };

    const response = await app.inject({ method: 'POST', url: '/notifications', payload });

    expect(response.statusCode).toBe(202);
  });

  it.each([
    { name: 'missing notification ID', payload: { accountId: notification.accountId, kind: notification.kind } },
    { name: 'missing account ID', payload: { notificationId: notification.notificationId, kind: notification.kind } },
    { name: 'missing kind', payload: { notificationId: notification.notificationId, accountId: notification.accountId } },
    { name: 'non-string notification ID', payload: { ...notification, notificationId: 1 } },
    { name: 'non-synthetic notification ID', payload: { ...notification, notificationId: 'notification-1' } },
    { name: 'empty notification ID suffix', payload: { ...notification, notificationId: 'test-notification-' } },
    { name: 'overlong notification ID', payload: { ...notification, notificationId: 'test-notification-'.padEnd(65, 'a') } },
    { name: 'non-string account ID', payload: { ...notification, accountId: 1 } },
    { name: 'non-synthetic account ID', payload: { ...notification, accountId: 'account-1' } },
    { name: 'empty account ID suffix', payload: { ...notification, accountId: 'test-account-' } },
    { name: 'overlong account ID', payload: { ...notification, accountId: 'test-account-'.padEnd(65, 'a') } },
    { name: 'unsupported kind', payload: { ...notification, kind: 'unsupported' } },
    { name: 'unknown field', payload: { ...notification, extra: true } },
  ])('rejects $name without queuing it', async ({ payload }) => {
    const response = await app.inject({ method: 'POST', url: '/notifications', payload });

    expect(response.statusCode).toBe(400);
    expect(store.allNewestFirst()).toEqual([]);
  });

  it('does not disclose identifiers in validation problem details', async () => {
    const payload = { ...notification, kind: 'unsupported' };

    const response = await app.inject({ method: 'POST', url: '/notifications', payload });

    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({ status: 400, title: 'Request rejected' });
    expect(response.body).not.toContain(notification.notificationId);
    expect(response.body).not.toContain(notification.accountId);
  });

  it('returns problem details for malformed JSON', async () => {
    const payload = '{';

    const response = await app.inject({ method: 'POST', url: '/notifications', payload,
      headers: { 'content-type': 'application/json' } });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(store.allNewestFirst()).toEqual([]);
  });

  it('rejects a reused notification ID with safe problem details', async () => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });

    const response = await app.inject({ method: 'POST', url: '/notifications', payload: notification });

    expect(response.statusCode).toBe(409);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({ status: 409, detail: 'Notification ID is already queued' });
    expect(response.body).not.toContain(notification.notificationId);
    expect(response.body).not.toContain(notification.accountId);
  });
});