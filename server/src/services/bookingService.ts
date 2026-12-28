import { randomBytes, randomUUID } from 'node:crypto';
import type { Config } from '../config.js';
import type { DB } from '../db/connection.js';
import type { Clock } from '../domain/clock.js';
import { AppError, notFound } from '../domain/errors.js';
import { composeConfirmations } from '../domain/messages.js';
import { MAX_CLASSES_PER_MENTOR_PER_DAY } from '../domain/rules.js';
import { SLOT_MS, isOnSlotGrid, localDate, parseInstant, toUtcIso } from '../domain/time.js';
import type { Booking, BookingRepository, Notification } from '../repositories/bookingRepository.js';
import type { Mentor, MentorRepository } from '../repositories/mentorRepository.js';
import type { AvailabilityService } from './availabilityService.js';
import { toBookingDto, viewsFor, type BookingDto } from './dto.js';
import type { Notifier } from './notifier.js';

export interface BookingInput {
  startUtc: string; // ISO-8601 instant with offset; normalised to UTC
  timezone: string; // parent's IANA zone (already validated)
  parentName: string;
  parentEmail: string;
  childName: string;
}

type Attempt =
  | { kind: 'booked'; booking: Booking; mentor: Mentor; notifications: Notification[] }
  | { kind: 'unavailable'; reason: 'FULLY_BOOKED' | 'NO_MENTOR_WORKING' };

const duplicateBooking = () =>
  new AppError(409, 'DUPLICATE_BOOKING', 'You already have a trial class booked at this time.');

const isUniqueViolation = (e: unknown): e is Error & { code: string } =>
  e instanceof Error && 'code' in e && (e as { code: string }).code === 'SQLITE_CONSTRAINT_UNIQUE';

export class BookingService {
  constructor(
    private readonly db: DB,
    private readonly mentors: MentorRepository,
    private readonly bookings: BookingRepository,
    private readonly availability: AvailabilityService,
    private readonly notifier: Notifier,
    private readonly config: Config,
    private readonly clock: Clock,
  ) {}

  book(input: BookingInput): BookingDto {
    const startMs = parseInstant(input.startUtc);
    if (startMs === null) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid start time.', [{ field: 'startUtc', message: 'Invalid ISO-8601 instant' }]);
    }
    if (!isOnSlotGrid(startMs)) {
      throw new AppError(422, 'SLOT_NOT_ON_GRID', 'Classes start on the hour. Please pick one of the listed times.');
    }
    if (!this.availability.isInBookingWindow(startMs)) {
      const w = this.availability.bookingWindow();
      throw new AppError(
        422,
        'OUTSIDE_BOOKING_WINDOW',
        `Trial classes can be booked ${this.describeNotice()} and up to ${this.config.bookingWindowDays} days ahead.`,
        { windowStartUtc: toUtcIso(w.startMs), windowEndUtc: toUtcIso(w.endMs) },
      );
    }

    const normalised = { ...input, parentEmail: input.parentEmail.trim().toLowerCase() };

    // BEGIN IMMEDIATE takes SQLite's write lock up front, so concurrent bookings (even from other
    // processes) are serialised and each one re-reads fresh availability.
    const attempt = this.db.transaction(() => this.attemptBooking(startMs, normalised)).immediate();

    if (attempt.kind === 'unavailable') {
      const message =
        attempt.reason === 'FULLY_BOOKED'
          ? 'Sorry, all our mentors are booked at this time. Please choose one of the nearby times below.'
          : 'No mentors teach at this time. Please choose one of the nearby times below.';
      throw new AppError(409, 'SLOT_UNAVAILABLE', message, {
        reason: attempt.reason,
        requestedStartUtc: toUtcIso(startMs),
        alternatives: this.availability.findAlternatives(startMs),
      });
    }

    this.notifier.send(attempt.notifications);
    return toBookingDto(attempt.booking, attempt.mentor, attempt.notifications);
  }

  getById(id: string): BookingDto {
    const booking = this.bookings.findById(id);
    if (!booking) throw notFound('Booking');
    const mentor = this.mentors.findById(booking.mentorId)!;
    return toBookingDto(booking, mentor, this.bookings.listNotifications(id));
  }

  /** Runs inside the write transaction. Must stay synchronous. */
  private attemptBooking(startMs: number, input: BookingInput): Attempt {
    const startUtc = toUtcIso(startMs);
    if (this.bookings.findByParentAndStart(input.parentEmail, startUtc)) throw duplicateBooking();

    const slot = this.availability.computeSlots(startMs, startMs + SLOT_MS)[0];
    if (!slot || slot.workingMentorIds.length === 0) return { kind: 'unavailable', reason: 'NO_MENTOR_WORKING' };

    for (const mentorId of slot.eligibleMentorIds) {
      const mentor = this.mentors.findById(mentorId)!;
      const mentorLocalDate = localDate(startMs, mentor.timezone); // the day the class STARTS, mentor-local
      const used = this.bookings.usedDailySeqs(mentorId, mentorLocalDate);
      const dailySeq = Array.from({ length: MAX_CLASSES_PER_MENTOR_PER_DAY }, (_, i) => i + 1).find((n) => !used.includes(n));
      if (dailySeq === undefined) continue;

      const now = toUtcIso(this.clock.now().toMillis());
      const booking: Booking = {
        // UUID v4 from a CSPRNG (122 random bits): the id is the parent's access key to their
        // confirmation (GET /api/bookings/:id), so it must not be guessable or sequential.
        id: randomUUID(),
        mentorId,
        startUtc,
        endUtc: toUtcIso(startMs + SLOT_MS),
        mentorLocalDate,
        dailySeq,
        parentName: input.parentName,
        parentEmail: input.parentEmail,
        childName: input.childName,
        parentTimezone: input.timezone,
        classLink: `${this.config.classLinkBaseUrl}/trial/${randomBytes(9).toString('base64url')}`,
        createdAt: now,
      };

      try {
        this.bookings.insert(booking);
      } catch (e) {
        // Backstop: the constraints reject anything the checks above missed. A failed INSERT aborts
        // only that statement, not the transaction, so we can move on to the next candidate mentor.
        if (isUniqueViolation(e)) {
          if (e.message.includes('bookings.parent_email')) throw duplicateBooking();
          continue;
        }
        throw e;
      }

      const { parentView, mentorView } = viewsFor(booking, mentor);
      const notifications: Notification[] = composeConfirmations({
        classLink: booking.classLink,
        dailySeq,
        parent: { name: input.parentName, email: input.parentEmail, childName: input.childName, timezone: input.timezone, view: parentView },
        mentor: { ...mentor, view: mentorView },
      }).map((m) => ({ ...m, bookingId: booking.id, createdAt: now }));
      for (const n of notifications) this.bookings.insertNotification(n);

      return { kind: 'booked', booking, mentor, notifications };
    }
    return { kind: 'unavailable', reason: 'FULLY_BOOKED' };
  }

  private describeNotice(): string {
    const m = this.config.minNoticeMinutes;
    if (m === 0) return 'from now';
    if (m % 60 === 0) return `at least ${m / 60} hour${m === 60 ? '' : 's'} in advance`;
    return `at least ${m} minutes in advance`;
  }
}
