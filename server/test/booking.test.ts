import { describe, expect, it } from 'vitest';
import { ist, setup } from './helpers.js';

const NOW = '2027-01-04T00:00:00Z'; // Monday; window = 02:00 UTC Jan 4 → Jan 18

describe('POST /api/bookings', () => {
  it('books a slot, assigns a mentor and returns both confirmations in each local time', async () => {
    const { book } = setup(NOW);
    const res = await book('2027-01-05T21:00:00Z', { timezone: 'America/New_York', parentName: 'Priya Patel', parentEmail: ' Priya@Example.COM ' });
    expect(res.status).toBe(201);
    const b = res.body.booking;
    expect(b.mentor.timezone).toBe('Asia/Kolkata');
    expect(b.classLink).toMatch(/^https:\/\/class\.test\/trial\/[\w-]{12}$/);
    expect(b.parent.email).toBe('priya@example.com');
    expect(b.parentView.label).toBe('Tue, 5 Jan 2027, 4:00 PM – 5:00 PM EST (UTC-5)');
    expect(b.mentorView.label).toBe('Wed, 6 Jan 2027, 2:30 AM – 3:30 AM IST (UTC+5:30)');

    const [parent, mentor] = b.notifications;
    expect(parent.recipientRole).toBe('parent');
    expect(parent.timezone).toBe('America/New_York');
    expect(parent.body).toContain('4:00 PM – 5:00 PM EST');
    expect(parent.body).toContain(b.classLink);
    expect(mentor.recipientRole).toBe('mentor');
    expect(mentor.timezone).toBe('Asia/Kolkata');
    expect(mentor.body).toContain('2:30 AM – 3:30 AM IST');
    expect(mentor.body).toContain(b.classLink);
  });

  it("never exposes the mentor's email to the parent (masked in the mentor's copy)", async () => {
    const { book, api } = setup(NOW);
    const created = (await book('2027-01-05T21:00:00Z')).body.booking;
    const fetched = (await api.get(`/api/bookings/${created.id}`)).body.booking;
    for (const b of [created, fetched]) {
      const raw = JSON.stringify(b);
      expect(raw).not.toMatch(/[a-z]+\.[a-z]+@mentors\.codeyoung\.example/);
      expect(b.mentor).not.toHaveProperty('email');
      expect(b.notifications[1].recipientEmail).toMatch(/^[a-z]•••@mentors\.codeyoung\.example$/);
    }
  });

  it('uses unguessable random UUID v4 booking ids', async () => {
    const { book } = setup(NOW);
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await book('2027-01-05T12:00:00Z')).body.booking.id);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(5);
  });

  it('accepts a start time given with an offset and normalises it to UTC', async () => {
    const { book } = setup(NOW);
    const res = await book('2027-01-05T16:00:00-05:00');
    expect(res.status).toBe(201);
    expect(res.body.booking.startUtc).toBe('2027-01-05T21:00:00.000Z');
  });

  it('GET /api/bookings/:id returns the same booking with both notifications', async () => {
    const { api, book } = setup(NOW);
    const created = (await book('2027-01-05T21:00:00Z')).body.booking;
    const res = await api.get(`/api/bookings/${created.id}`);
    expect(res.status).toBe(200);
    expect(res.body.booking).toEqual(created);
    expect((await api.get('/api/bookings/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('spreads bookings across mentors and returns 409 with alternatives when a slot is full', async () => {
    const { book } = setup(NOW);
    const slot = '2027-01-05T12:00:00Z'; // UK/EU shift: 5 mentors
    const ids = [];
    for (let i = 0; i < 5; i++) {
      const r = await book(slot);
      expect(r.status).toBe(201);
      ids.push(r.body.booking.mentor.id);
    }
    expect(new Set(ids).size).toBe(5);

    const full = await book(slot);
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect(full.body.error.details.reason).toBe('FULLY_BOOKED');
    const alts = full.body.error.details.alternatives;
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.map((a: { startUtc: string }) => a.startUtc)).not.toContain('2027-01-05T12:00:00.000Z');
    expect(alts.map((a: { startUtc: string }) => a.startUtc)).toContain('2027-01-05T11:00:00.000Z'); // nearest neighbours
  });

  it('rejects a duplicate submission from the same parent', async () => {
    const { book } = setup(NOW);
    expect((await book('2027-01-05T12:00:00Z', { parentEmail: 'same@example.com' })).status).toBe(201);
    const dup = await book('2027-01-05T12:00:00Z', { parentEmail: 'SAME@example.com' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_BOOKING');
  });

  it.each([
    ['off the hourly grid', '2027-01-05T12:30:00Z', 422, 'SLOT_NOT_ON_GRID'],
    ['inside the minimum notice', '2027-01-04T01:00:00Z', 422, 'OUTSIDE_BOOKING_WINDOW'],
    ['in the past', '2027-01-01T12:00:00Z', 422, 'OUTSIDE_BOOKING_WINDOW'],
    ['beyond the booking window', '2027-01-18T12:00:00Z', 422, 'OUTSIDE_BOOKING_WINDOW'],
    ['outside all working hours', '2027-01-05T05:00:00Z', 409, 'SLOT_UNAVAILABLE'],
    ['not a date-time', 'next tuesday', 400, 'VALIDATION_ERROR'],
  ])('rejects a slot %s', async (_label, startUtc, status, code) => {
    const { book } = setup(NOW);
    const res = await book(startUtc);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it('validates fields and rejects non-IANA zones', async () => {
    const { book } = setup(NOW);
    const res = await book('2027-01-05T12:00:00Z', { timezone: 'EST', parentEmail: 'not-an-email', childName: '  ' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['childName', 'parentEmail', 'timezone']);
  });
});

describe('daily limit (2 per mentor per IST day)', () => {
  it('a mentor never gets a 3rd class on the same IST date', async () => {
    const { book, db } = setup(NOW);
    // Fill two UK/EU slots on IST Jan 5 → each of the 5 UK/EU mentors has 2 classes that day.
    for (const t of ['2027-01-05 15:30', '2027-01-05 16:30']) for (let i = 0; i < 5; i++) expect((await book(ist(t))).status).toBe(201);

    // Every other UK/EU slot that IST day is now unavailable, though nobody is booked in it.
    const res = await book(ist('2027-01-05 18:30'));
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('FULLY_BOOKED');

    const perMentor = db.prepare(`SELECT mentor_id, COUNT(*) n FROM bookings GROUP BY mentor_id, mentor_local_date`).all() as Array<{ n: number }>;
    expect(perMentor.every((r) => r.n === 2)).toBe(true);
  });

  it('the database itself rejects a 3rd class for a mentor on one day', () => {
    const { db } = setup(NOW);
    const insert = db.prepare(
      `INSERT INTO bookings (id, mentor_id, start_utc, end_utc, mentor_local_date, daily_seq, parent_name, parent_email,
         child_name, parent_timezone, class_link, created_at) VALUES (?, 1, ?, ?, '2027-01-05', ?, 'P', ?, 'K', 'UTC', ?, 'now')`,
    );
    insert.run('a', '2027-01-05T09:00:00.000Z', '2027-01-05T10:00:00.000Z', 1, 'a@x', 'l1');
    insert.run('b', '2027-01-05T10:00:00.000Z', '2027-01-05T11:00:00.000Z', 2, 'b@x', 'l2');
    expect(() => insert.run('c', '2027-01-05T11:00:00.000Z', '2027-01-05T12:00:00.000Z', 3, 'c@x', 'l3')).toThrow(/CHECK constraint/);
    expect(() => insert.run('d', '2027-01-05T11:00:00.000Z', '2027-01-05T12:00:00.000Z', 2, 'd@x', 'l4')).toThrow(/UNIQUE constraint/);
    expect(() => insert.run('e', '2027-01-05T09:00:00.000Z', '2027-01-05T10:00:00.000Z', 1, 'e@x', 'l5')).toThrow(/UNIQUE constraint/);
  });
});

describe('class crossing IST midnight (23:30–00:30 IST = 18:00 UTC)', () => {
  it('counts toward the IST date it STARTS on', async () => {
    const { book, db } = setup(NOW);
    const res = await book(ist('2027-01-05 23:30'));
    expect(res.status).toBe(201);
    expect(res.body.booking.startUtc).toBe('2027-01-05T18:00:00.000Z');
    expect(res.body.booking.mentorView.endsNextDay).toBe(true);
    const row = db.prepare('SELECT mentor_local_date d FROM bookings WHERE id = ?').get(res.body.booking.id) as { d: string };
    expect(row.d).toBe('2027-01-05');
    expect(res.body.booking.notifications[1].body).toContain('trial class 1 of 2 on your schedule for Tue, 5 Jan 2027');
  });

  it('fills the start date only: the next IST day keeps its full capacity of 2 per mentor', async () => {
    const { book, db } = setup(NOW);
    // IST Jan 5: 22:30 and 23:30 (the midnight-crossing slot) for all 5 UK/EU mentors → each at 2/2 on Jan 5.
    for (const t of ['2027-01-05 22:30', '2027-01-05 23:30']) for (let i = 0; i < 5; i++) expect((await book(ist(t))).status).toBe(201);
    expect((await book(ist('2027-01-05 21:30'))).status).toBe(409); // Jan 5 is full for the UK/EU shift

    // If the 23:30 class had been counted on Jan 6, each mentor could take only 1 more on Jan 6.
    // Counted on its start date, all 10 UK/EU classes on Jan 6 succeed.
    for (const t of ['2027-01-06 14:30', '2027-01-06 15:30']) for (let i = 0; i < 5; i++) expect((await book(ist(t))).status).toBe(201);

    const days = db.prepare(`SELECT mentor_local_date d, COUNT(*) n FROM bookings GROUP BY d ORDER BY d`).all();
    expect(days).toEqual([{ d: '2027-01-05', n: 10 }, { d: '2027-01-06', n: 10 }]);
  });
});

describe('concurrent requests (in-process)', () => {
  it('20 simultaneous requests for one slot → exactly 5 bookings (one per UK/EU mentor), no double booking', async () => {
    const { book, db } = setup(NOW);
    const results = await Promise.all(Array.from({ length: 20 }, () => book('2027-01-05T12:00:00Z')));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(15);
    const rows = db.prepare(`SELECT mentor_id FROM bookings WHERE start_utc = '2027-01-05T12:00:00.000Z'`).all() as Array<{ mentor_id: number }>;
    expect(new Set(rows.map((r) => r.mentor_id)).size).toBe(5);
  });
});
