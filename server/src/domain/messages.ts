/**
 * Composes the two confirmation messages, one per recipient, each written in that person's own zone.
 * Pure functions: the booking service persists them to the notifications outbox.
 */
import { MAX_CLASSES_PER_MENTOR_PER_DAY } from './rules.js';
import type { LocalTimeView } from './time.js';

export interface MessageContext {
  classLink: string;
  dailySeq: number;
  parent: { name: string; email: string; childName: string; timezone: string; view: LocalTimeView };
  mentor: { name: string; email: string; expertise: string; yearsExperience: number; timezone: string; view: LocalTimeView };
}

export interface ComposedMessage {
  recipientRole: 'parent' | 'mentor';
  recipientName: string;
  recipientEmail: string;
  timezone: string;
  subject: string;
  body: string;
}

const shortWhen = (v: LocalTimeView) => `${v.date}, ${v.startTime} ${v.abbreviation ?? v.utcOffset}`;
const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export function composeConfirmations(ctx: MessageContext): [ComposedMessage, ComposedMessage] {
  const { parent, mentor, classLink } = ctx;

  const parentMessage: ComposedMessage = {
    recipientRole: 'parent',
    recipientName: parent.name,
    recipientEmail: parent.email,
    timezone: parent.timezone,
    subject: `Trial class confirmed: ${shortWhen(parent.view)}`,
    body: [
      `Hi ${firstName(parent.name)},`,
      ``,
      `${parent.childName}'s free trial class with Codeyoung is confirmed.`,
      ``,
      `When:       ${parent.view.label}`,
      `Time zone:  ${parent.timezone}`,
      `Mentor:     ${mentor.name} (${mentor.expertise}, ${mentor.yearsExperience} years' experience)`,
      `Class link: ${classLink}`,
      ``,
      `Please join a few minutes early from a laptop or tablet with a working camera and microphone.`,
      ``,
      `See you in class!`,
      `Team Codeyoung`,
    ].join('\n'),
  };

  const mentorMessage: ComposedMessage = {
    recipientRole: 'mentor',
    recipientName: mentor.name,
    recipientEmail: mentor.email,
    timezone: mentor.timezone,
    subject: `New trial class: ${shortWhen(mentor.view)}`,
    body: [
      `Hi ${firstName(mentor.name)},`,
      ``,
      `A new trial class has been assigned to you.`,
      ``,
      `When:       ${mentor.view.label}`,
      `Time zone:  ${mentor.timezone}`,
      `Student:    ${parent.childName}`,
      `Parent:     ${parent.name} <${parent.email}>`,
      `Parent's local time: ${parent.view.label}, ${parent.timezone}`,
      `Class link: ${classLink}`,
      ``,
      `This is trial class ${ctx.dailySeq} of ${MAX_CLASSES_PER_MENTOR_PER_DAY} on your schedule for ${mentor.view.date}.`,
      ``,
      `Team Codeyoung`,
    ].join('\n'),
  };

  return [parentMessage, mentorMessage];
}
