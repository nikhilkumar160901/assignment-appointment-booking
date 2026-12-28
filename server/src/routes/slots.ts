import { Router } from 'express';
import { availabilityQuerySchema, parse, slotsQuerySchema } from '../http/validation.js';
import type { AvailabilityService } from '../services/availabilityService.js';
import { toUtcIso } from '../domain/time.js';

export function slotsRouter(availability: AvailabilityService): Router {
  const router = Router();

  /** Per-day open-slot counts over the booking window, in the parent's zone. */
  router.get('/availability', (req, res) => {
    const { timezone } = parse(availabilityQuerySchema, req.query);
    const w = availability.bookingWindow();
    res.json({
      timezone,
      bookingWindow: { startUtc: toUtcIso(w.startMs), endUtc: toUtcIso(w.endMs) },
      days: availability.getAvailabilityByDay(timezone),
    });
  });

  /** All slots on one parent-local date, including full ones (available: false). */
  router.get('/slots', (req, res) => {
    const { date, timezone } = parse(slotsQuerySchema, req.query);
    res.json({ date, timezone, ...availability.getSlotsForDate(date, timezone) });
  });

  return router;
}
