import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { validateReading } from '../../../packages/domain/src/index.js';
import { sendProblem } from '../problem.js';
import type { ReadingStore } from '../store.js';

export const readingSchema = z.object({
  nmi: z.string(),
  kWh: z.number(),
  readAt: z.iso.datetime({ offset: true }),
  quality: z.enum(['A', 'E', 'S']),
}).strict();

export function registerReadingRoute(app: FastifyInstance, store: ReadingStore, clock: () => Date): void {
  /**
   * POST /readings
   * Required JSON fields: nmi (string matching /^TEST[A-Z0-9]{6}$/), kWh
   * (finite number >= 0, no upper bound), readAt (ISO datetime with Z or a UTC
   * offset, parseable and not later than the supplied clock), and quality
   * ("A", "E", or "S"). No optional fields; unknown JSON fields are rejected.
   * The handler does not use or validate query parameters.
   * Success: 201 application/json { status: "accepted" }; stores the reading.
  * Schema failures (missing/unknown fields, wrong types, non-finite kWh,
  * invalid ISO datetime or quality): 400 application/problem+json with
   * { type: "https://meter.example/problems/request-rejected",
   *   title: "Request rejected", status: 400,
   *   detail: "Expected a reading with nmi, kWh, readAt and quality" }.
   * Semantic failures: the same problem body with status 422 and detail equal
   * to the applicable messages joined by "; " in this order:
   * "NMI must be 10 characters starting with TEST";
   * "kWh must be a finite, non-negative number";
   * "readAt must be a valid timestamp not in the future";
   * "quality must be A, E or S" (invalid quality is normally caught at schema).
  * Framework failures use the same envelope: malformed JSON 400, unsupported
  * content type 415, or oversized body 413; detail "Request could not be processed".
   */
  app.post('/readings', (request, reply) => {
    const parsed = readingSchema.safeParse(request.body);
    if (!parsed.success) {
      store.reject();
      return sendProblem(reply, 400, 'Expected a reading with nmi, kWh, readAt and quality');
    }
    const result = validateReading(parsed.data, clock());
    if (!result.valid) {
      store.reject();
      return sendProblem(reply, 422, result.errors.join('; '));
    }
    store.add(parsed.data);
    return reply.code(201).send({ status: 'accepted' });
  });
}