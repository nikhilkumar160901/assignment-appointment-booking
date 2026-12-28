import express, { type Express } from 'express';
import type { Config } from './config.js';
import type { DB } from './db/connection.js';
import { systemClock, type Clock } from './domain/clock.js';
import { MAX_CLASSES_PER_MENTOR_PER_DAY, SLOT_MINUTES } from './domain/rules.js';
import { errorHandler, notFoundHandler } from './http/errorHandler.js';
import { BookingRepository } from './repositories/bookingRepository.js';
import { MentorRepository } from './repositories/mentorRepository.js';
import { bookingsRouter } from './routes/bookings.js';
import { mentorsRouter } from './routes/mentors.js';
import { slotsRouter } from './routes/slots.js';
import { AvailabilityService } from './services/availabilityService.js';
import { BookingService } from './services/bookingService.js';
import { MentorService } from './services/mentorService.js';
import { consoleNotifier, type Notifier } from './services/notifier.js';

export interface AppDeps {
  db: DB;
  config: Config;
  clock?: Clock;
  notifier?: Notifier;
}

/** Wires repositories → services → routes. Everything is injected, so tests can swap the clock or DB. */
export function buildServices({ db, config, clock = systemClock, notifier = consoleNotifier }: AppDeps) {
  const mentorRepo = new MentorRepository(db);
  const bookingRepo = new BookingRepository(db);
  const availability = new AvailabilityService(mentorRepo, bookingRepo, config, clock);
  return {
    mentorRepo,
    bookingRepo,
    availability,
    bookings: new BookingService(db, mentorRepo, bookingRepo, availability, notifier, config, clock),
    mentors: new MentorService(mentorRepo, bookingRepo, config, clock),
  };
}

export function createApp(deps: AppDeps): Express {
  const services = buildServices(deps);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/api/config', (_req, res) => {
    res.json({
      slotMinutes: SLOT_MINUTES,
      maxClassesPerMentorPerDay: MAX_CLASSES_PER_MENTOR_PER_DAY,
      bookingWindowDays: deps.config.bookingWindowDays,
      minNoticeMinutes: deps.config.minNoticeMinutes,
    });
  });
  app.use('/api', slotsRouter(services.availability));
  app.use('/api/bookings', bookingsRouter(services.bookings));
  app.use('/api/mentors', mentorsRouter(services.mentors));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
