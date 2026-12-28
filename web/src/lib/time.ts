/**
 * Display helpers. The browser formats slot times itself (it has the instant and the zone), using the
 * same rules as the server: abbreviation if Intl has a real one, always followed by the UTC offset.
 */
import { DateTime } from 'luxon';

/** Every class is one 60-minute slot (server: SLOT_MINUTES). */
export const SLOT_MS = 60 * 60_000;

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

const at = (iso: string, zone: string) => DateTime.fromISO(iso, { zone }).setLocale('en-US');

export function zoneAbbreviation(iso: string, zone: string): string | null {
  const dt = DateTime.fromISO(iso, { zone });
  for (const locale of ABBREVIATION_LOCALES) {
    const name = dt.setLocale(locale).toFormat('ZZZZ');
    if (name && !OFFSET_ONLY.test(name)) return name;
  }
  return KNOWN_ABBREVIATIONS[zone]?.[dt.offset] ?? null;
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  const m = abs % 60;
  return `UTC${sign}${Math.floor(abs / 60)}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

/** "EST (UTC-5)", "BST (UTC+1)", "UTC+1" (Dublin summer), "UTC". */
export function zoneLabel(iso: string, zone: string): string {
  const abbr = zoneAbbreviation(iso, zone);
  const offset = formatUtcOffset(at(iso, zone).offset);
  if (abbr === 'UTC') return 'UTC';
  return abbr ? `${abbr} (${offset})` : offset;
}

export const offsetMinutes = (iso: string, zone: string) => at(iso, zone).offset;

/** "4:00 PM" */
export const formatTime = (iso: string, zone: string) => at(iso, zone).toFormat('h:mm a');

/** "Tue, 5 Jan" */
export const formatShortDate = (iso: string, zone: string) => at(iso, zone).toFormat('EEE, d MMM');

/** Suffix used inside full labels, identical to the server's: "EST (UTC-5)", "(UTC+1)", "UTC". */
function labelSuffix(iso: string, zone: string): string {
  const abbr = zoneAbbreviation(iso, zone);
  const offset = formatUtcOffset(at(iso, zone).offset);
  if (abbr === 'UTC') return 'UTC';
  return abbr ? `${abbr} (${offset})` : `(${offset})`;
}

/** "Tue, 5 Jan 2027, 4:00 PM – 5:00 PM EST (UTC-5)", the same string the server puts in confirmations. */
export function formatSlotLabel(startUtc: string, endUtc: string, zone: string): string {
  const s = at(startUtc, zone);
  const e = at(endUtc, zone);
  const range =
    s.offset === e.offset
      ? `${s.toFormat('h:mm a')} – ${e.toFormat('h:mm a')} ${labelSuffix(startUtc, zone)}`
      : `${s.toFormat('h:mm a')} ${labelSuffix(startUtc, zone)} – ${e.toFormat('h:mm a')} ${labelSuffix(endUtc, zone)}`;
  return `${s.toFormat('EEE, d MMM yyyy')}, ${range}`;
}

/** Local calendar date of an instant: "2027-01-05". */
export const localDateOf = (iso: string, zone: string) => at(iso, zone).toISODate()!;

/** For a plain calendar date ("2027-01-05"): weekday + day/month parts. */
export function dateParts(date: string) {
  const d = DateTime.fromISO(date).setLocale('en-US');
  return { weekday: d.toFormat('EEE'), dayMonth: d.toFormat('d MMM'), long: d.toFormat('EEEE, d MMMM') };
}

export const todayIn = (zone: string) => DateTime.now().setZone(zone).toISODate()!;

export type PartOfDay = 'Early morning' | 'Morning' | 'Afternoon' | 'Evening' | 'Night';

export function partOfDay(iso: string, zone: string): PartOfDay {
  const h = at(iso, zone).hour;
  if (h < 5) return 'Early morning';
  if (h < 12) return 'Morning';
  if (h >= 12 && h < 17) return 'Afternoon';
  if (h >= 17 && h < 21) return 'Evening';
  return 'Night';
}
