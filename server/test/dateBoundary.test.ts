/**
 * Three different "dates" are in play for every class: the parent's local date, the UTC date and the
 * mentor's IST date. The slot list is grouped by the parent's date; the 2-class limit uses the IST
 * date the class STARTS on. (The 23:30 IST class that crosses IST midnight is covered in booking.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { ist, setup, slotStarts } from './helpers.js';

const NOW = '2027-01-04T00:00:00Z'; // Mon 4 Jan

describe('parent date ≠ UTC date ≠ IST date', () => {
  it('Tue 6 PM in Los Angeles is Wed 02:00 UTC and Wed 7:30 AM IST, each shown in its own zone', async () => {
    const { book, db } = setup(NOW);
    const res = await book('2027-01-06T02:00:00Z', { timezone: 'America/Los_Angeles' });
    expect(res.status).toBe(201);
    const b = res.body.booking;
    expect(b.parentView.label).toBe('Tue, 5 Jan 2027, 6:00 PM – 7:00 PM PST (UTC-8)');
    expect(b.mentorView.label).toBe('Wed, 6 Jan 2027, 7:30 AM – 8:30 AM IST (UTC+5:30)');
    const row = db.prepare('SELECT mentor_local_date d FROM bookings WHERE id = ?').get(b.id) as { d: string };
    expect(row.d).toBe('2027-01-06'); // the limit is counted on the IST date
  });

  it("a parent's day is listed by THEIR date, even when it spans two UTC dates", async () => {
    const { api } = setup(NOW);
    const res = await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'America/Los_Angeles' });
    const starts = slotStarts(res.body);
    expect(starts).toContain('2027-01-06T02:00:00.000Z'); // Tue 6 PM PST
    expect(starts).not.toContain('2027-01-05T02:00:00.000Z'); // that's Mon 6 PM PST
    expect(new Set(starts.map((s) => s.slice(0, 10)))).toEqual(new Set(['2027-01-05', '2027-01-06']));
  });

  it("an IST morning class is 'yesterday evening' for a US parent: confirmation messages carry each person's own date", async () => {
    const { book } = setup(NOW);
    const b = (await book(ist('2027-01-06 07:30'), { timezone: 'America/New_York' })).body.booking;
    const [parent, mentor] = b.notifications;
    expect(parent.subject).toBe('Trial class confirmed: Tue, 5 Jan 2027, 9:00 PM EST');
    expect(mentor.subject).toBe('New trial class: Wed, 6 Jan 2027, 7:30 AM IST');
  });
});

describe('the daily limit follows the mentor-local (IST) date', () => {
  // IST Wed 6 Jan, Americas shift = 00:30–08:30 IST = Tue 5 Jan 19:00 UTC → Wed 6 Jan 03:00 UTC.
  // For a New York parent the whole shift is on Tuesday (2 PM–10 PM EST).
  const firstOfShift = '2027-01-05T19:00:00Z'; // 00:30 IST Wed · 2 PM EST Tue · UTC Tue
  const lastOfShift = '2027-01-06T02:00:00Z'; //  07:30 IST Wed · 9 PM EST Tue · UTC Wed

  it('two classes on different UTC dates but the same IST date use up a mentor’s day', async () => {
    const { book } = setup(NOW);
    for (const s of [firstOfShift, lastOfShift]) for (let i = 0; i < 5; i++) expect((await book(s, { timezone: 'America/New_York' })).status).toBe(201);

    // Every Americas mentor is now at 2/2 for IST Wed → the rest of that shift is unavailable…
    const blocked = await book('2027-01-05T22:00:00Z', { timezone: 'America/New_York' }); // 5 PM EST Tue
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.details.reason).toBe('FULLY_BOOKED');

    // …but the same mentors are free again on IST Thu (00:30 IST Thu = 2 PM EST Wed).
    expect((await book('2027-01-06T19:00:00Z', { timezone: 'America/New_York' })).status).toBe(201);
    // And the UK/EU mentors' IST Wed is untouched.
    expect((await book(ist('2027-01-06 14:30'), { timezone: 'Europe/London' })).status).toBe(201);
  });

  it("the parent's slot list shows the effect on their own (Tuesday) evening", async () => {
    const { api, book } = setup(NOW);
    for (const s of [firstOfShift, lastOfShift]) for (let i = 0; i < 5; i++) await book(s);
    const slots = (await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'America/New_York' })).body.slots as Array<{ startUtc: string; available: boolean }>;
    const americas = slots.filter((s) => s.startUtc >= '2027-01-05T19:00:00.000Z');
    const ukEu = slots.filter((s) => s.startUtc < '2027-01-05T19:00:00.000Z');
    expect(americas).toHaveLength(8);
    expect(americas.every((s) => !s.available)).toBe(true); // 2 PM–9 PM EST all full
    expect(ukEu.every((s) => s.available)).toBe(true); // 4 AM–1 PM EST still open
  });
});
