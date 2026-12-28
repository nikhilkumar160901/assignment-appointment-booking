import { IANAZone } from 'luxon';

export interface ZoneOption {
  zone: string;
  label: string;
}

/** Pinned at the top of the picker: where our parents usually are, plus India for reference. */
export const PINNED_GROUPS: Array<{ group: string; zones: ZoneOption[] }> = [
  {
    group: 'United States',
    zones: [
      { zone: 'America/New_York', label: 'Eastern Time (New York)' },
      { zone: 'America/Chicago', label: 'Central Time (Chicago)' },
      { zone: 'America/Denver', label: 'Mountain Time (Denver)' },
      { zone: 'America/Phoenix', label: 'Arizona (Phoenix, no DST)' },
      { zone: 'America/Los_Angeles', label: 'Pacific Time (Los Angeles)' },
      { zone: 'America/Anchorage', label: 'Alaska (Anchorage)' },
      { zone: 'Pacific/Honolulu', label: 'Hawaii (Honolulu)' },
    ],
  },
  {
    group: 'UK & Ireland',
    zones: [
      { zone: 'Europe/London', label: 'United Kingdom (London)' },
      { zone: 'Europe/Dublin', label: 'Ireland (Dublin)' },
    ],
  },
  { group: 'India', zones: [{ zone: 'Asia/Kolkata', label: 'India (Kolkata)' }] },
];

const PINNED = new Set(PINNED_GROUPS.flatMap((g) => g.zones.map((z) => z.zone)));

/** Same rule as the server: real IANA region zones or UTC, never abbreviations / fixed offsets. */
export function isSupportedZone(zone: string): boolean {
  if (zone === 'UTC' || zone === 'Etc/UTC') return true;
  if (!zone.includes('/') || zone.startsWith('Etc/')) return false;
  return IANAZone.isValidZone(zone);
}

export function detectTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isSupportedZone(zone) ? zone : null;
  } catch {
    return null;
  }
}

/** "America/Argentina/Buenos_Aires" → "Buenos Aires (America/Argentina)" */
/** Legacy tzdb names some browsers still report (Chrome reports "Asia/Calcutta"). */
const ALIASES: Record<string, string> = { 'Asia/Calcutta': 'Asia/Kolkata', 'US/Eastern': 'America/New_York', 'US/Pacific': 'America/Los_Angeles' };

export function zoneDisplayName(zone: string): string {
  const canonical = ALIASES[zone] ?? zone;
  const pinned = PINNED_GROUPS.flatMap((g) => g.zones).find((z) => z.zone === canonical);
  if (pinned) return pinned.label;
  const parts = zone.split('/');
  const city = (parts.pop() ?? zone).replace(/_/g, ' ');
  return parts.length ? `${city} (${parts.join('/').replace(/_/g, ' ')})` : city;
}

let cachedAll: string[] | null = null;

/** Every other zone the browser knows, for the "All time zones" group. */
export function otherTimeZones(): string[] {
  if (!cachedAll) {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
    const all = intl.supportedValuesOf?.('timeZone') ?? [];
    cachedAll = all.filter((z) => isSupportedZone(z) && !PINNED.has(z)).sort();
  }
  return cachedAll;
}
