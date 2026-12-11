import { z } from 'zod';

export const meterIdSchema = z.string().regex(/^M-[0-9]{4}$/);

export const meterPathSchema = z.object({ meterId: meterIdSchema }).strict();

export const meterReadingSchema = z.object({
  meterId: meterIdSchema,
  intervalStart: z.iso.datetime({ offset: true }).refine((value) => value.endsWith('+10:00')),
  intervalMinutes: z.union([z.literal(5), z.literal(15), z.literal(30)]),
  kwh: z.number().min(0),
  quality: z.enum(['A', 'E']),
}).strict();

const localDateSchema = z.iso.date();

export const meterReadingQuerySchema = z.object({
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
}).strict().refine(({ from, to }) => from === undefined || to === undefined || from <= to);
