import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendProblem } from '../../readings/problem.js';
import { handlePayment } from '../src/handlePayment.js';
import type { PaymentLedger } from '../src/handlePayment.js';
import type { PaymentAttemptOutcome, PaymentAttemptStore } from '../src/paymentAttemptStore.js';

const paymentSchema = z.object({
  paymentId: z.string().min(1).max(64),
  accountId: z.string().min(1).max(64),
  amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
}).strict();

export function registerPaymentRoute(
  app: FastifyInstance,
  ledger: PaymentLedger,
  attempts: PaymentAttemptStore,
  clock: () => Date,
): void {
  /**
   * POST /payments
   * Required JSON fields: paymentId and accountId (strings of 1..64 UTF-16
   * code units; whitespace and non-synthetic IDs are accepted), and amountCents
   * (integer in 1..9007199254740991). No optional fields; unknown fields fail.
   * The handler does not use or validate query parameters.
   * Success: 201 application/json { status: "accepted" } for a new payment;
   * 200 { status: "duplicate" } for an ID with the same account and amount.
   * Schema failures (missing/unknown fields, wrong types, invalid lengths,
   * non-integer, non-positive, or unsafe cents): 400 application/problem+json
   * { type: "https://meter.example/problems/request-rejected",
   *   title: "Request rejected", status: 400,
   *   detail: "Expected a payment ID, synthetic account ID and positive integer cents" }.
   * A reused ID with different account or amount: the same envelope with
   * status 409 and detail "Payment conflicts with an existing payment".
   * Every schema-valid attempt, including duplicates and conflicts, is recorded.
  * Framework failures use the same envelope: malformed JSON 400, unsupported
  * content type 415, or oversized body 413; detail "Request could not be processed".
   */
  app.post('/payments', (request, reply) => {
    const parsed = paymentSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendProblem(reply, 400, 'Expected a payment ID, synthetic account ID and positive integer cents');
    }
    const result = handlePayment(parsed.data, ledger);
    const outcome: PaymentAttemptOutcome = result.status === 'rejected' ? 'conflict' : result.status;
    attempts.add(parsed.data, outcome, clock());
    if (result.status === 'rejected') {
      return sendProblem(reply, 409, 'Payment conflicts with an existing payment');
    }
    return reply.code(result.status === 'accepted' ? 201 : 200).send(result);
  });
}