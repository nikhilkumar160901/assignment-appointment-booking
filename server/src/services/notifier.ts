import type { Notification } from '../repositories/bookingRepository.js';

/**
 * Delivery is mocked. Messages are durably stored in the notifications outbox (same transaction as
 * the booking); a Notifier "sends" them after commit. A real implementation would be an outbox
 * worker sending email/WhatsApp with retries.
 */
export interface Notifier {
  send(notifications: Notification[]): void;
}

export const consoleNotifier: Notifier = {
  send(notifications) {
    for (const n of notifications) {
      console.log(`[mock-notify] to=${n.recipientRole}:${n.recipientEmail} tz=${n.timezone} subject="${n.subject}"`);
    }
  },
};

export const silentNotifier: Notifier = { send() {} };
