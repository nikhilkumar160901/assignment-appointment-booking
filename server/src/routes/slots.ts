import { Router } from 'express';
import { alternativesQuerySchema, availabilityQuerySchema, parse, slotsQuerySchema } from '../http/validation.js';
import type { AvailabilityService } from '../services/availabilityService.js';
import { parseInstant, toUtcIso } from '../domain/time.js';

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

  /** Nearest open slots to a given time, e.g. when a parent taps a full slot. Same logic as the 409 response. */
  router.get('/alternatives', (req, res) => {
    const { startUtc } = parse(alternativesQuerySchema, req.query);
    res.json({ alternatives: availability.findAlternatives(parseInstant(startUtc)!) });
  });

  return router;
}
