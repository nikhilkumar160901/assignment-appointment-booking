/** Slots where every mentor is taken, and the "nothing left at all" edge. */
import { describe, expect, it } from 'vitest';
import { daily, setup } from './helpers.js';

const NOW = '2027-01-04T00:00:00Z';
const SLOT = '2027-01-05T12:00:00.000Z'; // UK/EU shift: 5 mentors

type Slot = { startUtc: string; available: boolean };

describe('a fully booked slot', () => {
  it('is listed as unavailable, lowers the day count, and a 6th booking gets nearby alternatives', async () => {
    const { api, book } = setup(NOW);
    const count = async () =>
      ((await api.get('/api/availability').query({ timezone: 'UTC' })).body.days as Array<{ date: string; availableSlots: number }>).find((d) => d.date === '2027-01-05')!.availableSlots;
    const before = await count();
    for (let i = 0; i < 5; i++) expect((await book(SLOT)).status).toBe(201);
    expect(await count()).toBe(before - 1);

    const slots = (await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'UTC' })).body.slots as Slot[];
    expect(slots.find((s) => s.startUtc === SLOT)!.available).toBe(false);

    const res = await book(SLOT);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/all our mentors are booked/);
    const alts = res.body.error.details.alternatives as Slot[];
    expect(alts).toHaveLength(6);
    const starts = alts.map((a) => a.startUtc);
    expect(starts).toEqual([...starts].sort()); // chronological
    expect(starts).not.toContain(SLOT);
    expect(starts).toEqual(expect.arrayContaining(['2027-01-05T11:00:00.000Z', '2027-01-05T13:00:00.000Z'])); // nearest
    // Each suggestion is open right now (they're independent: they can't all be booked by one family,
    // since the 5 UK/EU mentors have only one class left each that day).
    const open = new Set(
      ((await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'UTC' })).body.slots as Slot[]).filter((s) => s.available).map((s) => s.startUtc),
    );
    for (const s of starts) expect(open.has(s), s).toBe(true);
    expect((await book(starts[0]!)).status).toBe(201);
  });

  it('alternatives never include slots outside the booking window', async () => {
    const { book } = setup(NOW);
    const early = '2027-01-04T09:00:00.000Z'; // first UK/EU slot inside the window
    for (let i = 0; i < 5; i++) await book(early);
    const alts = (await book(early)).body.error.details.alternatives as Slot[];
    expect(alts.every((a) => a.startUtc >= '2027-01-04T02:00:00.000Z')).toBe(true); // now + 2h notice
  });
});

describe('when nothing is left in the whole window', () => {
  // One mentor, three slots a day (15:30–18:30 IST = 10:00–13:00 UTC), a 1-day window: capacity is 2.
  const tiny = () =>
    setup('2027-01-05T00:00:00Z', { bookingWindowDays: 1, minNoticeMinutes: 0 }, [{ rules: daily('15:30', 180) }]);

  it('the 3rd request gets a clear 409 with no alternatives, and the UI data says so', async () => {
    const { api, book } = tiny();
    expect((await book('2027-01-05T10:00:00Z')).status).toBe(201);
    expect((await book('2027-01-05T11:00:00Z')).status).toBe(201);

    const res = await book('2027-01-05T12:00:00Z');
    expect(res.status).toBe(409);
    expect(res.body.error.details.alternatives).toEqual([]);

    const day = await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'UTC' });
    expect(day.body.slots.map((s: Slot) => s.available)).toEqual([false, false, false]);
    expect(day.body.nextAvailable).toBeNull();

    const days = (await api.get('/api/availability').query({ timezone: 'UTC' })).body.days as Array<{ availableSlots: number }>;
    expect(days.every((d) => d.availableSlots === 0)).toBe(true);
  });
});
