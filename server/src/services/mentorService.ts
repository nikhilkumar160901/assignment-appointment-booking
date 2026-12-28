import { DateTime } from 'luxon';
import type { Config } from '../config.js';
import type { Clock } from '../domain/clock.js';
import { AppError, notFound } from '../domain/errors.js';
import { MAX_CLASSES_PER_MENTOR_PER_DAY } from '../domain/rules.js';
import type { LocalTimeView } from '../domain/time.js';
import type { BookingRepository } from '../repositories/bookingRepository.js';
import type { MentorRepository } from '../repositories/mentorRepository.js';
import { toMentorDto, viewsFor, type MentorDto } from './dto.js';

export interface ScheduleDayDto {
  date: string; // mentor-local "YYYY-MM-DD"
  classCount: number;
  maxClasses: number;
  classes: Array<{
    bookingId: string;
    startUtc: string;
    endUtc: string;
    childName: string;
    parentTimezone: string;
    mentorView: LocalTimeView;
    parentView: LocalTimeView;
  }>;
}

export class MentorService {
  constructor(
    private readonly mentors: MentorRepository,
    private readonly bookings: BookingRepository,
    private readonly config: Config,
    private readonly clock: Clock,
  ) {}

  list(): MentorDto[] {
    return this.mentors.list().map(toMentorDto);
  }

  /**
   * A mentor's classes grouped by the mentor-local day they start on (the day the 2-class limit applies to).
   * There is no login yet, so this endpoint is effectively public: it deliberately omits the parent's
   * name, email and the class link. The mentor gets those in their confirmation message.
   */
  schedule(mentorId: number, from?: string, to?: string): { mentor: MentorDto; timezone: string; days: ScheduleDayDto[] } {
    const mentor = this.mentors.findById(mentorId);
    if (!mentor) throw notFound('Mentor');

    const zone = mentor.timezone;
    const fromDay = from ? DateTime.fromISO(from, { zone }) : this.clock.now().setZone(zone).startOf('day');
    const toDay = to ? DateTime.fromISO(to, { zone }) : fromDay.plus({ days: this.config.bookingWindowDays });
    if (toDay < fromDay) throw new AppError(400, 'VALIDATION_ERROR', '"to" must not be before "from".');
    if (toDay.diff(fromDay, 'days').days > 62) throw new AppError(400, 'VALIDATION_ERROR', 'Date range is limited to 62 days.');

    const rows = this.bookings.listForMentor(mentorId, fromDay.toISODate()!, toDay.toISODate()!);
    const days: ScheduleDayDto[] = [];
    for (let d = fromDay; d <= toDay; d = d.plus({ days: 1 })) {
      const date = d.toISODate()!;
      const classes = rows
        .filter((b) => b.mentorLocalDate === date)
        .map((b) => ({
          bookingId: b.id,
          startUtc: b.startUtc,
          endUtc: b.endUtc,
          childName: b.childName,
          parentTimezone: b.parentTimezone,
          ...viewsFor(b, mentor),
        }));
      days.push({ date, classCount: classes.length, maxClasses: MAX_CLASSES_PER_MENTOR_PER_DAY, classes });
    }
    return { mentor: toMentorDto(mentor), timezone: zone, days };
  }
}
