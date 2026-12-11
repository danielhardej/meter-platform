import type { FastifyInstance } from 'fastify';
import { meterPathSchema } from '../meterSchemas.js';
import type { MeterStore } from '../meterStore.js';
import { sendProblem } from '../problem.js';

export function registerMeterRoute(app: FastifyInstance, store: MeterStore): void {
  app.get('/meters/:meterId', (request, reply) => {
    const parsed = meterPathSchema.safeParse(request.params);
    if (!parsed.success) {
      return sendProblem(reply, 400, 'Invalid meter ID');
    }

    const meter = store.meter(parsed.data.meterId);
    if (!meter) {
      return sendProblem(reply, 404, 'Meter not found');
    }

    return reply.send(meter);
  });
}
