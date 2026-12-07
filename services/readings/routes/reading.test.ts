import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { ReadingStore } from '../store.js';

const now = '2026-12-07T10:00:00.000Z';
const validReading = {
  nmi: 'TEST000001',
  kWh: 0,
  readAt: now,
  quality: 'A',
};
const problem = (status: number, detail: string) => ({
  type: 'https://meter.example/problems/request-rejected',
  title: 'Request rejected',
  status,
  detail,
});
const frameworkProblem = (status: number) => ({
  type: 'https://meter.example/problems/request-rejected',
  title: 'Request rejected',
  status,
  detail: 'Request could not be processed',
});

describe('POST /readings', () => {
  let app: ReturnType<typeof buildApp>;
  let store: ReadingStore;

  beforeEach(() => {
    store = new ReadingStore();
    app = buildApp({ store, clock: () => new Date(now) });
  });

  afterEach(async () => {
    await app.close();
  });

  it('accepts zero energy, each documented quality, an offset timestamp and the exact clock boundary', async () => {
    const readings = [
      { ...validReading, readAt: '2026-12-07T18:00:00+08:00', quality: 'A' },
      { ...validReading, quality: 'E' },
      { ...validReading, quality: 'S' },
    ];

    for (const reading of readings) {
      const response = await app.inject({ method: 'POST', url: '/readings', payload: reading });
      expect(response.statusCode).toBe(201);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.json()).toEqual({ status: 'accepted' });
    }

    expect(store.all()).toEqual(readings);
    expect(store.metrics.get('validateReading.rejected') ?? 0).toBe(0);
  });

  it('accepts finite energy without a documented upper bound and ignores query parameters', async () => {
    const reading = { ...validReading, kWh: Number.MAX_VALUE };

    const response = await app.inject({
      method: 'POST',
      url: '/readings?unexpected=ignored',
      payload: reading,
    });

    expect(response.statusCode).toBe(201);
    expect(store.all()).toEqual([reading]);
  });

  it.each([
    ['missing field', { nmi: validReading.nmi, kWh: 0, readAt: now }],
    ['extra field', { ...validReading, extra: true }],
    ['mistyped field', { ...validReading, kWh: '0' }],
    ['malformed timestamp', { ...validReading, readAt: 'not-a-timestamp' }],
    ['invalid quality', { ...validReading, quality: 'X' }],
  ])('rejects a schema-invalid reading (%s) with the documented safe problem', async (_label, payload) => {
    const response = await app.inject({ method: 'POST', url: '/readings', payload });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(problem(400, 'Expected a reading with nmi, kWh, readAt and quality'));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it.each([
    ['malformed NMI', { ...validReading, nmi: 'BAD000001' }, 'NMI must be 10 characters starting with TEST'],
    ['negative energy', { ...validReading, kWh: -1 }, 'kWh must be a finite, non-negative number'],
    ['future timestamp', { ...validReading, readAt: '2026-12-07T10:00:00.001Z' }, 'readAt must be a valid timestamp not in the future'],
  ])('rejects semantic input (%s) with the documented 422 problem', async (_label, payload, detail) => {
    const response = await app.inject({ method: 'POST', url: '/readings', payload });

    expect(response.statusCode).toBe(422);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(problem(422, detail));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it('reports semantic errors in the documented order', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings',
      payload: { ...validReading, nmi: 'BAD', kWh: -1, readAt: '2026-12-07T10:00:00.001Z' },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual(problem(
      422,
      'NMI must be 10 characters starting with TEST; kWh must be a finite, non-negative number; readAt must be a valid timestamp not in the future',
    ));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it('returns a safe framework problem for malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(400));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it('returns a safe framework problem for unsupported content type', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings',
      headers: { 'content-type': 'application/xml' },
      payload: JSON.stringify(validReading),
    });

    expect(response.statusCode).toBe(415);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(415));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it('returns a safe framework problem for an oversized body', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ ...validReading, extra: 'x'.repeat(1_048_576) }),
    });

    expect(response.statusCode).toBe(413);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(413));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });
});
