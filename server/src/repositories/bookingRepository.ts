import type { DB } from '../db/connection.js';

export interface Booking {
  id: string;
  mentorId: number;
  startUtc: string;
  endUtc: string;
  mentorLocalDate: string;
  dailySeq: number;
  parentName: string;
  parentEmail: string;
  childName: string;
  parentTimezone: string;
  classLink: string;
  createdAt: string;
}

/** The minimum needed to compute availability. */
export type Occupancy = Pick<Booking, 'mentorId' | 'startUtc' | 'mentorLocalDate'>;

export type RecipientRole = 'parent' | 'mentor';

export interface Notification {
  bookingId: string;
  recipientRole: RecipientRole;
  recipientName: string;
  recipientEmail: string;
  timezone: string;
  subject: string;
  body: string;
  createdAt: string;
}

const BOOKING_COLUMNS = `
  id, mentor_id AS mentorId, start_utc AS startUtc, end_utc AS endUtc,
  mentor_local_date AS mentorLocalDate, daily_seq AS dailySeq,
  parent_name AS parentName, parent_email AS parentEmail, child_name AS childName,
  parent_timezone AS parentTimezone, class_link AS classLink, created_at AS createdAt`;

const NOTIFICATION_COLUMNS = `
  booking_id AS bookingId, recipient_role AS recipientRole, recipient_name AS recipientName,
  recipient_email AS recipientEmail, timezone, subject, body, created_at AS createdAt`;

export class BookingRepository {
  constructor(private readonly db: DB) {}

  findById(id: string): Booking | undefined {
    return this.db.prepare(`SELECT ${BOOKING_COLUMNS} FROM bookings WHERE id = ?`).get(id) as Booking | undefined;
  }

  /** Bookings whose mentor-local date falls in [fromDate, toDate] (inclusive, "YYYY-MM-DD"). */
  listOccupancy(fromDate: string, toDate: string): Occupancy[] {
    return this.db
      .prepare(
        `SELECT mentor_id AS mentorId, start_utc AS startUtc, mentor_local_date AS mentorLocalDate
         FROM bookings WHERE mentor_local_date BETWEEN ? AND ?`,
      )
      .all(fromDate, toDate) as Occupancy[];
  }

  findByParentAndStart(parentEmail: string, startUtc: string): Booking | undefined {
    return this.db
      .prepare(`SELECT ${BOOKING_COLUMNS} FROM bookings WHERE parent_email = ? AND start_utc = ?`)
      .get(parentEmail, startUtc) as Booking | undefined;
  }

  usedDailySeqs(mentorId: number, mentorLocalDate: string): number[] {
    return (
      this.db
        .prepare(`SELECT daily_seq AS seq FROM bookings WHERE mentor_id = ? AND mentor_local_date = ?`)
        .all(mentorId, mentorLocalDate) as Array<{ seq: number }>
    ).map((r) => r.seq);
  }

  /** Throws a SqliteError (SQLITE_CONSTRAINT_*) if any integrity rule is violated. */
  insert(b: Booking): void {
    this.db
      .prepare(
        `INSERT INTO bookings (id, mentor_id, start_utc, end_utc, mentor_local_date, daily_seq,
           parent_name, parent_email, child_name, parent_timezone, class_link, created_at)
         VALUES (@id, @mentorId, @startUtc, @endUtc, @mentorLocalDate, @dailySeq,
           @parentName, @parentEmail, @childName, @parentTimezone, @classLink, @createdAt)`,
      )
      .run(b);
  }

  listForMentor(mentorId: number, fromDate: string, toDate: string): Booking[] {
    return this.db
      .prepare(
        `SELECT ${BOOKING_COLUMNS} FROM bookings
         WHERE mentor_id = ? AND mentor_local_date BETWEEN ? AND ? ORDER BY start_utc`,
      )
      .all(mentorId, fromDate, toDate) as Booking[];
  }

  insertNotification(n: Notification): void {
    this.db
      .prepare(
        `INSERT INTO notifications (booking_id, recipient_role, recipient_name, recipient_email,
           timezone, subject, body, created_at)
         VALUES (@bookingId, @recipientRole, @recipientName, @recipientEmail,
           @timezone, @subject, @body, @createdAt)`,
      )
      .run(n);
  }

  listNotifications(bookingId: string): Notification[] {
    return this.db
      .prepare(
        `SELECT ${NOTIFICATION_COLUMNS} FROM notifications WHERE booking_id = ?
         ORDER BY CASE recipient_role WHEN 'parent' THEN 0 ELSE 1 END`,
      )
      .all(bookingId) as Notification[];
  }
}
