import type { FastifyInstance } from 'fastify';
import type { NotificationStore } from '../src/notificationStore.js';

export function registerNotificationsListRoute(app: FastifyInstance, store: NotificationStore): void {
  app.get('/notifications', (_request, reply) => reply.send({ notifications: store.allNewestFirst() }));
}