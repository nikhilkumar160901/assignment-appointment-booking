import { DateTime } from 'luxon';

/** Injected everywhere "now" matters, so tests can freeze time (e.g. on a DST transition day). */
export interface Clock {
  now(): DateTime;
}

export const systemClock: Clock = { now: () => DateTime.utc() };

export const fixedClock = (iso: string): Clock => {
  const at = DateTime.fromISO(iso, { zone: 'utc' });
  if (!at.isValid) throw new Error(`Invalid clock time: ${iso}`);
  return { now: () => at };
};
