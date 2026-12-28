export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'SLOT_NOT_ON_GRID'
  | 'OUTSIDE_BOOKING_WINDOW'
  | 'SLOT_UNAVAILABLE'
  | 'DUPLICATE_BOOKING'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

/** An expected, client-facing error. Anything else is treated as a 500. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} was not found.`);
