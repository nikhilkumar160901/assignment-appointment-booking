/** Business rules that are fixed by the product (not environment-specific). */

/** Every trial class is exactly one slot long. */
export const SLOT_MINUTES = 60;

/**
 * Max trial classes per mentor per mentor-local day.
 * Also enforced in the schema: bookings.daily_seq IN (1, 2) + UNIQUE(mentor_id, mentor_local_date, daily_seq).
 */
export const MAX_CLASSES_PER_MENTOR_PER_DAY = 2;

/** How many alternative slots to suggest when a slot can't be booked. */
export const ALTERNATIVES_LIMIT = 6;
