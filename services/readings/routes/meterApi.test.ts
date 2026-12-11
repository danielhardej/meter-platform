import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildMeterApp } from '../meterApp.js';

const intervalStart = '2026-12-01T02:00:00+10:00';

const reading = {
  meterId: 'M-1001',
  intervalStart,
  intervalMinutes: 30,
  kwh: 1.25,
  quality: 'E',
};

describe('meter API', () => {
  let app: ReturnType<typeof buildMeterApp>;

  beforeEach(() => {
    app = buildMeterApp();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns a meter', async () => {
    const response = await app.inject({ method: 'GET', url: '/meters/M-1001' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      meterId: 'M-1001',
      meterType: 'smart',
      status: 'active',
      installedOn: '2024-03-18',
    });
  });

  it('returns a problem for an unknown meter', async () => {
    const response = await app.inject({ method: 'GET', url: '/meters/M-9999' });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({ status: 404, detail: 'Meter not found' });
  });

  it('lists readings oldest first', async () => {
    const response = await app.inject({ method: 'GET', url: '/meters/M-1001/readings' });
    const body = response.json<{ meterId: string; readings: Array<{ intervalStart: string }> }>();

    expect(response.statusCode).toBe(200);
    expect(body).toMatchObject({ meterId: 'M-1001' });
    expect(body.readings.map(({ intervalStart: value }) => value)).toEqual([
      '2026-12-01T00:00:00+10:00',
      '2026-12-01T00:30:00+10:00',
      '2026-12-01T01:00:00+10:00',
      '2026-12-01T01:30:00+10:00',
    ]);
  });

  it('filters readings by inclusive NEM dates', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/meters/M-1001/readings?from=2026-12-02&to=2026-12-02',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ meterId: 'M-1001', readings: [] });
  });

  it('stores a valid reading', async () => {
    const response = await app.inject({ method: 'POST', url: '/readings', payload: reading });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ meterId: 'M-1001', intervalStart, intervalMinutes: 30, quality: 'E' });

    const listResponse = await app.inject({ method: 'GET', url: '/meters/M-1001/readings' });
    const body = listResponse.json<{ readings: unknown[] }>();
    expect(body.readings).toHaveLength(5);
  });

  it('returns a problem for invalid reading input', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings',
      payload: { ...reading, intervalMinutes: 10 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toContain('application/problem+json');
  });

  it('does not store a reading for an unknown meter', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/readings',
      payload: { ...reading, meterId: 'M-9999' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
  });
});
