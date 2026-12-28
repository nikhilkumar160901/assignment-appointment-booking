import type { WeeklyRule } from '../domain/time.js';
import type { Mentor, MentorRepository } from '../repositories/mentorRepository.js';

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

/**
 * Two back-to-back shifts in IST, every day (no days off → 10 mentors × 2 = 20 classes per IST day):
 *  - UK/EU shift   14:30–00:30 IST = 09:00–19:00 UTC → class starts 09:00 … 18:00 UTC
 *  - Americas shift 00:30–08:30 IST = 19:00–03:00 UTC → class starts 19:00 … 02:00 UTC
 * The UK/EU shift ends exactly when the Americas shift starts, so every whole hour from 09:00 to
 * 02:00 UTC is bookable. Its last class (23:30–00:30 IST) crosses IST midnight and counts toward the
 * IST date it starts on.
 */
export const SHIFTS = {
  ukEu: { startTime: '14:30', durationMinutes: 600 },
  americas: { startTime: '00:30', durationMinutes: 480 },
} as const;

const shift = (s: (typeof SHIFTS)[keyof typeof SHIFTS]): WeeklyRule[] =>
  EVERY_DAY.map((weekday) => ({ weekday, startTime: s.startTime, durationMinutes: s.durationMinutes }));

type SeedMentor = Omit<Mentor, 'id' | 'timezone'> & { shift: keyof typeof SHIFTS };

export const SEED_MENTORS: SeedMentor[] = [
  { name: 'Ananya Sharma', email: 'ananya.sharma@mentors.codeyoung.example', expertise: 'Scratch & block coding', yearsExperience: 6, bio: 'Turns first-time coders into game makers with Scratch.', shift: 'ukEu' },
  { name: 'Rohan Mehta', email: 'rohan.mehta@mentors.codeyoung.example', expertise: 'Python', yearsExperience: 8, bio: 'Former software engineer who loves teaching Python through puzzles.', shift: 'ukEu' },
  { name: 'Priya Iyer', email: 'priya.iyer@mentors.codeyoung.example', expertise: 'Math (Grades 3–8)', yearsExperience: 10, bio: 'Makes mental math and problem solving fun and visual.', shift: 'ukEu' },
  { name: 'Arjun Nair', email: 'arjun.nair@mentors.codeyoung.example', expertise: 'Web development (HTML, CSS, JS)', yearsExperience: 7, bio: 'Helps kids build and publish their first website.', shift: 'ukEu' },
  { name: 'Kavya Reddy', email: 'kavya.reddy@mentors.codeyoung.example', expertise: 'App development', yearsExperience: 5, bio: 'Guides students to build mobile apps with MIT App Inventor.', shift: 'ukEu' },
  { name: 'Vikram Singh', email: 'vikram.singh@mentors.codeyoung.example', expertise: 'Python & AI basics', yearsExperience: 9, bio: 'Introduces older kids to data and AI with hands-on projects.', shift: 'americas' },
  { name: 'Sneha Kulkarni', email: 'sneha.kulkarni@mentors.codeyoung.example', expertise: 'Scratch & block coding', yearsExperience: 4, bio: 'Patient, playful teacher for our youngest coders (ages 6–9).', shift: 'americas' },
  { name: 'Aditya Rao', email: 'aditya.rao@mentors.codeyoung.example', expertise: 'Math (Grades 6–10)', yearsExperience: 11, bio: 'Competition math coach focused on reasoning, not rote.', shift: 'americas' },
  { name: 'Meera Pillai', email: 'meera.pillai@mentors.codeyoung.example', expertise: 'Game development (Roblox, Lua)', yearsExperience: 6, bio: 'Builds Roblox worlds with students while teaching real logic.', shift: 'americas' },
  { name: 'Karan Joshi', email: 'karan.joshi@mentors.codeyoung.example', expertise: 'Java & robotics', yearsExperience: 8, bio: 'Robotics club mentor who connects code to the physical world.', shift: 'americas' },
];

export const MENTOR_TIMEZONE = 'Asia/Kolkata';

export function seedMentors(repo: MentorRepository): number {
  for (const { shift: s, ...m } of SEED_MENTORS) repo.insert({ ...m, timezone: MENTOR_TIMEZONE }, shift(SHIFTS[s]));
  return SEED_MENTORS.length;
}
