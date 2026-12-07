import type { FastifyInstance } from 'fastify';
import type { PaymentAttemptStore } from '../src/paymentAttemptStore.js';

export function registerPaymentAttemptsRoute(app: FastifyInstance, attempts: PaymentAttemptStore): void {
  /**
   * GET /payments (Fastify also provides HEAD /payments).
   * Required/optional input fields: none. No path parameters; the handler
   * ignores query parameters and request body and performs no input validation.
   * Success: 200 application/json { attempts: Array<{ paymentId: string,
   * accountId: string, amountCents: number, outcome: "accepted" | "duplicate" |
   * "conflict", submittedAt: string }> }, newest attempt first. IDs have length
   * 1..64 UTF-16 code units without a synthetic-prefix requirement; amountCents
   * is in 1..9007199254740991 and submittedAt is a server-assigned ISO datetime.
   * Empty state: { attempts: [] }. No pagination, filtering, or result limit.
   * No route-specific validation failures or validation error bodies exist.
   */
  app.get('/payments', (_request, reply) => reply.send({ attempts: attempts.allNewestFirst() }));
}