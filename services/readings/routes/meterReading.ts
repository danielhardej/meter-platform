import type { FastifyInstance } from 'fastify';
import { meterReadingSchema } from '../meterSchemas.js';
import { presentMeterReading } from '../meterResponse.js';
import type { MeterStore } from '../meterStore.js';
import { sendProblem } from '../problem.js';

export function registerMeterReadingRoute(app: FastifyInstance, store: MeterStore): void {
  app.post('/readings', (request, reply) => {
    const parsed = meterReadingSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(reply, 400, 'Expected a meter reading');
    }

    if (!store.meter(parsed.data.meterId)) {
      return sendProblem(reply, 404, 'Meter not found');
    }

    const reading = store.addReading(parsed.data);
    return reply.code(201).send(presentMeterReading(reading));
  });
}
