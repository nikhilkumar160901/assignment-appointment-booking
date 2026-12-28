import { describe, expect, it } from 'vitest';
import { setup } from './helpers.js';

const NOW = '2027-01-04T00:00:00Z';

describe('GET /api/slots and /api/availability', () => {
  it('lists the slots of a parent-local day in that zone, full ones included', async () => {
    const { api, book } = setup(NOW);
    for (let i = 0; i < 5; i++) await book('2027-01-05T12:00:00Z');
    const res = await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'Europe/London' });
    expect(res.status).toBe(200);
    const slots = res.body.slots as Array<{ startUtc: string; available: boolean }>;
    // London (UTC+0 in Jan) day 5 Jan: 00:00–02:00 Americas + 09:00–18:00 UK/EU + 19:00–23:00 Americas = 18.
    expect(slots).toHaveLength(18);
    expect(slots.find((s) => s.startUtc === '2027-01-05T12:00:00.000Z')!.available).toBe(false);
    expect(slots.filter((s) => s.available)).toHaveLength(17);
    expect(res.body.nextAvailable).toBeNull();
  });

  it('points to the next available slot when a day has none', async () => {
    const { api } = setup(NOW);
    const res = await api.get('/api/slots').query({ date: '2027-02-01', timezone: 'Europe/London' }); // beyond the window
    expect(res.body.slots).toEqual([]);
    expect(res.body.nextAvailable).toEqual({ date: '2027-01-04', startUtc: '2027-01-04T02:00:00.000Z' });
  });

  it('summarises each day in the window', async () => {
    const { api } = setup(NOW);
    const res = await api.get('/api/availability').query({ timezone: 'America/Los_Angeles' });
    expect(res.status).toBe(200);
    expect(res.body.days[0].date).toBe('2027-01-03'); // it's still Jan 3 in Los Angeles
    expect(res.body.days.every((d: { availableSlots: number; totalSlots: number }) => d.availableSlots <= d.totalSlots)).toBe(true);
  });

  it('rejects bad queries', async () => {
    const { api } = setup(NOW);
    expect((await api.get('/api/slots').query({ date: '05/01/2027', timezone: 'Europe/London' })).status).toBe(400);
    expect((await api.get('/api/slots').query({ date: '2027-01-05', timezone: 'GMT+1' })).status).toBe(400);
    expect((await api.get('/api/availability')).status).toBe(400);
  });
});

describe('GET /api/alternatives', () => {
  it('returns the nearest open slots around a full one', async () => {
    const { api, book } = setup(NOW);
    for (let i = 0; i < 5; i++) await book('2027-01-05T12:00:00Z');
    const res = await api.get('/api/alternatives').query({ startUtc: '2027-01-05T12:00:00Z' });
    expect(res.status).toBe(200);
    const starts = res.body.alternatives.map((a: { startUtc: string }) => a.startUtc);
    expect(starts).toHaveLength(6);
    expect(starts).not.toContain('2027-01-05T12:00:00.000Z');
    expect(starts).toContain('2027-01-05T11:00:00.000Z');
    expect(starts).toContain('2027-01-05T13:00:00.000Z');
    expect((await api.get('/api/alternatives').query({ startUtc: 'soon' })).status).toBe(400);
  });
});

describe('GET /api/mentors', () => {
  it('lists the 10 seeded mentors in IST', async () => {
    const { api } = setup(NOW);
    const res = await api.get('/api/mentors');
    expect(res.body.mentors).toHaveLength(10);
    expect(res.body.mentors.every((m: { timezone: string }) => m.timezone === 'Asia/Kolkata')).toBe(true);
  });

  it('shows a mentor schedule grouped by IST start date', async () => {
    const { api, book } = setup(NOW);
    const b = (await book('2027-01-05T18:00:00Z')).body.booking; // 23:30 IST Jan 5
    const res = await api.get(`/api/mentors/${b.mentor.id}/schedule`).query({ from: '2027-01-05', to: '2027-01-06' });
    expect(res.status).toBe(200);
    expect(res.body.days).toHaveLength(2);
    expect(res.body.days[0]).toMatchObject({ date: '2027-01-05', classCount: 1, maxClasses: 2 });
    expect(res.body.days[1].classCount).toBe(0);
    // No login yet, so the schedule must not leak parent contact details or the class link.
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain(b.parent.email);
    expect(raw).not.toContain(b.parent.name);
    expect(raw).not.toContain(b.classLink);
    expect(res.body.days[0].classes[0]).toMatchObject({ childName: 'Kid', parentTimezone: 'Europe/London' });
    expect((await api.get('/api/mentors/999/schedule')).status).toBe(404);
  });
});
