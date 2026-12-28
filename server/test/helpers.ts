import request from 'supertest';
import { DateTime } from 'luxon';
import { buildServices, createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { openDatabase } from '../src/db/connection.js';
import { seedMentors } from '../src/db/seedData.js';
import { fixedClock } from '../src/domain/clock.js';
import { silentNotifier } from '../src/services/notifier.js';
import type { WeeklyRule } from '../src/domain/time.js';

export const testConfig = (overrides: Partial<Config> = {}): Config => ({
  port: 0,
  databasePath: ':memory:',
  bookingWindowDays: 14,
  minNoticeMinutes: 120,
  classLinkBaseUrl: 'https://class.test',
  ...overrides,
});

export interface CustomMentor {
  name?: string;
  timezone?: string;
  rules: WeeklyRule[];
}

/** Same shift every day of the week. */
export const daily = (startTime: string, durationMinutes: number): WeeklyRule[] =>
  [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime, durationMinutes }));

/**
 * A seeded in-memory app with a frozen clock. By default the 10 real seed mentors are used;
 * pass `mentors` to build a small, fully controlled roster instead.
 */
export function setup(nowIso: string, overrides: Partial<Config> = {}, mentors?: CustomMentor[]) {
  const config = testConfig(overrides);
  const db = openDatabase(config.databasePath);
  const deps = { db, config, clock: fixedClock(nowIso), notifier: silentNotifier };
  const services = buildServices(deps);
  if (mentors) {
    mentors.forEach((m, i) =>
      services.mentorRepo.insert(
        {
          name: m.name ?? `Mentor ${i + 1}`,
          email: `mentor${i + 1}@mentors.test`,
          timezone: m.timezone ?? 'Asia/Kolkata',
          expertise: 'Coding',
          bio: 'Test mentor',
          yearsExperience: 5,
        },
        m.rules,
      ),
    );
  } else {
    seedMentors(services.mentorRepo);
  }
  const app = createApp(deps);
  const api = request(app);
  let n = 0;

  /** POST /api/bookings with sensible defaults and a unique parent email. */
  const book = (startUtc: string, extra: Record<string, unknown> = {}) =>
    api.post('/api/bookings').send({
      startUtc,
      timezone: 'Europe/London',
      parentName: 'Test Parent',
      parentEmail: `parent${++n}@example.com`,
      childName: 'Kid',
      ...extra,
    });

  return { db, config, services, app, api, book };
}

/** "2027-01-05 23:30" in Asia/Kolkata → ISO UTC. */
export const ist = (local: string) => DateTime.fromFormat(local, 'yyyy-MM-dd HH:mm', { zone: 'Asia/Kolkata' }).toUTC().toISO()!;

/** "2027-03-14 01:00" in any zone → ISO UTC. */
export const at = (local: string, zone: string) => DateTime.fromFormat(local, 'yyyy-MM-dd HH:mm', { zone }).toUTC().toISO()!;

type SlotsBody = { slots: Array<{ startUtc: string; endUtc: string; available: boolean }> };

/** UTC start times from a GET /api/slots response. */
export const slotStarts = (body: SlotsBody) => body.slots.map((s) => s.startUtc);
