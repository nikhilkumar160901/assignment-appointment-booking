/**
 * npm run seed                 → seed the 10 mentors if the DB has none
 * npm run seed -- --reset      → wipe all data and re-seed mentors
 * npm run seed -- --demo       → also add demo bookings so "fully booked" states are visible
 */
import { DateTime } from 'luxon';
import { buildServices } from '../app.js';
import { loadConfig } from '../config.js';
import { AppError } from '../domain/errors.js';
import { silentNotifier } from '../services/notifier.js';
import { openDatabase } from './connection.js';
import { MENTOR_TIMEZONE, seedMentors } from './seedData.js';

const args = new Set(process.argv.slice(2));
const config = loadConfig();
const db = openDatabase(config.databasePath);
const services = buildServices({ db, config, notifier: silentNotifier });

if (args.has('--reset')) {
  db.exec('DELETE FROM notifications; DELETE FROM bookings; DELETE FROM mentor_availability; DELETE FROM mentors;');
  console.log('Wiped all data.');
}

if (services.mentorRepo.count() === 0) {
  console.log(`Seeded ${seedMentors(services.mentorRepo)} mentors (${MENTOR_TIMEZONE}, two shifts, every day).`);
} else {
  console.log('Mentors already present; skipping mentor seed.');
}

if (args.has('--demo')) {
  // In 2 days (IST): the 21:30 IST class is fully booked (all 5 UK/EU-shift mentors).
  // In 3 days (IST): 20:30 and 21:30 IST are fully booked, so every UK/EU-shift mentor hits 2/day,
  //                  making the whole UK/EU shift unavailable that day.
  const today = DateTime.now().setZone(MENTOR_TIMEZONE).startOf('day');
  const plan = [
    { day: today.plus({ days: 2 }), times: ['21:30'] },
    { day: today.plus({ days: 3 }), times: ['20:30', '21:30'] },
  ];
  let n = 0;
  for (const { day, times } of plan) {
    for (const t of times) {
      const [hour, minute] = t.split(':').map(Number);
      const startUtc = day.set({ hour, minute }).toUTC().toISO()!;
      for (let i = 0; i < 5; i++) {
        n++;
        try {
          services.bookings.book({
            startUtc,
            timezone: i % 2 ? 'Europe/Dublin' : 'Europe/London',
            parentName: `Demo Parent ${n}`,
            parentEmail: `demo.parent${n}@example.com`,
            childName: `Demo Child ${n}`,
          });
        } catch (e) {
          if (!(e instanceof AppError)) throw e;
          console.warn(`Skipped demo booking at ${startUtc}: ${e.code}`);
        }
      }
    }
  }
  console.log(`Demo bookings processed: ${n}.`);
}

db.close();
