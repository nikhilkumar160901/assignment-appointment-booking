import type { Config } from '../config.js';
import type { Clock } from '../domain/clock.js';
import { ALTERNATIVES_LIMIT, MAX_CLASSES_PER_MENTOR_PER_DAY } from '../domain/rules.js';
import { SLOT_MS, generateShiftSlots, localDate, localDayBounds, toUtcIso } from '../domain/time.js';
import type { BookingRepository } from '../repositories/bookingRepository.js';
import type { MentorRepository } from '../repositories/mentorRepository.js';

const DAY_MS = 24 * 60 * 60_000;

export interface SlotAvailability {
  startMs: number;
  endMs: number;
  /** Mentors whose working hours cover this slot. */
  workingMentorIds: number[];
  /** Working mentors who are free and under their daily limit, best assignment candidate first. */
  eligibleMentorIds: number[];
}

export interface SlotDto {
  startUtc: string;
  endUtc: string;
  available: boolean;
}

export interface DayAvailabilityDto {
  date: string; // parent-local "YYYY-MM-DD"
  availableSlots: number;
  totalSlots: number;
}

export interface NextAvailableDto {
  date: string; // parent-local
  startUtc: string;
}

export const toSlotDto = (s: SlotAvailability): SlotDto => ({
  startUtc: toUtcIso(s.startMs),
  endUtc: toUtcIso(s.endMs),
  available: s.eligibleMentorIds.length > 0,
});

/**
 * Availability is computed on read from working-hours rules and existing bookings.
 * There is no materialised slots table to keep in sync. The result is *advisory*: bookingService
 * re-runs the same computation inside the write transaction, and DB constraints have the final say.
 */
export class AvailabilityService {
  constructor(
    private readonly mentors: MentorRepository,
    private readonly bookings: BookingRepository,
    private readonly config: Config,
    private readonly clock: Clock,
  ) {}

  /** [start, end) in which a class may start: now + minimum notice … now + window. */
  bookingWindow(): { startMs: number; endMs: number } {
    const now = this.clock.now().toMillis();
    return {
      startMs: now + this.config.minNoticeMinutes * 60_000,
      endMs: now + this.config.bookingWindowDays * DAY_MS,
    };
  }

  isInBookingWindow(startMs: number): boolean {
    const w = this.bookingWindow();
    return startMs >= w.startMs && startMs < w.endMs;
  }

  /** Every slot in [fromMs, toMs) that at least one mentor works, with its eligible mentors. */
  computeSlots(fromMs: number, toMs: number): SlotAvailability[] {
    if (fromMs >= toMs) return [];
    const mentors = this.mentors.listWithRules();

    // Mentor-local dates of slots in range are within ±1 day of the UTC dates (offsets are ≤ 14h).
    const occupancy = this.bookings.listOccupancy(localDate(fromMs - DAY_MS, 'UTC'), localDate(toMs + DAY_MS, 'UTC'));
    const taken = new Set(occupancy.map((o) => `${o.mentorId}|${o.startUtc}`));
    const dayLoad = new Map<string, number>();
    for (const o of occupancy) {
      const key = `${o.mentorId}|${o.mentorLocalDate}`;
      dayLoad.set(key, (dayLoad.get(key) ?? 0) + 1);
    }

    const bySlot = new Map<number, { working: number[]; eligible: Array<{ id: number; load: number }> }>();
    for (const mentor of mentors) {
      for (const startMs of generateShiftSlots(mentor.rules, mentor.timezone, fromMs, toMs)) {
        let entry = bySlot.get(startMs);
        if (!entry) bySlot.set(startMs, (entry = { working: [], eligible: [] }));
        entry.working.push(mentor.id);

        // The "day" for the limit is the mentor-local date the class STARTS on.
        const load = dayLoad.get(`${mentor.id}|${localDate(startMs, mentor.timezone)}`) ?? 0;
        if (!taken.has(`${mentor.id}|${toUtcIso(startMs)}`) && load < MAX_CLASSES_PER_MENTOR_PER_DAY) {
          entry.eligible.push({ id: mentor.id, load });
        }
      }
    }

    return [...bySlot.entries()]
      .sort(([a], [b]) => a - b)
      .map(([startMs, { working, eligible }]) => ({
        startMs,
        endMs: startMs + SLOT_MS,
        workingMentorIds: working,
        // Equal distribution: least-loaded mentor that day first, then lowest id (deterministic).
        eligibleMentorIds: eligible.sort((a, b) => a.load - b.load || a.id - b.id).map((e) => e.id),
      }));
  }

  /** Slots in the booking window. */
  private windowSlots(fromMs: number, toMs: number): SlotAvailability[] {
    const w = this.bookingWindow();
    return this.computeSlots(Math.max(fromMs, w.startMs), Math.min(toMs, w.endMs));
  }

  /** All slots (available and full) on a parent-local date, plus a pointer to the next open slot if none are open. */
  getSlotsForDate(date: string, timezone: string): { slots: SlotDto[]; nextAvailable: NextAvailableDto | null } {
    const bounds = localDayBounds(date, timezone);
    if (!bounds) return { slots: [], nextAvailable: null };
    const slots = this.windowSlots(bounds.startMs, bounds.endMs);
    const anyOpen = slots.some((s) => s.eligibleMentorIds.length > 0);
    const nextAvailable = anyOpen ? null : (this.findFirstAvailable(bounds.endMs) ?? this.findFirstAvailable(-Infinity));
    return {
      slots: slots.map(toSlotDto),
      nextAvailable: nextAvailable
        ? { date: localDate(nextAvailable.startMs, timezone), startUtc: toUtcIso(nextAvailable.startMs) }
        : null,
    };
  }

  /** Per parent-local day across the whole booking window, for the date picker. */
  getAvailabilityByDay(timezone: string): DayAvailabilityDto[] {
    const w = this.bookingWindow();
    const slots = this.computeSlots(w.startMs, w.endMs);
    const counts = new Map<string, { available: number; total: number }>();
    for (const s of slots) {
      const date = localDate(s.startMs, timezone);
      const c = counts.get(date) ?? { available: 0, total: 0 };
      c.total++;
      if (s.eligibleMentorIds.length > 0) c.available++;
      counts.set(date, c);
    }

    const days: DayAvailabilityDto[] = [];
    const last = localDate(w.endMs - 1, timezone);
    for (let d = this.clock.now().setZone(timezone).startOf('day'); d.toISODate()! <= last; d = d.plus({ days: 1 })) {
      const date = d.toISODate()!;
      const c = counts.get(date);
      days.push({ date, availableSlots: c?.available ?? 0, totalSlots: c?.total ?? 0 });
    }
    return days;
  }

  /** The open slots nearest to a requested time (either side), in chronological order. */
  findAlternatives(requestedMs: number, limit = ALTERNATIVES_LIMIT): SlotDto[] {
    const w = this.bookingWindow();
    return this.computeSlots(w.startMs, w.endMs)
      .filter((s) => s.startMs !== requestedMs && s.eligibleMentorIds.length > 0)
      .sort((a, b) => Math.abs(a.startMs - requestedMs) - Math.abs(b.startMs - requestedMs) || a.startMs - b.startMs)
      .slice(0, limit)
      .sort((a, b) => a.startMs - b.startMs)
      .map(toSlotDto);
  }

  private findFirstAvailable(afterMs: number): SlotAvailability | undefined {
    return this.windowSlots(afterMs, Infinity).find((s) => s.eligibleMentorIds.length > 0);
  }
}
