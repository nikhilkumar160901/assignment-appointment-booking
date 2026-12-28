/** Response shapes. Kept separate from DB rows so the API contract is explicit. */
import { describeInterval, parseInstant, type LocalTimeView } from '../domain/time.js';
import type { Booking, Notification } from '../repositories/bookingRepository.js';
import type { Mentor } from '../repositories/mentorRepository.js';

export interface MentorDto {
  id: number;
  name: string;
  expertise: string;
  bio: string;
  yearsExperience: number;
  timezone: string;
}

export interface NotificationDto {
  recipientRole: 'parent' | 'mentor';
  recipientName: string;
  recipientEmail: string;
  timezone: string;
  subject: string;
  body: string;
  createdAt: string;
}

export interface BookingDto {
  id: string;
  startUtc: string;
  endUtc: string;
  classLink: string;
  createdAt: string;
  parent: { name: string; email: string; childName: string; timezone: string };
  mentor: MentorDto;
  parentView: LocalTimeView;
  mentorView: LocalTimeView;
  notifications: NotificationDto[];
}

export const toMentorDto = (m: Mentor): MentorDto => ({
  id: m.id,
  name: m.name,
  expertise: m.expertise,
  bio: m.bio,
  yearsExperience: m.yearsExperience,
  timezone: m.timezone,
});

/** "ananya.sharma@mentors.codeyoung.example" → "a•••@mentors.codeyoung.example" */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '•••';
  return `${email[0]}•••${email.slice(at)}`;
}

/**
 * Booking responses go to the PARENT (whoever holds the booking id). They may see their own
 * address, but never the mentor's: the mentor's copy is shown for the demo with the address masked.
 * The unmasked address stays in the notifications outbox for delivery.
 */
export const toNotificationDto = ({ bookingId: _b, ...n }: Notification): NotificationDto =>
  n.recipientRole === 'mentor' ? { ...n, recipientEmail: maskEmail(n.recipientEmail) } : n;

export function viewsFor(b: Pick<Booking, 'startUtc' | 'endUtc' | 'parentTimezone'>, mentor: Mentor) {
  const startMs = parseInstant(b.startUtc)!;
  const endMs = parseInstant(b.endUtc)!;
  return {
    parentView: describeInterval(startMs, endMs, b.parentTimezone),
    mentorView: describeInterval(startMs, endMs, mentor.timezone),
  };
}

export function toBookingDto(b: Booking, mentor: Mentor, notifications: Notification[]): BookingDto {
  return {
    id: b.id,
    startUtc: b.startUtc,
    endUtc: b.endUtc,
    classLink: b.classLink,
    createdAt: b.createdAt,
    parent: { name: b.parentName, email: b.parentEmail, childName: b.childName, timezone: b.parentTimezone },
    mentor: toMentorDto(mentor),
    ...viewsFor(b, mentor),
    notifications: notifications.map(toNotificationDto),
  };
}
