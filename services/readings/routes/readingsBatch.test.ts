import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { ReadingStore } from '../store.js';

const now = '2026-12-07T10:00:00.000Z';
const validReading = {
  nmi: 'TEST000001',
  kWh: 1.25,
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

describe('POST /readings/batch', () => {
  let app: ReturnType<typeof buildApp>;
  let store: ReadingStore;

  beforeEach(() => {
    store = new ReadingStore();
    app = buildApp({ store, clock: () => new Date(now) });
  });

  afterEach(async () => {
    await app.close();
  });

  it('accepts a one-reading batch', async () => {
    const response = await app.inject({ method: 'POST', url: '/readings/batch', payload: { readings: [validReading] } });

    expect(response.statusCode).toBe(201);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ accepted: 1 });
    expect(store.all()).toEqual([validReading]);
    expect(store.metrics.get('validateReading.rejected') ?? 0).toBe(0);
  });

  it('accepts the maximum 100 entries including duplicates', async () => {
    const readings = Array.from({ length: 100 }, () => ({ ...validReading }));

    const response = await app.inject({ method: 'POST', url: '/readings/batch', payload: { readings } });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ accepted: 100 });
    expect(store.all()).toEqual(readings);
  });

  it.each([
    ['empty', []],
    ['101 entries', Array.from({ length: 101 }, () => validReading)],
  ])('rejects a batch outside the 1..100 size range (%s)', async (_label, readings) => {
    const response = await app.inject({ method: 'POST', url: '/readings/batch', payload: { readings } });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(problem(400, 'Expected between 1 and 100 readings'));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it.each([
    ['missing field', { extra: 'no readings' }],
    ['extra top-level field', { readings: [validReading], extra: true }],
  ])('rejects a strict batch body (%s)', async (_label, payload) => {
    const response = await app.inject({ method: 'POST', url: '/readings/batch', payload });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(problem(400, 'Expected between 1 and 100 readings'));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it('rejects an unknown field in a nested reading', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings/batch',
      payload: { readings: [{ ...validReading, unexpected: true }] },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(problem(400, 'Expected between 1 and 100 readings'));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });

  it('counts rejected readings rather than individual semantic errors and stores none of the batch', async () => {
    const readings = [
      { ...validReading, nmi: 'BAD', kWh: -1 },
      { ...validReading, readAt: '2026-12-07T10:00:00.001Z' },
      { ...validReading, nmi: 'TEST000002', kWh: 0 },
    ];

    const response = await app.inject({ method: 'POST', url: '/readings/batch', payload: { readings } });

    expect(response.statusCode).toBe(422);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(problem(422, '2 readings rejected; the batch was not stored'));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(2);
  });

  it('allows query parameters and duplicate readings', async () => {
    const readings = [validReading, validReading];
    const response = await app.inject({
      method: 'POST',
      url: '/readings/batch?limit=0',
      payload: { readings },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ accepted: 2 });
    expect(store.all()).toEqual(readings);
  });

  it('returns a safe framework problem for malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings/batch',
      headers: { 'content-type': 'application/json' },
      payload: '{"readings":[',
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
      url: '/readings/batch',
      headers: { 'content-type': 'application/xml' },
      payload: '{"readings":[]}',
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
      url: '/readings/batch',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ readings: [validReading], extra: 'x'.repeat(1_048_576) }),
    });

    expect(response.statusCode).toBe(413);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(frameworkProblem(413));
    expect(store.all()).toEqual([]);
    expect(store.metrics.get('validateReading.rejected')).toBe(1);
  });
});
