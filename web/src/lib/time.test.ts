/**
 * The browser formats slot times itself; the server formats confirmations. These cases mirror
 * server/test/dst.test.ts so the two can never silently disagree.
 */
import { describe, expect, it } from 'vitest';
import { formatSlotLabel, zoneLabel } from './time';

const hourAfter = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString();
const label = (iso: string, zone: string) => formatSlotLabel(iso, hourAfter(iso), zone);

describe('client-side labels match the server', () => {
  it.each([
    ['2027-03-12T16:00:00Z', 'America/New_York', 'Fri, 12 Mar 2027, 11:00 AM – 12:00 PM EST (UTC-5)'],
    ['2027-03-16T16:00:00Z', 'America/New_York', 'Tue, 16 Mar 2027, 12:00 PM – 1:00 PM EDT (UTC-4)'], // US gap week
    ['2027-03-16T16:00:00Z', 'Europe/London', 'Tue, 16 Mar 2027, 4:00 PM – 5:00 PM GMT (UTC+0)'],
    ['2027-03-30T16:00:00Z', 'Europe/London', 'Tue, 30 Mar 2027, 5:00 PM – 6:00 PM BST (UTC+1)'],
    ['2027-03-30T16:00:00Z', 'Europe/Dublin', 'Tue, 30 Mar 2027, 5:00 PM – 6:00 PM (UTC+1)'],
    ['2027-03-16T16:00:00Z', 'America/Phoenix', 'Tue, 16 Mar 2027, 9:00 AM – 10:00 AM MST (UTC-7)'],
    ['2027-10-31T00:00:00Z', 'Europe/London', 'Sun, 31 Oct 2027, 1:00 AM BST (UTC+1) – 1:00 AM GMT (UTC+0)'], // straddles fall-back
    ['2027-01-15T18:00:00Z', 'Asia/Kolkata', 'Fri, 15 Jan 2027, 11:30 PM – 12:30 AM IST (UTC+5:30)'],
  ])('%s in %s', (iso, zone, expected) => {
    expect(label(iso, zone)).toBe(expected);
  });

  it('labels zones with abbreviation + offset, offset only when there is no abbreviation', () => {
    expect(zoneLabel('2027-07-15T12:00:00Z', 'Europe/London')).toBe('BST (UTC+1)');
    expect(zoneLabel('2027-07-15T12:00:00Z', 'Europe/Dublin')).toBe('UTC+1');
    expect(zoneLabel('2027-01-15T12:00:00Z', 'Asia/Calcutta')).toBe('IST (UTC+5:30)');
    expect(zoneLabel('2027-01-15T12:00:00Z', 'UTC')).toBe('UTC');
  });
});
