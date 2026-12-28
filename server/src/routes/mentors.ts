import { Router } from 'express';
import { mentorIdSchema, parse, scheduleQuerySchema } from '../http/validation.js';
import type { MentorService } from '../services/mentorService.js';

export function mentorsRouter(mentors: MentorService): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({ mentors: mentors.list() });
  });

  router.get('/:id/schedule', (req, res) => {
    const { id } = parse(mentorIdSchema, req.params);
    const { from, to } = parse(scheduleQuerySchema, req.query);
    res.json(mentors.schedule(id, from, to));
  });

  return router;
}
