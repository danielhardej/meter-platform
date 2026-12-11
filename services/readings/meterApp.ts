import Fastify from 'fastify';
import type { FastifyError } from 'fastify';
import { registerMeterReadingRoute } from './routes/meterReading.js';
import { registerMeterReadingsRoute } from './routes/meterReadings.js';
import { registerMeterRoute } from './routes/meter.js';
import { MeterStore } from './meterStore.js';
import { sendProblem } from './problem.js';

export function buildMeterApp(store = new MeterStore()) {
  const app = Fastify({ logger: false });

  app.setErrorHandler((error: FastifyError, _request, reply) =>
    sendProblem(reply, error.statusCode ?? 500, 'Request could not be processed'));
  app.setNotFoundHandler((_request, reply) => sendProblem(reply, 404, 'Route not found'));

  registerMeterRoute(app, store);
  registerMeterReadingsRoute(app, store);
  registerMeterReadingRoute(app, store);
  return app;
}
