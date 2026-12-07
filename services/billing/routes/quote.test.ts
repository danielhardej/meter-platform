import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../readings/app.js';

const problem400 = {
  type: 'https://meter.example/problems/request-rejected',
  title: 'Request rejected',
  status: 400,
  detail: 'Expected non-negative usage and export energy with an ISO timestamp',
};
const frameworkProblem = (status: number) => ({
  type: 'https://meter.example/problems/request-rejected',
  title: 'Request rejected',
  status,
  detail: 'Request could not be processed',
});
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp({ clock: () => new Date('2026-12-01T10:20:30.000Z') });
});

afterEach(async () => {
  await app.close();
});

describe('POST /quotes', () => {
  it('requires usage and timestamp and defaults omitted export to zero', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes?ignored=true',
      payload: { kWh: 2.5, readAt: '2026-12-01T22:00:00Z' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: 'AUD',
      amount: 0.45,
      feedInCredit: 0,
      netAmount: 0.45,
    });
  });

  it.each([
    ['the UTC 07:00 peak boundary with an offset timestamp', '2026-12-02T09:00:00+02:00', 0.8],
    ['the UTC 22:00 off-peak boundary', '2026-12-01T22:00:00Z', 0.45],
  ])('applies the documented rate at %s', async (_label, readAt, amount) => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
      payload: { kWh: 2.5, exportKwh: 0, readAt },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: 'AUD',
      amount,
      feedInCredit: 0,
      netAmount: amount,
    });
  });

  it('accepts zero energy and a future timestamp', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
      payload: { kWh: 0, exportKwh: 0, readAt: '2099-01-01T00:00:00+00:00' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: 'AUD',
      amount: 0,
      feedInCredit: 0,
      netAmount: 0,
    });
  });

  it('accepts the legacy exportedKWh request field', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
      payload: { kWh: 10, exportedKWh: 5, readAt: '2026-11-02T10:00:00Z' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: 'AUD',
      amount: 3.2,
      feedInCredit: 0.25,
      netAmount: 2.95,
    });
  });

  it('rounds charges and credits to cents and caps credit at the charge', async () => {
    const rounded = await app.inject({
      method: 'POST',
      url: '/quotes',
      payload: { kWh: 0.1, exportKwh: 0.7, readAt: '2026-12-01T07:00:00Z' },
    });
    const capped = await app.inject({
      method: 'POST',
      url: '/quotes',
      payload: { kWh: 2.5, exportKwh: 20, readAt: '2026-12-01T07:00:00Z' },
    });

    expect(rounded.statusCode).toBe(200);
    expect(rounded.json()).toEqual({
      currency: 'AUD',
      amount: 0.03,
      feedInCredit: 0.03,
      netAmount: 0,
    });
    expect(capped.statusCode).toBe(200);
    expect(capped.json()).toEqual({
      currency: 'AUD',
      amount: 0.8,
      feedInCredit: 0.8,
      netAmount: 0,
    });
  });

  it('serializes overflowed finite energy totals as null', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
      payload: { kWh: 1.7976931348623157e+308, readAt: '2026-12-01T07:00:00Z' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: 'AUD',
      amount: null,
      feedInCredit: 0,
      netAmount: null,
    });
  });

  it.each<[string, Record<string, string | number | boolean | null> | string | null]>([
    ['missing kWh', { readAt: '2026-12-01T12:00:00Z' }],
    ['missing readAt', { kWh: 1 }],
    ['an unknown field', { kWh: 1, readAt: '2026-12-01T12:00:00Z', extra: true }],
    ['a negative usage amount', { kWh: -0.01, readAt: '2026-12-01T12:00:00Z' }],
    ['a negative export amount', { kWh: 1, exportKwh: -0.01, readAt: '2026-12-01T12:00:00Z' }],
    ['a non-number usage amount', { kWh: null, readAt: '2026-12-01T12:00:00Z' }],
    ['a non-number export amount', { kWh: 1, exportKwh: '2', readAt: '2026-12-01T12:00:00Z' }],
    ['a non-finite numeric usage value', '{"kWh":1e309,"readAt":"2026-12-01T12:00:00Z"}'],
    ['a malformed timestamp', { kWh: 1, readAt: 'not-a-date' }],
    ['a timestamp without a UTC offset', { kWh: 1, readAt: '2026-12-01T12:00:00' }],
    ['a non-object body', null],
  ])('rejects %s with the documented safe problem', async (_label, payload) => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
      headers: { 'content-type': 'application/json' },
      payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(problem400);
  });

  it('returns the documented safe envelope for malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
      headers: { 'content-type': 'application/json' },
      payload: '{"kWh":',
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(400));
  });

  it('returns the documented safe envelope for unsupported content type', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes',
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
      url: '/quotes',
      headers: { 'content-type': 'application/json' },
      payload: `{"unused":"${'x'.repeat(1024 * 1024)}"}`,
    });

    expect(response.statusCode).toBe(413);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(413));
  });

  it('does not apply query validation to quote requests', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/quotes?time=invalid&unexpected=anything',
      payload: { kWh: 1, readAt: '2026-12-01T12:00:00Z' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: 'AUD',
      amount: 0.32,
      feedInCredit: 0,
      netAmount: 0.32,
    });
  });
});
