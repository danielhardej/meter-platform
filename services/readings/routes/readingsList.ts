import type { FastifyInstance } from 'fastify';
import type { ReadingStore } from '../store.js';

export function registerReadingsListRoute(app: FastifyInstance, store: ReadingStore): void {
  /**
   * GET /readings (Fastify also provides HEAD /readings).
   * Required/optional input fields: none. No path parameters; the handler
   * ignores query parameters and request body and performs no input validation.
   * Success: 200 application/json { readings: Array<{ nmi: string, kWh: number,
   * readAt: string, quality: "A" | "E" | "S" }> }, newest accepted first;
   * an empty store returns { readings: [] }. No pagination or result limit.
   * No route-specific validation failures or validation error bodies exist.
   */
  app.get('/readings', (_request, reply) => reply.send({ readings: store.all().reverse() }));
}