/** The 2-classes-per-mentor-per-day rule, with a small, fully controlled roster. */
import { describe, expect, it } from 'vitest';
import { daily, ist, setup } from './helpers.js';

const NOW = '2027-01-04T00:00:00Z';
const UK_SHIFT = daily('14:30', 600); // 14:30–00:30 IST

describe('one mentor', () => {
  it('takes 2 classes on an IST day, then refuses a 3rd that day, and is free again the next day', async () => {
    const { book, db } = setup(NOW, {}, [{ rules: UK_SHIFT }]);
    expect((await book(ist('2027-01-05 14:30'))).status).toBe(201);
    expect((await book(ist('2027-01-05 18:30'))).status).toBe(201);

    const third = await book(ist('2027-01-05 20:30'));
    expect(third.status).toBe(409);
    expect(third.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect(third.body.error.details.reason).toBe('FULLY_BOOKED');
    // No alternative falls on the full IST day (they come from the day before or after).
    const alts = third.body.error.details.alternatives as Array<{ startUtc: string }>;
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.some((a) => a.startUtc >= ist('2027-01-05 00:00') && a.startUtc < ist('2027-01-06 00:00'))).toBe(false);

    expect((await book(ist('2027-01-06 14:30'))).status).toBe(201);
    const seqs = db.prepare('SELECT mentor_local_date d, daily_seq s FROM bookings ORDER BY start_utc').all();
    expect(seqs).toEqual([
      { d: '2027-01-05', s: 1 },
      { d: '2027-01-05', s: 2 },
      { d: '2027-01-06', s: 1 },
    ]);
  });

  it('after 2 classes, every other slot of that IST day is shown as unavailable', async () => {
    const { api, book } = setup(NOW, {}, [{ rules: UK_SHIFT }]);
    await book(ist('2027-01-05 14:30'));
    await book(ist('2027-01-05 15:30'));
    const slots = (await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'Asia/Kolkata' })).body.slots as Array<{ available: boolean }>;
    expect(slots).toHaveLength(10);
    expect(slots.filter((s) => s.available)).toHaveLength(0);
  });
});

describe('two mentors on the same shift', () => {
  it('bookings alternate between them (least-loaded first) until both reach 2, then the day is full', async () => {
    const { book } = setup(NOW, {}, [
      { name: 'A', rules: UK_SHIFT },
      { name: 'B', rules: UK_SHIFT },
    ]);
    const assigned: string[] = [];
    for (const t of ['14:30', '15:30', '16:30', '17:30']) {
      const r = await book(ist(`2027-01-05 ${t}`));
      expect(r.status).toBe(201);
      assigned.push(r.body.booking.mentor.name);
    }
    expect(assigned).toEqual(['A', 'B', 'A', 'B']);
    expect((await book(ist('2027-01-05 18:30'))).status).toBe(409);
  });

  it('a mentor at the limit is skipped and the other mentor takes the slot', async () => {
    const { book } = setup(NOW, {}, [
      { name: 'A', rules: UK_SHIFT },
      { name: 'B', rules: daily('20:30', 240) }, // B only works 20:30–00:30 IST
    ]);
    // A gets the first two (B isn't working yet) and is now at 2/2.
    expect((await book(ist('2027-01-05 14:30'))).body.booking.mentor.name).toBe('A');
    expect((await book(ist('2027-01-05 15:30'))).body.booking.mentor.name).toBe('A');
    // At 21:30 both work, but only B is under the limit.
    expect((await book(ist('2027-01-05 21:30'))).body.booking.mentor.name).toBe('B');
  });
});
