import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../readings/app.js';

const submittedAt = '2026-12-01T10:20:30.000Z';
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp({ clock: () => new Date(submittedAt) });
});

afterEach(async () => {
  await app.close();
});

describe('GET /payments', () => {
  it('returns an empty list', async () => {
    const response = await app.inject({ method: 'GET', url: '/payments' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ attempts: [] });
  });

  it('lists successful attempts from POST /payments newest first and ignores queries', async () => {
    const first = { paymentId: 'ordinary-1', accountId: 'account-1', amountCents: 1 };
    const second = { paymentId: 'ordinary-2', accountId: 'account-2', amountCents: 9007199254740991 };
    await app.inject({ method: 'POST', url: '/payments', payload: first });
    await app.inject({ method: 'POST', url: '/payments', payload: second });

    const response = await app.inject({ method: 'GET', url: '/payments?paymentId=missing&limit=0' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      attempts: [
        { ...second, outcome: 'accepted', submittedAt },
        { ...first, outcome: 'accepted', submittedAt },
      ],
    });
  });

  it('does not impose validation on unsupported query parameters', async () => {
    const response = await app.inject({ method: 'GET', url: '/payments?unexpected=%7Bbad%7D&limit=not-a-number' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ attempts: [] });
  });
});
