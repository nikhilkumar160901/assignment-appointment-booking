/**
 * DST behaviour, pinned to the real 2027 transitions (verified against tzdb on Node 24):
 *   US (America/*)         spring forward Sun 14 Mar 2027 07:00 UTC · fall back Sun 7 Nov 2027 06:00 UTC
 *   UK & Ireland (Europe/) spring forward Sun 28 Mar 2027 01:00 UTC · fall back Sun 31 Oct 2027 01:00 UTC
 * Between those dates only one side has switched ("gap weeks"), so New York is 4 h behind London
 * instead of 5. Mentors are in Asia/Kolkata (no DST), so a fixed IST class moves in parent-local time.
 */
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { describeInterval } from '../src/domain/time.js';
import { setup, slotStarts } from './helpers.js';

const SPRING_NOW = '2027-03-10T00:00:00Z';
const FALL_NOW = '2027-10-25T00:00:00Z';
const WIDE = { bookingWindowDays: 30 }; // so one clock covers both countries' transitions

const offsetOf = (localIso: string) => DateTime.fromISO(localIso, { setZone: true }).offset;

/** Book the same UTC slot as a parent in `timezone`; returns the parent-facing view. */
async function viewFor(nowIso: string, startUtc: string, timezone: string) {
  const { book } = setup(nowIso, WIDE);
  const res = await book(startUtc, { timezone });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.booking as { parentView: { label: string; startLocalIso: string; abbreviation: string | null }; mentorView: { label: string } };
}

describe('a fixed IST class (21:30 IST = 16:00 UTC) as seen by US and UK parents across spring DST', () => {
  it.each([
    // date        zone                 expected parent label (time part)
    ['2027-03-12', 'America/New_York', '11:00 AM – 12:00 PM EST (UTC-5)'], // before any change
    ['2027-03-12', 'Europe/London', '4:00 PM – 5:00 PM GMT (UTC+0)'],
    ['2027-03-16', 'America/New_York', '12:00 PM – 1:00 PM EDT (UTC-4)'], // gap week: US switched…
    ['2027-03-16', 'Europe/London', '4:00 PM – 5:00 PM GMT (UTC+0)'], //           …UK hasn't
    ['2027-03-30', 'America/New_York', '12:00 PM – 1:00 PM EDT (UTC-4)'], // both switched
    ['2027-03-30', 'Europe/London', '5:00 PM – 6:00 PM BST (UTC+1)'],
    ['2027-03-30', 'Europe/Dublin', '5:00 PM – 6:00 PM (UTC+1)'], // no Irish abbreviation (avoids "IST")
  ])('%s in %s → %s', async (date, zone, expected) => {
    const b = await viewFor(SPRING_NOW, `${date}T16:00:00Z`, zone);
    expect(b.parentView.label).toContain(expected);
    // The mentor's time never moves: IST has no DST.
    expect(b.mentorView.label).toContain('9:30 PM – 10:30 PM IST (UTC+5:30)');
  });
});

describe('the same class across autumn DST (UK changes first, then the US)', () => {
  it.each([
    ['2027-10-28', 'America/New_York', '12:00 PM – 1:00 PM EDT (UTC-4)'],
    ['2027-10-28', 'Europe/London', '5:00 PM – 6:00 PM BST (UTC+1)'],
    ['2027-11-02', 'America/New_York', '12:00 PM – 1:00 PM EDT (UTC-4)'], // gap week: UK switched…
    ['2027-11-02', 'Europe/London', '4:00 PM – 5:00 PM GMT (UTC+0)'], //           …US hasn't
    ['2027-11-09', 'America/New_York', '11:00 AM – 12:00 PM EST (UTC-5)'], // both switched
    ['2027-11-09', 'Europe/London', '4:00 PM – 5:00 PM GMT (UTC+0)'],
  ])('%s in %s → %s', async (date, zone, expected) => {
    const b = await viewFor(FALL_NOW, `${date}T16:00:00Z`, zone);
    expect(b.parentView.label).toContain(expected);
    expect(b.mentorView.label).toContain('9:30 PM – 10:30 PM IST (UTC+5:30)');
  });
});

describe('gap weeks: New York ↔ London difference', () => {
  it.each([
    [SPRING_NOW, '2027-03-12', 5], // normal
    [SPRING_NOW, '2027-03-16', 4], // US on DST, UK not yet
    [SPRING_NOW, '2027-03-30', 5], // both on DST
    [FALL_NOW, '2027-10-28', 5], // both on DST
    [FALL_NOW, '2027-11-02', 4], // UK back to GMT, US still on EDT
    [FALL_NOW, '2027-11-09', 5], // both back
  ])('clock %s, class on %s: London is %i h ahead of New York', async (now, date, hours) => {
    const startUtc = `${date}T16:00:00Z`;
    const ny = await viewFor(now, startUtc, 'America/New_York');
    const london = await viewFor(now, startUtc, 'Europe/London');
    expect((offsetOf(london.parentView.startLocalIso) - offsetOf(ny.parentView.startLocalIso)) / 60).toBe(hours);
  });
});

describe('different US zones, including Arizona (no DST) and Hawaii', () => {
  // Pure formatter: 16:00 UTC before and after US spring forward.
  it.each([
    ['America/New_York', '11:00 AM EST (UTC-5)', '12:00 PM EDT (UTC-4)'],
    ['America/Chicago', '10:00 AM CST (UTC-6)', '11:00 AM CDT (UTC-5)'],
    ['America/Denver', '9:00 AM MST (UTC-7)', '10:00 AM MDT (UTC-6)'],
    ['America/Phoenix', '9:00 AM MST (UTC-7)', '9:00 AM MST (UTC-7)'], // Arizona doesn't change
    ['America/Los_Angeles', '8:00 AM PST (UTC-8)', '9:00 AM PDT (UTC-7)'],
    ['America/Anchorage', '7:00 AM AKST (UTC-9)', '8:00 AM AKDT (UTC-8)'],
    ['Pacific/Honolulu', '6:00 AM HST (UTC-10)', '6:00 AM HST (UTC-10)'], // Hawaii doesn't change
  ])('%s: %s → %s', (zone, before, after) => {
    const label = (iso: string) => {
      const v = describeInterval(Date.parse(iso), Date.parse(iso) + 3_600_000, zone);
      return `${v.startTime} ${v.abbreviation} (${v.utcOffset})`;
    };
    expect(label('2027-03-12T16:00:00Z')).toBe(before);
    expect(label('2027-03-16T16:00:00Z')).toBe(after);
  });
});

describe('DST transition days in the parent zone', () => {
  const localLabels = (startUtcs: string[], zone: string) =>
    startUtcs.map((s) => {
      const v = describeInterval(Date.parse(s), Date.parse(s) + 3_600_000, zone);
      return `${v.startTime} ${v.abbreviation ?? v.utcOffset}`;
    });

  it('London spring-forward day (28 Mar) has 23 hours: 17 slots, and no 1:xx AM', async () => {
    const { api } = setup(SPRING_NOW, WIDE);
    const res = await api.get('/api/slots').query({ date: '2027-03-28', timezone: 'Europe/London' });
    const labels = localLabels(slotStarts(res.body), 'Europe/London');
    expect(labels).toHaveLength(17);
    expect(labels.slice(0, 3)).toEqual(['12:00 AM GMT', '2:00 AM BST', '3:00 AM BST']); // 1 AM doesn't exist
    expect(labels.some((l) => /^1:\d\d AM/.test(l))).toBe(false); // (1:00 PM is fine)
  });

  it('London fall-back day (31 Oct) has 25 hours: 19 slots, with BOTH 1:00 AM BST and 1:00 AM GMT', async () => {
    const { api } = setup(FALL_NOW, WIDE);
    const res = await api.get('/api/slots').query({ date: '2027-10-31', timezone: 'Europe/London' });
    const starts = slotStarts(res.body);
    const labels = localLabels(starts, 'Europe/London');
    expect(labels).toHaveLength(19);
    expect(labels.slice(0, 4)).toEqual(['12:00 AM BST', '1:00 AM BST', '1:00 AM GMT', '2:00 AM GMT']);
    // The two "1:00 AM" slots are different instants, an hour apart.
    expect(starts.slice(1, 3)).toEqual(['2027-10-31T00:00:00.000Z', '2027-10-31T01:00:00.000Z']);
  });

  it('Los Angeles spring-forward day (14 Mar): 1:00 AM PST is followed by 3:00 AM PDT', async () => {
    const { api } = setup(SPRING_NOW, WIDE);
    const res = await api.get('/api/slots').query({ date: '2027-03-14', timezone: 'America/Los_Angeles' });
    const labels = localLabels(slotStarts(res.body), 'America/Los_Angeles');
    expect(labels.slice(0, 2)).toEqual(['1:00 AM PST', '3:00 AM PDT']);
    expect(labels).toHaveLength(18);
  });

  it('per-day totals follow local day length (London: 18 / 17 / 18 in spring, 18 / 19 / 18 in autumn)', async () => {
    const totals = async (now: string, dates: string[]) => {
      const { api } = setup(now, WIDE);
      const days = (await api.get('/api/availability').query({ timezone: 'Europe/London' })).body.days as Array<{ date: string; totalSlots: number }>;
      return dates.map((d) => days.find((x) => x.date === d)!.totalSlots);
    };
    expect(await totals(SPRING_NOW, ['2027-03-27', '2027-03-28', '2027-03-29'])).toEqual([18, 17, 18]);
    expect(await totals(FALL_NOW, ['2027-10-30', '2027-10-31', '2027-11-01'])).toEqual([18, 19, 18]);
  });

  it('a class that straddles the change shows both offsets (1:00 AM BST – 1:00 AM GMT)', async () => {
    const { book } = setup(FALL_NOW, WIDE);
    const straddling = (await book('2027-10-31T00:00:00Z')).body.booking;
    expect(straddling.parentView.label).toBe('Sun, 31 Oct 2027, 1:00 AM BST (UTC+1) – 1:00 AM GMT (UTC+0)');
    const next = (await book('2027-10-31T01:00:00Z')).body.booking;
    expect(next.parentView.label).toBe('Sun, 31 Oct 2027, 1:00 AM – 2:00 AM GMT (UTC+0)');
    // Same wall-clock "1:00 AM", two different classes: the booking is by UTC instant, so there's no ambiguity.
    expect(straddling.startUtc).not.toBe(next.startUtc);
  });

  it('a nonexistent local time can never be booked: the API only accepts instants', async () => {
    const { book } = setup(SPRING_NOW, WIDE);
    // "2:30 AM" on 14 Mar in New York doesn't exist. Sending a local time without an offset is rejected outright.
    const res = await book('2027-03-14T02:30:00');
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('startUtc');
  });
});

describe('Ireland vs India "IST"', () => {
  it("a Dublin parent's message never says IST, while the mentor's says IST with its offset", async () => {
    const b = (await viewFor(SPRING_NOW, '2027-03-30T16:00:00Z', 'Europe/Dublin')) as unknown as {
      notifications: Array<{ recipientRole: string; body: string }>;
    };
    const parentMsg = b.notifications.find((n) => n.recipientRole === 'parent')!.body;
    const mentorMsg = b.notifications.find((n) => n.recipientRole === 'mentor')!.body;
    expect(parentMsg).toContain('5:00 PM – 6:00 PM (UTC+1)');
    expect(parentMsg).not.toMatch(/\bIST\b/);
    expect(mentorMsg).toContain('9:30 PM – 10:30 PM IST (UTC+5:30)');
  });
});
