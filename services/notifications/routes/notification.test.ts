import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../readings/app.js';

const notification = {
  notificationId: 'test-notification-1',
  accountId: 'test-account-1',
  kind: 'bill-ready',
};
const queuedNotification = {
  notificationId: 'test-notification-1',
  accountId: 'test-account-1',
  kind: 'bill-ready',
  queuedAt: '2026-11-02T12:00:00.000Z',
};
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp({ clock: () => new Date('2026-11-02T12:00:00.000Z') });
});

afterEach(() => app.close());

describe('POST /notifications', () => {
  it.each([
    {
      name: 'minimum-length IDs and bill-ready',
      payload: notification,
      expected: queuedNotification,
    },
    {
      name: 'maximum-length IDs and payment-received',
      payload: {
        notificationId: `test-notification-${'N'.repeat(46)}`,
        accountId: `test-account-${'A'.repeat(51)}`,
        kind: 'payment-received',
      },
      expected: {
        notificationId: 'test-notification-NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN',
        accountId: 'test-account-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        kind: 'payment-received',
        queuedAt: '2026-11-02T12:00:00.000Z',
      },
    },
    {
      name: 'hyphen-only suffixes',
      payload: { notificationId: 'test-notification--', accountId: 'test-account--', kind: 'bill-ready' },
      expected: {
        notificationId: 'test-notification--',
        accountId: 'test-account--',
        kind: 'bill-ready',
        queuedAt: '2026-11-02T12:00:00.000Z',
      },
    },
    {
      name: 'mixed-case letters, digits and hyphens',
      payload: {
        notificationId: 'test-notification-Az0-9',
        accountId: 'test-account-Zz1-2',
        kind: 'payment-received',
      },
      expected: {
        notificationId: 'test-notification-Az0-9',
        accountId: 'test-account-Zz1-2',
        kind: 'payment-received',
        queuedAt: '2026-11-02T12:00:00.000Z',
      },
    },
  ])('queues $name with the server timestamp', async ({ payload, expected }) => {
    const response = await app.inject({ method: 'POST', url: '/notifications', payload });
    const list = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.statusCode).toBe(202);
    expect(response.headers['content-type']).toMatch(/^application\/json\b/);
    expect(response.json()).toEqual({ status: 'queued' });
    expect(list.json()).toEqual({ notifications: [expected] });
  });

  it('ignores POST query parameters', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/notifications?kind=unsupported&notificationId=invalid',
      payload: notification,
    });
    const list = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ status: 'queued' });
    expect(list.json()).toEqual({ notifications: [queuedNotification] });
  });

  it.each([
    { name: 'missing notificationId', payload: { accountId: 'test-account-1', kind: 'bill-ready' } },
    { name: 'missing accountId', payload: { notificationId: 'test-notification-1', kind: 'bill-ready' } },
    { name: 'missing kind', payload: { notificationId: 'test-notification-1', accountId: 'test-account-1' } },
    { name: 'extra field', payload: { ...notification, extra: 'private-value' } },
    { name: 'notificationId with wrong type', payload: { ...notification, notificationId: 1 } },
    { name: 'accountId with wrong type', payload: { ...notification, accountId: null } },
    { name: 'kind with wrong type', payload: { ...notification, kind: false } },
    { name: 'unsupported kind', payload: { ...notification, kind: 'sms' } },
    { name: 'notificationId without suffix', payload: { ...notification, notificationId: 'test-notification-' } },
    { name: 'accountId without suffix', payload: { ...notification, accountId: 'test-account-' } },
    { name: 'overlong notificationId', payload: { ...notification, notificationId: `test-notification-${'N'.repeat(47)}` } },
    { name: 'overlong accountId', payload: { ...notification, accountId: `test-account-${'A'.repeat(52)}` } },
    { name: 'incorrect notification prefix', payload: { ...notification, notificationId: 'TEST-notification-1' } },
    { name: 'incorrect account prefix', payload: { ...notification, accountId: 'test-other-1' } },
    { name: 'invalid notification character', payload: { ...notification, notificationId: 'test-notification-a_b' } },
    { name: 'invalid account character', payload: { ...notification, accountId: 'test-account-a b' } },
    { name: 'non-ASCII suffix', payload: { ...notification, accountId: 'test-account-é' } },
    { name: 'non-object body', payload: ['test-notification-1'] },
  ])('rejects $name without queuing it', async ({ payload }) => {
    const response = await app.inject({ method: 'POST', url: '/notifications', payload });
    const list = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json\b/);
    expect(response.json()).toEqual({
      type: 'https://meter.example/problems/request-rejected',
      title: 'Request rejected',
      status: 400,
      detail: 'Expected synthetic notification and account IDs with a supported notification kind',
    });
    expect(list.json()).toEqual({ notifications: [] });
  });

  it.each([
    { name: 'identical payload', payload: notification },
    {
      name: 'changed account and kind',
      payload: { notificationId: 'test-notification-1', accountId: 'test-account-2', kind: 'payment-received' },
    },
  ])('rejects duplicate IDs with $name without replacing the original', async ({ payload }) => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });

    const response = await app.inject({ method: 'POST', url: '/notifications', payload });
    const list = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.statusCode).toBe(409);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json\b/);
    expect(response.json()).toEqual({
      type: 'https://meter.example/problems/request-rejected',
      title: 'Request rejected',
      status: 409,
      detail: 'Notification ID is already queued',
    });
    expect(list.json()).toEqual({ notifications: [queuedNotification] });
  });

  it.each([
    { name: 'malformed JSON', contentType: 'application/json', payload: '{"notificationId":', status: 400 },
    { name: 'unsupported content type', contentType: 'application/octet-stream', payload: 'private-value', status: 415 },
    { name: 'oversized body', contentType: 'application/json', payload: `"${'x'.repeat(1_048_577)}"`, status: 413 },
  ])('returns a safe framework error for $name', async ({ contentType, payload, status }) => {
    const response = await app.inject({
      method: 'POST',
      url: '/notifications',
      headers: { 'content-type': contentType },
      payload,
    });
    const list = await app.inject({ method: 'GET', url: '/notifications' });

    expect(response.statusCode).toBe(status);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json\b/);
    expect(response.json()).toEqual({
      type: 'https://meter.example/problems/request-rejected',
      title: 'Request rejected',
      status,
      detail: 'Request could not be processed',
    });
    expect(list.json()).toEqual({ notifications: [] });
  });
});

describe('GET /notifications', () => {
  it('ignores query parameters rather than filtering the queue', async () => {
    await app.inject({ method: 'POST', url: '/notifications', payload: notification });

    const response = await app.inject({
      method: 'GET',
      url: '/notifications?kind=payment-received&accountId=invalid&limit=0',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json\b/);
    expect(response.json()).toEqual({ notifications: [queuedNotification] });
  });
});
