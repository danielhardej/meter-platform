import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendProblem } from '../../readings/problem.js';
import type { NotificationStore } from '../src/notificationStore.js';

const notificationSchema = z.object({
  notificationId: z.string().max(64).regex(/^test-notification-[A-Za-z0-9-]+$/),
  accountId: z.string().max(64).regex(/^test-account-[A-Za-z0-9-]+$/),
  kind: z.enum(['bill-ready', 'payment-received']),
}).strict();

export function registerNotificationRoute(app: FastifyInstance, store: NotificationStore, clock: () => Date): void {
  /**
   * POST /notifications
   * Required JSON fields: notificationId (string matching
   * /^test-notification-[A-Za-z0-9-]+$/, length 19..64), accountId (string
   * matching /^test-account-[A-Za-z0-9-]+$/, length 14..64), and kind
   * ("bill-ready" or "payment-received"). No optional fields; unknown fields
   * are rejected. Query parameters are ignored. IDs are checked for format,
   * not account existence; notificationId must be unique in this app's queue.
   * Success: 202 application/json { status: "queued" }; stores the event with
   * an ISO queuedAt supplied by the server clock. No external delivery occurs.
   * Schema failures (missing/unknown fields, wrong types, invalid ID format or
   * length, or unsupported kind): 400 application/problem+json
   * { type: "https://meter.example/problems/request-rejected",
   *   title: "Request rejected", status: 400,
   *   detail: "Expected synthetic notification and account IDs with a supported notification kind" }.
   * Reusing a notificationId, including an identical request: the same body
   * with status 409 and detail "Notification ID is already queued"; no record
   * is added or replaced. Errors do not echo IDs or the request payload.
  * Framework failures use the same envelope: malformed JSON 400, unsupported
  * content type 415, or oversized body 413; detail "Request could not be processed".
   */
  app.post('/notifications', (request, reply) => {
    const parsed = notificationSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(reply, 400, 'Expected synthetic notification and account IDs with a supported notification kind');
    }
    if (!store.add(parsed.data, clock())) {
      return sendProblem(reply, 409, 'Notification ID is already queued');
    }
    return reply.code(202).send({ status: 'queued' });
  });
}