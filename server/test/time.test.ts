import { describe, expect, it } from 'vitest';
import {
  describeInterval,
  formatUtcOffset,
  generateShiftSlots,
  isOnSlotGrid,
  isSupportedTimeZone,
  localDate,
  toUtcIso,
} from '../src/domain/time.js';

const ms = Date.parse;
const HOUR = 3_600_000;

describe('isSupportedTimeZone', () => {
  it.each(['America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Dublin', 'Asia/Kolkata', 'UTC', 'US/Eastern', 'Asia/Calcutta'])(
    'accepts %s',
    (z) => expect(isSupportedTimeZone(z)).toBe(true),
  );
  it.each(['EST', 'GMT', 'EST5EDT', 'Etc/GMT+5', 'UTC+5', '+05:30', 'Mars/Base', ''])('rejects %s', (z) =>
    expect(isSupportedTimeZone(z)).toBe(false),
  );
});

describe('formatting', () => {
  it('formats UTC offsets', () => {
    expect(formatUtcOffset(330)).toBe('UTC+5:30');
    expect(formatUtcOffset(-240)).toBe('UTC-4');
    expect(formatUtcOffset(0)).toBe('UTC+0');
  });

  it('labels with abbreviation and offset, and flags classes that end the next day', () => {
    const v = describeInterval(ms('2027-01-15T18:00:00Z'), ms('2027-01-15T19:00:00Z'), 'Asia/Kolkata');
    expect(v.label).toBe('Fri, 15 Jan 2027, 11:30 PM – 12:30 AM IST (UTC+5:30) (ends next day)');
    expect(v.endsNextDay).toBe(true);
  });

  it('uses BST for London in summer and falls back to the offset for Dublin (no Intl abbreviation)', () => {
    expect(describeInterval(ms('2027-07-15T15:00:00Z'), ms('2027-07-15T16:00:00Z'), 'Europe/London').label).toContain('4:00 PM – 5:00 PM BST (UTC+1)');
    const dublin = describeInterval(ms('2027-07-15T15:00:00Z'), ms('2027-07-15T16:00:00Z'), 'Europe/Dublin');
    expect(dublin.abbreviation).toBeNull();
    expect(dublin.label).toContain('4:00 PM – 5:00 PM (UTC+1)');
  });
});

describe('generateShiftSlots', () => {
  const ukEu = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime: '14:30', durationMinutes: 600 }));
  const americas = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime: '00:30', durationMinutes: 480 }));

  it('UK/EU shift (14:30–00:30 IST) yields 09:00…18:00 UTC, and the 18:00 slot crosses IST midnight', () => {
    const slots = generateShiftSlots(ukEu, 'Asia/Kolkata', ms('2027-01-05T00:00:00Z'), ms('2027-01-06T00:00:00Z'));
    expect(slots.map((s) => toUtcIso(s).slice(11, 16))).toEqual(
      ['09', '10', '11', '12', '13', '14', '15', '16', '17', '18'].map((h) => `${h}:00`),
    );
    const last = slots.at(-1)!;
    expect(localDate(last, 'Asia/Kolkata')).toBe('2027-01-05'); // starts on the 5th in IST…
    expect(localDate(last + HOUR, 'Asia/Kolkata')).toBe('2027-01-06'); // …ends on the 6th
  });

  it('the two shifts together cover every hour from 09:00 to 02:00 UTC with no gap', () => {
    const from = ms('2027-01-05T09:00:00Z');
    const to = ms('2027-01-06T03:00:00Z');
    const all = new Set([...generateShiftSlots(ukEu, 'Asia/Kolkata', from, to), ...generateShiftSlots(americas, 'Asia/Kolkata', from, to)]);
    for (let t = from; t < to; t += HOUR) expect(all.has(t), toUtcIso(t)).toBe(true);
    expect(all.size).toBe(18);
  });

  it('includes a shift that started the previous day', () => {
    // 23:30 IST on the 5th = 18:00 UTC; ask only from 17:30 UTC onwards.
    const slots = generateShiftSlots(ukEu, 'Asia/Kolkata', ms('2027-01-05T17:30:00Z'), ms('2027-01-05T19:00:00Z'));
    expect(slots.map(toUtcIso)).toEqual(['2027-01-05T18:00:00.000Z']);
  });

  it('only produces grid-aligned slots', () => {
    const slots = generateShiftSlots(ukEu, 'Asia/Kolkata', ms('2027-01-01T00:00:00Z'), ms('2027-01-15T00:00:00Z'));
    expect(slots.every(isOnSlotGrid)).toBe(true);
  });
});
