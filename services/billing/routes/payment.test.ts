import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../readings/app.js';

const submittedAt = '2026-12-01T10:20:30.000Z';
const validPayment = {
  paymentId: 'payment-42',
  accountId: 'account-17',
  amountCents: 1250,
};
const problem400 = {
  type: 'https://meter.example/problems/request-rejected',
  title: 'Request rejected',
  status: 400,
  detail: 'Expected a payment ID, synthetic account ID and positive integer cents',
};
const frameworkProblem = (status: number) => ({
  type: 'https://meter.example/problems/request-rejected',
  title: 'Request rejected',
  status,
  detail: 'Request could not be processed',
});

let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp({ clock: () => new Date(submittedAt) });
});

afterEach(async () => {
  await app.close();
});

describe('POST /payments', () => {
  it('accepts 1-character and 64 UTF-16-unit IDs, whitespace, and non-synthetic IDs', async () => {
    const oneCharacter = await app.inject({
      method: 'POST',
      url: '/payments?ignored=true',
      payload: { paymentId: 'x', accountId: 'y', amountCents: 1 },
    });
    const maximumLength = await app.inject({
      method: 'POST',
      url: '/payments?ignored=false',
      payload: {
        paymentId: '😀'.repeat(32),
        accountId: ' '.repeat(64),
        amountCents: 9007199254740991,
      },
    });

    expect(oneCharacter.statusCode).toBe(201);
    expect(oneCharacter.json()).toEqual({ status: 'accepted' });
    expect(maximumLength.statusCode).toBe(201);
    expect(maximumLength.json()).toEqual({ status: 'accepted' });
  });

  it('accepts whitespace-only IDs and returns the fixed success contract', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/payments',
      payload: { paymentId: ' ', accountId: '\t', amountCents: 1 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ status: 'accepted' });
  });

  it.each<[string, Record<string, string | number | boolean> | null]>([
    ['missing paymentId', { accountId: 'account-17', amountCents: 1250 }],
    ['missing accountId', { paymentId: 'payment-42', amountCents: 1250 }],
    ['missing amountCents', { paymentId: 'payment-42', accountId: 'account-17' }],
    ['an extra field', { ...validPayment, memo: 'not allowed' }],
    ['a non-object body', null],
    ['a non-string paymentId', { ...validPayment, paymentId: 42 }],
    ['a non-string accountId', { ...validPayment, accountId: false }],
    ['a 65-unit paymentId', { ...validPayment, paymentId: 'p'.repeat(65) }],
    ['a 65-unit accountId', { ...validPayment, accountId: 'a'.repeat(65) }],
    ['a 65-unit ID including a surrogate pair', { ...validPayment, paymentId: `${'p'.repeat(63)}😀` }],
    ['zero cents', { ...validPayment, amountCents: 0 }],
    ['negative cents', { ...validPayment, amountCents: -1 }],
    ['fractional cents', { ...validPayment, amountCents: 1.5 }],
    ['unsafe cents', { ...validPayment, amountCents: 9007199254740992 }],
    ['a non-number cents value', { ...validPayment, amountCents: '1250' }],
  ])('rejects %s with the documented safe problem', async (_label, payload) => {
    const response = await app.inject({
      method: 'POST',
      url: '/payments',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify(payload),
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(problem400);
    const list = await app.inject({ method: 'GET', url: '/payments' });
    expect(list.json()).toEqual({ attempts: [] });
  });

  it('returns a duplicate for the same payment and records every valid attempt newest first', async () => {
    const accepted = await app.inject({ method: 'POST', url: '/payments', payload: validPayment });
    const duplicate = await app.inject({ method: 'POST', url: '/payments', payload: validPayment });
    const list = await app.inject({ method: 'GET', url: '/payments' });

    expect(accepted.statusCode).toBe(201);
    expect(accepted.json()).toEqual({ status: 'accepted' });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toEqual({ status: 'duplicate' });
    expect(list.json()).toEqual({
      attempts: [
        { ...validPayment, outcome: 'duplicate', submittedAt },
        { ...validPayment, outcome: 'accepted', submittedAt },
      ],
    });
  });

  it.each([
    ['a changed account', { ...validPayment, accountId: 'account-18' }],
    ['a changed amount', { ...validPayment, amountCents: 1251 }],
  ])('rejects %s as a conflict and records the schema-valid attempt', async (_label, changedPayment) => {
    await app.inject({ method: 'POST', url: '/payments', payload: validPayment });
    const conflict = await app.inject({ method: 'POST', url: '/payments', payload: changedPayment });
    const list = await app.inject({ method: 'GET', url: '/payments' });

    expect(conflict.statusCode).toBe(409);
    expect(conflict.headers['content-type']).toContain('application/problem+json');
    expect(conflict.json()).toEqual({
      type: 'https://meter.example/problems/request-rejected',
      title: 'Request rejected',
      status: 409,
      detail: 'Payment conflicts with an existing payment',
    });
    expect(list.json()).toEqual({
      attempts: [
        { ...changedPayment, outcome: 'conflict', submittedAt },
        { ...validPayment, outcome: 'accepted', submittedAt },
      ],
    });
  });

  it('returns the documented safe envelope for malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/payments',
      headers: { 'content-type': 'application/json' },
      payload: '{"paymentId":',
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(400));
  });

  it('returns the documented safe envelope for unsupported content type', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/payments',
      headers: { 'content-type': 'application/octet-stream' },
      payload: 'not-json',
    });

    expect(response.statusCode).toBe(415);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(415));
  });

  it('returns the documented safe envelope for an oversized body', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/payments',
      headers: { 'content-type': 'application/json' },
      payload: `{"unused":"${'x'.repeat(1024 * 1024)}"}`,
    });

    expect(response.statusCode).toBe(413);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(413));
  });
});
