/**
 * Real concurrency: N separate processes, each with its own SQLite connection to the same database
 * file, release their bookings at the same instant. Nothing is mocked or serialised by the test.
 * Correctness comes from BEGIN IMMEDIATE + the schema's UNIQUE/CHECK constraints.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/connection.js';
import { seedMentors } from '../src/db/seedData.js';
import { MentorRepository } from '../src/repositories/mentorRepository.js';
import { ist } from './helpers.js';

const NOW = '2027-01-04T00:00:00Z';
const WORKER = fileURLToPath(new URL('./concurrency/bookingWorker.ts', import.meta.url));

type Result = { ok: true; startUtc: string; mentorId: number } | { ok: false; code: string };
type WorkerReport = { pid: number; startedAt: number; finishedAt: number; results: Result[] };

const tmpDirs: string[] = [];
afterEach(() => {
  for (const d of tmpDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function freshDb(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-race-'));
  tmpDirs.push(dir);
  const file = path.join(dir, 'race.db');
  const db = openDatabase(file); // file DB in WAL mode, migrated
  seedMentors(new MentorRepository(db));
  db.close();
  return file;
}

/** Start one process per job list, wait until all are READY, then release them together. */
async function race(dbPath: string, jobLists: Array<Array<{ startUtc: string; email: string }>>): Promise<WorkerReport[]> {
  const children = jobLists.map((jobs) =>
    spawn(process.execPath, ['--import', 'tsx', WORKER, dbPath, NOW, JSON.stringify(jobs)], { stdio: ['pipe', 'pipe', 'inherit'] }),
  );
  const lines = children.map((child) => {
    let buf = '';
    const waiters: Array<(line: string) => void> = [];
    const queue: string[] = [];
    child.stdout!.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        const w = waiters.shift();
        if (w) w(line);
        else queue.push(line);
      }
    });
    return () => new Promise<string>((resolve) => (queue.length ? resolve(queue.shift()!) : waiters.push(resolve)));
  });

  for (const next of lines) expect(await next()).toBe('READY');
  for (const child of children) child.stdin!.write('GO\n'); // release everyone at once
  const reports = await Promise.all(lines.map(async (next) => JSON.parse(await next()) as WorkerReport));
  await Promise.all(children.map((c) => new Promise((r) => (c.exitCode !== null ? r(null) : c.once('exit', r)))));
  return reports;
}

const readBookings = (dbPath: string) => {
  const db = new Database(dbPath, { readonly: true });
  const rows = db
    .prepare('SELECT mentor_id AS mentorId, start_utc AS startUtc, mentor_local_date AS day, daily_seq AS seq FROM bookings')
    .all() as Array<{ mentorId: number; startUtc: string; day: string; seq: number }>;
  db.close();
  return rows;
};

function expectNoUnexpectedErrors(reports: WorkerReport[]) {
  const codes = new Set(reports.flatMap((r) => r.results.filter((x) => !x.ok).map((x) => (x as { code: string }).code)));
  for (const c of codes) expect(['SLOT_UNAVAILABLE']).toContain(c); // no SQLITE_BUSY, no constraint leaks
}

function expectRealOverlap(reports: WorkerReport[]) {
  // Every worker started before the slowest one finished: their attempts genuinely overlapped in time.
  const lastStart = Math.max(...reports.map((r) => r.startedAt));
  const firstFinish = Math.min(...reports.map((r) => r.finishedAt));
  expect(new Set(reports.map((r) => r.pid)).size).toBe(reports.length);
  expect(lastStart).toBeLessThanOrEqual(firstFinish + 50);
}

describe('concurrent bookings from separate processes / connections', () => {
  it('8 processes × 3 attempts on ONE slot with 5 mentors → exactly 5 bookings, each a different mentor', { timeout: 60_000 }, async () => {
    const dbPath = freshDb();
    const slot = '2027-01-05T12:00:00Z';
    const reports = await race(
      dbPath,
      Array.from({ length: 8 }, (_, w) => Array.from({ length: 3 }, (_, j) => ({ startUtc: slot, email: `w${w}.j${j}@race.test` }))),
    );

    const ok = reports.flatMap((r) => r.results).filter((x) => x.ok);
    expect(ok).toHaveLength(5);
    expectNoUnexpectedErrors(reports);
    expectRealOverlap(reports);

    const rows = readBookings(dbPath);
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((r) => r.mentorId)).size).toBe(5); // nobody double-booked
  });

  it('8 processes each try every UK/EU slot of one IST day → exactly 10 bookings: 5 mentors × 2, never 3', { timeout: 60_000 }, async () => {
    const dbPath = freshDb();
    const daySlots = ['14:30', '15:30', '16:30', '17:30', '18:30', '19:30', '20:30', '21:30', '22:30', '23:30'].map((t) => ist(`2027-01-05 ${t}`));
    const reports = await race(
      dbPath,
      Array.from({ length: 8 }, (_, w) =>
        // Each worker walks the day in a different order to maximise collisions on different slots.
        daySlots.map((_, j) => daySlots[(j + w) % daySlots.length]!).map((startUtc, j) => ({ startUtc, email: `w${w}.s${j}@race.test` })),
      ),
    );

    expectNoUnexpectedErrors(reports);
    expectRealOverlap(reports);

    const rows = readBookings(dbPath);
    expect(rows).toHaveLength(10);
    const perMentor = new Map<number, number>();
    for (const r of rows) perMentor.set(r.mentorId, (perMentor.get(r.mentorId) ?? 0) + 1);
    expect([...perMentor.values()]).toEqual([2, 2, 2, 2, 2]);
    expect(new Set(rows.map((r) => `${r.mentorId}|${r.startUtc}`)).size).toBe(10); // no slot double-booked
    expect(rows.every((r) => r.day === '2027-01-05' && (r.seq === 1 || r.seq === 2))).toBe(true);
  });
});

describe('the constraints are the last line of defence, even across connections', () => {
  it('two connections that both read stale state and then write cannot double-book or exceed the limit', () => {
    const dbPath = freshDb();
    const a = new Database(dbPath);
    const b = new Database(dbPath);
    const insert = (db: Database.Database, id: string, start: string, seq: number) =>
      db
        .prepare(
          `INSERT INTO bookings (id, mentor_id, start_utc, end_utc, mentor_local_date, daily_seq, parent_name, parent_email,
             child_name, parent_timezone, class_link, created_at) VALUES (?, 1, ?, ?, '2027-01-05', ?, 'P', ?, 'K', 'UTC', ?, 'now')`,
        )
        .run(id, start, new Date(Date.parse(start) + 3_600_000).toISOString(), seq, `${id}@x`, `link-${id}`);

    // Both connections "check" first: each sees mentor 1 free at 12:00 with no classes that day…
    const used = (db: Database.Database) => db.prepare(`SELECT COUNT(*) n FROM bookings WHERE mentor_id = 1`).get() as { n: number };
    expect(used(a).n).toBe(0);
    expect(used(b).n).toBe(0);
    // …then both write, as a naive check-then-insert would.
    insert(a, 'a', '2027-01-05T12:00:00.000Z', 1);
    expect(() => insert(b, 'b', '2027-01-05T12:00:00.000Z', 1)).toThrow(/UNIQUE constraint failed/); // same slot
    expect(() => insert(b, 'c', '2027-01-05T15:00:00.000Z', 1)).toThrow(/UNIQUE constraint failed/); // same daily token
    insert(b, 'd', '2027-01-05T15:00:00.000Z', 2); // 2nd class that day is fine
    expect(() => insert(a, 'e', '2027-01-05T16:00:00.000Z', 3)).toThrow(/CHECK constraint failed/); // a 3rd is impossible
    a.close();
    b.close();
    expect(readBookings(dbPath)).toHaveLength(2);
  });
});
