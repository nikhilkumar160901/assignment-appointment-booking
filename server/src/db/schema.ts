import type { Database } from 'better-sqlite3';

/**
 * Schema v1. Integrity rules live in the database, not just in application code:
 *  - UNIQUE(mentor_id, start_utc)                     → a mentor can never be double-booked
 *  - daily_seq IN (1,2) + UNIQUE(mentor_id, mentor_local_date, daily_seq)
 *                                                     → never more than 2 classes per mentor per day
 *  - UNIQUE(parent_email, start_utc)                  → no duplicate submissions
 * All instants are ISO-8601 UTC strings ("…Z"); all zones are IANA names.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE mentors (
    id               INTEGER PRIMARY KEY,
    name             TEXT    NOT NULL,
    email            TEXT    NOT NULL UNIQUE,
    timezone         TEXT    NOT NULL,
    expertise        TEXT    NOT NULL,
    bio              TEXT    NOT NULL,
    years_experience INTEGER NOT NULL CHECK (years_experience >= 0)
  );

  CREATE TABLE mentor_availability (
    id               INTEGER PRIMARY KEY,
    mentor_id        INTEGER NOT NULL REFERENCES mentors(id) ON DELETE CASCADE,
    weekday          INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    start_time       TEXT    NOT NULL CHECK (start_time GLOB '[0-2][0-9]:[0-5][0-9]'),
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 60 AND 1440)
  );
  CREATE INDEX idx_availability_mentor ON mentor_availability(mentor_id);

  CREATE TABLE bookings (
    id                TEXT    PRIMARY KEY,
    mentor_id         INTEGER NOT NULL REFERENCES mentors(id),
    start_utc         TEXT    NOT NULL,
    end_utc           TEXT    NOT NULL,
    mentor_local_date TEXT    NOT NULL,
    daily_seq         INTEGER NOT NULL CHECK (daily_seq IN (1, 2)),
    parent_name       TEXT    NOT NULL,
    parent_email      TEXT    NOT NULL,
    child_name        TEXT    NOT NULL,
    parent_timezone   TEXT    NOT NULL,
    class_link        TEXT    NOT NULL UNIQUE,
    created_at        TEXT    NOT NULL,
    CHECK (end_utc > start_utc),
    UNIQUE (mentor_id, start_utc),
    UNIQUE (mentor_id, mentor_local_date, daily_seq),
    UNIQUE (parent_email, start_utc)
  );
  CREATE INDEX idx_bookings_start ON bookings(start_utc);
  CREATE INDEX idx_bookings_mentor_day ON bookings(mentor_local_date, mentor_id);

  CREATE TABLE notifications (
    id              INTEGER PRIMARY KEY,
    booking_id      TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    recipient_role  TEXT NOT NULL CHECK (recipient_role IN ('parent', 'mentor')),
    recipient_name  TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    timezone        TEXT NOT NULL,
    subject         TEXT NOT NULL,
    body            TEXT NOT NULL,
    created_at      TEXT NOT NULL,
    UNIQUE (booking_id, recipient_role)
  );
  `,
];

/** Applies pending migrations, tracked with SQLite's built-in user_version. */
export function migrate(db: Database): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
