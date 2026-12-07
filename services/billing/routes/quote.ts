import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { calculateQuote } from '../../../packages/domain/src/index.js';
import { sendProblem } from '../../readings/problem.js';

const quoteSchema = z.object({
  kWh: z.number().nonnegative(),
  exportKwh: z.number().nonnegative().optional(),
  exportedKWh: z.number().nonnegative().optional(),
  readAt: z.iso.datetime({ offset: true }),
}).strict();

export function registerQuoteRoute(app: FastifyInstance): void {
  /**
   * POST /quotes
   * Required JSON fields: kWh (finite number >= 0, no upper bound) and readAt
   * (ISO datetime with Z or a UTC offset). Optional: exportKwh or its legacy
   * alias exportedKWh (finite number >= 0, no upper bound, default 0). Unknown
   * fields are rejected. Query
   * parameters are ignored. There is no check against a clock; future dates
   * are accepted. Tariff calculation additionally requires Date.parse to succeed.
   * Success: 200 application/json { currency: "AUD", amount: number,
   * feedInCredit: number, netAmount: number }. Amount is the cent-rounded usage
   * charge (32c/kWh at UTC hours 07..21, otherwise 18c/kWh); credit is 5c/kWh
   * of export, cent-rounded and capped at the usage charge. Net is the
   * cent-rounded difference. Overflow is not rejected: non-finite totals
   * serialize as null rather than numbers.
   * Schema failures (missing/unknown fields, wrong types, negative/non-finite
   * energy, or invalid ISO datetime): 400 application/problem+json
   * { type: "https://meter.example/problems/request-rejected",
   *   title: "Request rejected", status: 400,
   *   detail: "Expected non-negative usage and export energy with an ISO timestamp" }.
   * If a schema-accepted timestamp cannot be parsed, tariff calculation throws:
   * 500 with the same type, title "Internal server error", status 500, and
   * detail "Request could not be processed" (not a route-level 400 or 422).
  * Framework failures use the same envelope: malformed JSON 400, unsupported
  * content type 415, or oversized body 413; detail "Request could not be processed".
   */
  app.post('/quotes', (request, reply) => {
    const parsed = quoteSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(reply, 400, 'Expected non-negative usage and export energy with an ISO timestamp');
    }
    const { exportedKWh, ...quoteInput } = parsed.data;
    return reply.send({
      currency: 'AUD',
      ...calculateQuote({
        ...quoteInput,
        exportKwh: quoteInput.exportKwh ?? exportedKWh,
      }),
    });
  });
}