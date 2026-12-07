# Module 5: Copilot CLI /fleet Demo

## Purpose

`module-5-demo` starts from the local `module-3-base` tip. It prepares three
independent service areas for parallel `/fleet` work: existing route behavior is
documented in JSDoc immediately above each handler registration, while tests
that exercise route request validation are intentionally absent. Domain,
storage, listing, UI and static-serving tests remain where they do not exercise
route request rejection. No runtime route behavior or dependency versions change.

## Services And Routes

| Service | JSON Routes | Handler Files |
| --- | --- | --- |
| `services/readings` | `POST /readings`, `POST /readings/batch`, `GET /readings` | `routes/reading.ts`, `routes/readingsBatch.ts`, `routes/readingsList.ts` |
| `services/billing` | `POST /payments`, `GET /payments`, `POST /quotes` | `routes/payment.ts`, `routes/paymentAttempts.ts`, `routes/quote.ts` |
| `services/notifications` | `POST /notifications`, `GET /notifications` | `routes/notification.ts`, `routes/notificationsList.ts` |

The JSON services have 3, 3 and 2 handler files respectively; no route was added.
Fastify also provides HEAD for the GET routes. The readings service retains its
ancillary `serveUi.ts` registration helper, documented separately: when a built
index exists, it serves GET/HEAD `/`, `/index.html` and built asset paths. Its
static-plugin behavior is unchanged.

## Allowed Demo Commands

Run only these validation commands, from the repository root, one at a time:

```sh
npx vitest run services/readings
npx vitest run services/billing
npx vitest run services/notifications
npm run verify
```

Use Node 22. The existing root Vitest config excludes `dist/**` for direct CLI
and npm commands, preserves default exclusions, and fails when no tests match.
It uses one forked worker per process. No Vitest config change was needed here.
On the preparation machine (Windows), interactive full-suite attempts stalled;
the same `npm run verify` passed with the process environment `CI=true`. The
three service filters passed without that setting. Lint, both builds and all
65 remaining tests passed; no dependency or configuration workaround was added.

## Fenced Files

Do not modify these files during the demo:

- `services/billing/src/billingRun.ts`
- `package.json`
- `package-lock.json`

The base `tsconfig.json` is also unchanged and must remain unchanged. Do not
change route behavior to make it agree with a preferred contract; test the
documented current behavior and report gaps instead. This branch does not change
`main` or `module-3-base`.

## Removed Validation Coverage

Whole mixed test files were deleted, including their happy-path cases:

| Service | Deleted Test Files | Remaining Service Tests |
| --- | --- | --- |
| Readings | `routes/reading.test.ts`, `routes/readingsBatch.test.ts`, `routes/readingsList.test.ts` | `serveUi.test.ts` (2 tests) |
| Billing | `routes/payment.test.ts`, `routes/paymentAttempts.test.ts`, `routes/quote.test.ts` | `src/handlePayment.test.ts` (7), `src/paymentAttemptStore.test.ts` (3) |
| Notifications | `routes/notification.test.ts` | `routes/notificationsList.test.ts` (4), `src/notificationStore.test.ts` (6) |

The readings-list and payment-attempts files exercised invalid submissions
indirectly, so they were removed too. The case `does not list a duplicate
notification twice` was removed from `notificationsList.test.ts`; its rejected
POST should not remain as indirect request-rejection coverage. The retained
listing cases use normal accepted requests only. Unit tests of invalid cents or
duplicate IDs remain: they exercise business logic or stores, not HTTP handlers.
No service needed a new smoke test.

## Preserved Contract Gaps

- Readings: no energy upper bound or duplicate-submission detection. GET query
  parameters are ignored; there is no pagination or result limit.
- Billing: payment/account IDs need only be strings of length 1..64; whitespace
  and non-synthetic IDs are accepted, with no account-existence lookup. Quotes
  accept future timestamps and have no energy upper bounds. A schema-accepted
  timestamp that fails tariff parsing produces a safe 500 rather than a
  route-level validation error. Arithmetic overflow is not rejected and
  non-finite quote totals serialize as null. GET query parameters are ignored,
  with no pagination or result limit.
- Notifications: account IDs are checked for synthetic format, not account
  existence, and either ID's suffix may contain only hyphens. GET query
  parameters are ignored, with no pagination or result limit. Notifications
  are queued in memory; no external delivery is performed.

These are deliberately reported, not repaired. All error contracts use the
existing safe `application/problem+json` envelope, not raw identifiers or input.

## Reset

From `module-5-demo`, reset the exercise with:

```sh
git reset --hard origin/module-5-demo && git clean -fd
```

This is destructive: it discards tracked changes and deletes untracked files.
It requires an existing, fetched `origin/module-5-demo` reference. Preparing this
branch does not push it or create that remote reference; the reset command is
documented here, not executed as part of preparation.