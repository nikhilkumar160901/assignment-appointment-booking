/**
 * A separate OS process with its OWN SQLite connection, like a second (third, …) API server sharing
 * one database file. It prepares, prints READY, waits for "GO" on stdin (so all workers start at
 * the same moment), runs its booking attempts as fast as it can, and prints the results as JSON.
 *
 * argv: <dbPath> <nowIso> <jobsJson>   jobs = [{ startUtc, email }]
 */
import { createInterface } from 'node:readline';
import { buildServices } from '../../src/app.js';
import { openDatabase } from '../../src/db/connection.js';
import { fixedClock } from '../../src/domain/clock.js';
import { AppError } from '../../src/domain/errors.js';
import { silentNotifier } from '../../src/services/notifier.js';

const [dbPath, nowIso, jobsJson] = process.argv.slice(2) as [string, string, string];
const jobs = JSON.parse(jobsJson) as Array<{ startUtc: string; email: string }>;

const db = openDatabase(dbPath);
const config = { port: 0, databasePath: dbPath, bookingWindowDays: 14, minNoticeMinutes: 120, classLinkBaseUrl: 'https://class.test' };
const { bookings } = buildServices({ db, config, clock: fixedClock(nowIso), notifier: silentNotifier });

process.stdout.write('READY\n');

createInterface({ input: process.stdin }).once('line', () => {
  const startedAt = Date.now();
  const results = jobs.map((job) => {
    try {
      const b = bookings.book({ startUtc: job.startUtc, timezone: 'Europe/London', parentName: 'Racer', parentEmail: job.email, childName: 'Kid' });
      return { ok: true as const, startUtc: b.startUtc, mentorId: b.mentor.id };
    } catch (e) {
      // Anything other than an expected AppError (e.g. SQLITE_BUSY) is reported as-is so the test fails loudly.
      return { ok: false as const, code: e instanceof AppError ? e.code : `UNEXPECTED: ${(e as Error).message}` };
    }
  });
  process.stdout.write(`${JSON.stringify({ pid: process.pid, startedAt, finishedAt: Date.now(), results })}\n`);
  db.close();
  process.exit(0);
});
