import { z } from 'zod';
import { AppError } from '../domain/errors.js';
import { isSupportedTimeZone } from '../domain/time.js';

/** Parses untrusted input or throws a 400 with one entry per invalid field. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => ({ field: i.path.join('.') || '(root)', message: i.message }));
  throw new AppError(400, 'VALIDATION_ERROR', 'Some of the information provided is invalid.', details);
}

export const timezoneSchema = z
  .string({ error: 'Time zone is required' })
  .trim()
  .refine(isSupportedTimeZone, {
    message: 'Must be an IANA time zone such as "America/New_York" or "Europe/London" (abbreviations like "EST" are not accepted)',
  });

export const dateSchema = z.iso.date({ error: 'Must be a date in YYYY-MM-DD format' });

const name = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`);

export const slotsQuerySchema = z.object({ date: dateSchema, timezone: timezoneSchema });

export const availabilityQuerySchema = z.object({ timezone: timezoneSchema });

const startUtcSchema = z.iso.datetime({ offset: true, error: 'Must be an ISO-8601 date-time, e.g. 2027-03-16T20:00:00Z' });

export const alternativesQuerySchema = z.object({ startUtc: startUtcSchema });

export const createBookingSchema = z.object({
  startUtc: startUtcSchema,
  timezone: timezoneSchema,
  parentName: name('Parent name'),
  parentEmail: z.string({ error: 'Email is required' }).trim().pipe(z.email({ error: 'Please enter a valid email address' }).max(254)),
  childName: name("Child's name"),
});

export const bookingIdSchema = z.object({ id: z.uuid({ error: 'Invalid booking id' }) });

export const mentorIdSchema = z.object({ id: z.coerce.number({ error: 'Invalid mentor id' }).int().positive() });

export const scheduleQuerySchema = z.object({ from: dateSchema.optional(), to: dateSchema.optional() });
