import type { FastifyInstance } from 'fastify';
import type { NotificationStore } from '../src/notificationStore.js';

export function registerNotificationsListRoute(app: FastifyInstance, store: NotificationStore): void {
  /**
   * GET /notifications (Fastify also provides HEAD /notifications).
   * Required/optional input fields: none. No path parameters; the handler
   * ignores query parameters and request body and performs no input validation.
   * Success: 200 application/json { notifications: Array<{ notificationId:
   * string, accountId: string, kind: "bill-ready" | "payment-received",
   * queuedAt: string }> }, newest accepted first. IDs retain the POST format
   * constraints (notificationId 19..64, accountId 14..64 ASCII characters);
   * queuedAt is a server-assigned ISO datetime. Empty state:
   * { notifications: [] }. No pagination, filtering, or result limit.
   * No route-specific validation failures or validation error bodies exist.
   */
  app.get('/notifications', (_request, reply) => reply.send({ notifications: store.allNewestFirst() }));
}