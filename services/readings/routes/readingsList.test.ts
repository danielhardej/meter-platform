import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

const now = '2026-12-07T10:00:00.000Z';
const firstReading = {
  nmi: 'TEST000001',
  kWh: 1,
  readAt: '2026-12-07T09:00:00Z',
  quality: 'A',
};
const secondReading = {
  nmi: 'TEST000002',
  kWh: 2.5,
  readAt: '2026-12-07T09:30:00+00:00',
  quality: 'E',
};
const thirdReading = {
  nmi: 'TEST000003',
  kWh: 0,
  readAt: now,
  quality: 'S',
};

describe('GET /readings', () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    app = buildApp({ clock: () => new Date(now) });
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns an empty list and ignores query parameters', async () => {
    const response = await app.inject({ method: 'GET', url: '/readings?limit=0&unknown=value' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ readings: [] });
  });

  it('lists submissions from both POST routes newest accepted first without filtering queries', async () => {
    const singleResponse = await app.inject({ method: 'POST', url: '/readings', payload: firstReading });
    const batchResponse = await app.inject({
      method: 'POST',
      url: '/readings/batch',
      payload: { readings: [secondReading, thirdReading] },
    });

    expect(singleResponse.statusCode).toBe(201);
    expect(batchResponse.statusCode).toBe(201);

    const response = await app.inject({ method: 'GET', url: '/readings?limit=1&nmi=TEST000001' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ readings: [thirdReading, secondReading, firstReading] });
  });

  it('does not validate a GET request body or query values', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/readings?limit=not-a-number',
      payload: { unexpected: true },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ readings: [] });
  });
});
