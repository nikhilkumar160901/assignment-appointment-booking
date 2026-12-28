import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../domain/errors.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
};

/** Every error leaves as { error: { code, message, details? } }. Unexpected errors never leak internals. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  // Malformed JSON body / payload too large from express.json()
  if (err && typeof err === 'object' && 'type' in err && typeof err.status === 'number' && err.status < 500) {
    const message = err.type === 'entity.parse.failed' ? 'Request body is not valid JSON.' : 'Invalid request body.';
    res.status(err.status).json({ error: { code: 'VALIDATION_ERROR', message } });
    return;
  }
  console.error('[unhandled]', err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.' } });
};
