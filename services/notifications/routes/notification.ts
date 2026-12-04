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