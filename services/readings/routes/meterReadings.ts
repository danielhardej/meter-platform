import type { FastifyInstance } from 'fastify';
import { meterPathSchema, meterReadingQuerySchema } from '../meterSchemas.js';
import { presentMeterReading } from '../meterResponse.js';
import type { MeterStore } from '../meterStore.js';
import { sendProblem } from '../problem.js';

const nemOffsetMilliseconds = 10 * 60 * 60 * 1000;

function nemDate(value: string): string {
  return new Date(Date.parse(value) + nemOffsetMilliseconds).toISOString().slice(0, 10);
}

export function registerMeterReadingsRoute(app: FastifyInstance, store: MeterStore): void {
  app.get('/meters/:meterId/readings', (request, reply) => {
    const path = meterPathSchema.safeParse(request.params);
    const query = meterReadingQuerySchema.safeParse(request.query);
    if (!path.success || !query.success) {
      return sendProblem(reply, 400, 'Invalid readings request');
    }

    if (!store.meter(path.data.meterId)) {
      return sendProblem(reply, 404, 'Meter not found');
    }

    const readings = store.readingsFor(path.data.meterId)
      .filter((reading) => query.data.from === undefined || nemDate(reading.intervalStart) >= query.data.from)
      .filter((reading) => query.data.to === undefined || nemDate(reading.intervalStart) <= query.data.to)
      .sort((left, right) => Date.parse(left.intervalStart) - Date.parse(right.intervalStart))
      .map(presentMeterReading);

    return reply.send({ meterId: path.data.meterId, readings });
  });
}
