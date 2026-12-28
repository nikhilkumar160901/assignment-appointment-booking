/** Mirrors the server's response DTOs (server/src/services/*.ts). */

export interface SlotDto {
  startUtc: string;
  endUtc: string;
  available: boolean;
}

export interface DayAvailabilityDto {
  date: string; // parent-local YYYY-MM-DD
  availableSlots: number;
  totalSlots: number;
}

export interface AvailabilityResponse {
  timezone: string;
  bookingWindow: { startUtc: string; endUtc: string };
  days: DayAvailabilityDto[];
}

export interface SlotsResponse {
  date: string;
  timezone: string;
  slots: SlotDto[];
  nextAvailable: { date: string; startUtc: string } | null;
}

export interface LocalTimeView {
  timezone: string;
  date: string;
  startTime: string;
  endTime: string;
  abbreviation: string | null;
  utcOffset: string;
  endsNextDay: boolean;
  label: string;
  startLocalIso: string;
}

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

export interface BookingRequest {
  startUtc: string;
  timezone: string;
  parentName: string;
  parentEmail: string;
  childName: string;
}

export interface ScheduleDay {
  date: string;
  classCount: number;
  maxClasses: number;
  classes: Array<{
    bookingId: string;
    startUtc: string;
    endUtc: string;
    childName: string;
    parentTimezone: string;
    mentorView: LocalTimeView;
    parentView: LocalTimeView;
  }>;
}

export interface ScheduleResponse {
  mentor: MentorDto;
  timezone: string;
  days: ScheduleDay[];
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'SLOT_NOT_ON_GRID'
  | 'OUTSIDE_BOOKING_WINDOW'
  | 'SLOT_UNAVAILABLE'
  | 'DUPLICATE_BOOKING'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR';

export interface FieldError {
  field: string;
  message: string;
}

export interface SlotUnavailableDetails {
  reason: 'FULLY_BOOKED' | 'NO_MENTOR_WORKING';
  requestedStartUtc: string;
  alternatives: SlotDto[];
}
