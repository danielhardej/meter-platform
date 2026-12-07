import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { validateReadings } from '../../../packages/domain/src/index.js';
import { sendProblem } from '../problem.js';
import type { ReadingStore } from '../store.js';
import { readingSchema } from './reading.js';

const batchSchema = z.object({ readings: z.array(readingSchema).min(1).max(100) }).strict();

export function registerReadingsBatchRoute(app: FastifyInstance, store: ReadingStore, clock: () => Date): void {
  /**
   * POST /readings/batch
   * Required JSON field: readings (array of 1..100 objects). Each object must
   * have nmi (string matching /^TEST[A-Z0-9]{6}$/), kWh (finite number >= 0,
   * no upper bound), readAt (ISO datetime with Z or a UTC offset, parseable and
   * not later than the supplied clock), and quality ("A", "E", or "S").
   * No optional fields; unknown fields in the body or a reading are rejected.
   * Query parameters are not used or validated. Duplicate readings are allowed.
   * Success: 201 application/json { accepted: number }, equal to array length;
   * stores every reading, or stores none when any reading is rejected.
  * Schema failures (missing/unknown fields, wrong types, non-finite kWh,
  * array outside 1..100, invalid ISO datetime or quality): 400 application/problem+json with
   * { type: "https://meter.example/problems/request-rejected",
   *   title: "Request rejected", status: 400,
   *   detail: "Expected between 1 and 100 readings" }.
   * Semantic failures (invalid NMI, negative/non-finite kWh, or unparseable or
   * future timestamp): the same body with status 422 and detail
   * "N readings rejected; the batch was not stored", where N counts rejected
   * readings, not individual errors. Invalid quality is normally a 400.
  * Framework failures use the same envelope: malformed JSON 400, unsupported
  * content type 415, or oversized body 413; detail "Request could not be processed".
   */
  app.post('/readings/batch', (request, reply) => {
    const parsed = batchSchema.safeParse(request.body);
    if (!parsed.success) {
      store.reject();
      return sendProblem(reply, 400, 'Expected between 1 and 100 readings');
    }
    const results = validateReadings(parsed.data.readings, clock());
    const rejected = results.filter((result) => !result.valid).length;
    if (rejected > 0) {
      store.reject(rejected);
      return sendProblem(reply, 422, `${rejected} readings rejected; the batch was not stored`);
    }
    parsed.data.readings.forEach((reading) => store.add(reading));
    return reply.code(201).send({ accepted: parsed.data.readings.length });
  });
}