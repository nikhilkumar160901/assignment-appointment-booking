import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_PATH: z.string().min(1).default('./data/booking.db'),
  BOOKING_WINDOW_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  MIN_NOTICE_MINUTES: z.coerce.number().int().min(0).max(7 * 24 * 60).default(120),
  CLASS_LINK_BASE_URL: z.url().default('https://class.codeyoung.example'),
});

export interface Config {
  port: number;
  databasePath: string;
  bookingWindowDays: number;
  minNoticeMinutes: number;
  classLinkBaseUrl: string;
}

/** Parses and validates environment variables; fails fast with a readable message. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const e = parsed.data;
  return {
    port: e.PORT,
    databasePath: e.DATABASE_PATH,
    bookingWindowDays: e.BOOKING_WINDOW_DAYS,
    minNoticeMinutes: e.MIN_NOTICE_MINUTES,
    classLinkBaseUrl: e.CLASS_LINK_BASE_URL.replace(/\/+$/, ''),
  };
}
