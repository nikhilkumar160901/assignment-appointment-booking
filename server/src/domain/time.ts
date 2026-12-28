/**
 * All time-zone logic lives here, as pure functions.
 *
 * Rules of the road:
 *  - Instants are UTC epoch millis internally and ISO-8601 UTC strings ("…Z") at the edges.
 *  - Zones are IANA names ("America/New_York"). Fixed offsets/abbreviations ("EST", "GMT+5") are rejected,
 *    because they silently break across DST transitions.
 *  - Local wall-clock times are only ever *produced* for display, never parsed from clients, so
 *    nonexistent (spring-forward) and ambiguous (fall-back) local times can't enter the system.
 */
import { DateTime, IANAZone } from 'luxon';
import { SLOT_MINUTES } from './rules.js';

export const SLOT_MS = SLOT_MINUTES * 60_000;

/** IANA region zones ("Area/Location", incl. tzdb aliases like "Asia/Calcutta") plus UTC. */
export function isSupportedTimeZone(zone: string): boolean {
  if (zone === 'UTC' || zone === 'Etc/UTC') return true;
  // "EST", "EST5EDT", "GMT", "Etc/GMT+5" are valid tzdb names but are fixed offsets / legacy rules.
  if (!zone.includes('/') || zone.startsWith('Etc/')) return false;
  return IANAZone.isValidZone(zone);
}

export const toUtcIso = (ms: number): string => new Date(ms).toISOString();

/** Parse an ISO-8601 instant that carries an offset ("Z" or "+05:30"). Returns epoch millis or null. */
export function parseInstant(iso: string): number | null {
  const dt = DateTime.fromISO(iso, { setZone: true });
  return dt.isValid ? dt.toMillis() : null;
}

export const isOnSlotGrid = (ms: number): boolean => ms % SLOT_MS === 0;

const ceilToGrid = (ms: number): number => Math.ceil(ms / SLOT_MS) * SLOT_MS;

/** Calendar date ("YYYY-MM-DD") of an instant in a zone. */
export function localDate(ms: number, zone: string): string {
  return DateTime.fromMillis(ms, { zone }).toISODate()!;
}

/**
 * [start, end) of a local calendar day, as UTC millis.
 * DST days are 23 or 25 hours long here, which is the point.
 */
export function localDayBounds(date: string, zone: string): { startMs: number; endMs: number } | null {
  const start = DateTime.fromISO(date, { zone }).startOf('day');
  if (!start.isValid) return null;
  return { startMs: start.toMillis(), endMs: start.plus({ days: 1 }).toMillis() };
}

/** Weekly working-hours rule, in the mentor's own zone. */
export interface WeeklyRule {
  weekday: number; // ISO 1 (Mon) – 7 (Sun): the day the shift STARTS
  startTime: string; // "HH:mm"
  durationMinutes: number; // may run past local midnight
}

/**
 * Grid-aligned slot starts (UTC millis) inside [fromMs, toMs) that fit entirely within a mentor's shifts.
 * Shifts are built in the mentor's zone, so a DST change in that zone would be honoured too.
 */
export function generateShiftSlots(rules: WeeklyRule[], zone: string, fromMs: number, toMs: number): number[] {
  const slots = new Set<number>();
  // Start a day early: a shift that began yesterday may run past midnight into the range.
  let day = DateTime.fromMillis(fromMs, { zone }).startOf('day').minus({ days: 1 });
  const lastDay = DateTime.fromMillis(toMs, { zone }).startOf('day');

  while (day <= lastDay) {
    for (const rule of rules) {
      if (rule.weekday !== day.weekday) continue;
      const [hour, minute] = rule.startTime.split(':').map(Number);
      const shiftStartMs = day.set({ hour, minute }).toMillis();
      const shiftEndMs = shiftStartMs + rule.durationMinutes * 60_000;
      for (let s = ceilToGrid(shiftStartMs); s + SLOT_MS <= shiftEndMs; s += SLOT_MS) {
        if (s >= fromMs && s < toMs) slots.add(s);
      }
    }
    day = day.plus({ days: 1 });
  }
  return [...slots].sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------------------------

/**
 * Intl only gives friendly abbreviations for some locale/zone pairs (verified on Node 24 ICU):
 *   America/* → en-US ("EST", "PDT"), Europe/London → en-GB ("BST"), Asia/Kolkata → en-IN ("IST").
 * Try each and keep the first that isn't just an offset ("GMT+1"). Europe/Dublin in summer has no
 * abbreviation in any locale. That is fine: we always print the UTC offset too, which also avoids
 * confusing Irish Standard Time ("IST") with India Standard Time ("IST").
 */
const ABBREVIATION_LOCALES = ['en-US', 'en-GB', 'en-IN'];
const OFFSET_ONLY = /^(GMT|UTC)[+\-−]/;

/**
 * Fallback when the runtime's Intl data has no abbreviation (it varies by ICU/CLDR version: a Chromium
 * build showed only "UTC+0" for London while Node shows "GMT"). Keyed by zone, then UTC offset in minutes.
 * Europe/Dublin summer is deliberately absent: Irish "IST" would clash with India's "IST", so it shows
 * the bare offset ("UTC+1"). Keep in sync with the other copy (server/src/domain/time.ts, web/src/lib/time.ts).
 */
const KNOWN_ABBREVIATIONS: Record<string, Record<number, string>> = {
  'Europe/London': { 0: 'GMT', 60: 'BST' },
  'Europe/Dublin': { 0: 'GMT' },
  'Asia/Kolkata': { 330: 'IST' },
  'Asia/Calcutta': { 330: 'IST' },
};

export function zoneAbbreviation(ms: number, zone: string): string | null {
  const dt = DateTime.fromMillis(ms, { zone });
  for (const locale of ABBREVIATION_LOCALES) {
    const name = dt.setLocale(locale).toFormat('ZZZZ');
    if (name && !OFFSET_ONLY.test(name)) return name;
  }
  return KNOWN_ABBREVIATIONS[zone]?.[dt.offset] ?? null;
}

/** 330 → "UTC+5:30", -240 → "UTC-4", 0 → "UTC+0". */
export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

export interface LocalTimeView {
  timezone: string;
  date: string; // "Tue, 16 Mar 2027"
  startTime: string; // "4:00 PM"
  endTime: string; // "5:00 PM"
  abbreviation: string | null; // "EDT" (at start)
  utcOffset: string; // "UTC-4" (at start)
  endsNextDay: boolean; // e.g. 11:30 PM – 12:30 AM
  /** Full unambiguous label, e.g. "Tue, 16 Mar 2027, 4:00 PM – 5:00 PM EDT (UTC-4)". */
  label: string;
  startLocalIso: string; // ISO with the zone's offset at that instant
}

const zoneSuffix = (abbr: string | null, offset: string) =>
  abbr === 'UTC' ? 'UTC' : abbr ? `${abbr} (${offset})` : `(${offset})`;

export function describeInterval(startMs: number, endMs: number, zone: string): LocalTimeView {
  const start = DateTime.fromMillis(startMs, { zone }).setLocale('en-US');
  const end = DateTime.fromMillis(endMs, { zone }).setLocale('en-US');
  const abbreviation = zoneAbbreviation(startMs, zone);
  const utcOffset = formatUtcOffset(start.offset);
  const startTime = start.toFormat('h:mm a');
  const endTime = end.toFormat('h:mm a');
  const date = start.toFormat('EEE, d MMM yyyy');
  const endsNextDay = end.toISODate() !== start.toISODate();

  // If a DST change falls inside the class (e.g. 1:00 AM EDT – 1:00 AM EST), label both ends.
  let range: string;
  if (end.offset !== start.offset) {
    const endSuffix = zoneSuffix(zoneAbbreviation(endMs, zone), formatUtcOffset(end.offset));
    range = `${startTime} ${zoneSuffix(abbreviation, utcOffset)} – ${endTime} ${endSuffix}`;
  } else {
    range = `${startTime} – ${endTime} ${zoneSuffix(abbreviation, utcOffset)}`;
  }

  return {
    timezone: zone,
    date,
    startTime,
    endTime,
    abbreviation,
    utcOffset,
    endsNextDay,
    label: `${date}, ${range}${endsNextDay ? ' (ends next day)' : ''}`,
    startLocalIso: start.toISO()!,
  };
}
