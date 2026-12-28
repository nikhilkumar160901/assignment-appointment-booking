import request from 'supertest';
import { DateTime } from 'luxon';
import { buildServices, createApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { openDatabase } from '../src/db/connection.js';
import { seedMentors } from '../src/db/seedData.js';
import { fixedClock } from '../src/domain/clock.js';
import { silentNotifier } from '../src/services/notifier.js';

export const testConfig = (overrides: Partial<Config> = {}): Config => ({
  port: 0,
  databasePath: ':memory:',
  bookingWindowDays: 14,
  minNoticeMinutes: 120,
  classLinkBaseUrl: 'https://class.test',
  ...overrides,
});

/** A seeded in-memory app with a frozen clock. */
export function setup(nowIso: string, overrides: Partial<Config> = {}) {
  const config = testConfig(overrides);
  const db = openDatabase(config.databasePath);
  const deps = { db, config, clock: fixedClock(nowIso), notifier: silentNotifier };
  const services = buildServices(deps);
  seedMentors(services.mentorRepo);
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
