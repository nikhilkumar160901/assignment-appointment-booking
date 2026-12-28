import { Router } from 'express';
import { bookingIdSchema, createBookingSchema, parse } from '../http/validation.js';
import type { BookingService } from '../services/bookingService.js';

export function bookingsRouter(bookings: BookingService): Router {
  const router = Router();

  router.post('/', (req, res) => {
    const input = parse(createBookingSchema, req.body ?? {});
    res.status(201).json({ booking: bookings.book(input) });
  });

  router.get('/:id', (req, res) => {
    const { id } = parse(bookingIdSchema, req.params);
    res.json({ booking: bookings.getById(id) });
  });

  return router;
}
