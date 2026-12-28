import type { DB } from '../db/connection.js';
import type { WeeklyRule } from '../domain/time.js';

export interface Mentor {
  id: number;
  name: string;
  email: string;
  timezone: string;
  expertise: string;
  bio: string;
  yearsExperience: number;
}

export interface MentorWithRules extends Mentor {
  rules: WeeklyRule[];
}

const MENTOR_COLUMNS = `id, name, email, timezone, expertise, bio, years_experience AS yearsExperience`;

export class MentorRepository {
  constructor(private readonly db: DB) {}

  list(): Mentor[] {
    return this.db.prepare(`SELECT ${MENTOR_COLUMNS} FROM mentors ORDER BY id`).all() as Mentor[];
  }

  findById(id: number): Mentor | undefined {
    return this.db.prepare(`SELECT ${MENTOR_COLUMNS} FROM mentors WHERE id = ?`).get(id) as Mentor | undefined;
  }

  count(): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM mentors`).get() as { n: number }).n;
  }

  listWithRules(): MentorWithRules[] {
    const rules = this.db
      .prepare(
        `SELECT mentor_id AS mentorId, weekday, start_time AS startTime, duration_minutes AS durationMinutes
         FROM mentor_availability ORDER BY mentor_id, weekday, start_time`,
      )
      .all() as Array<WeeklyRule & { mentorId: number }>;
    return this.list().map((m) => ({
      ...m,
      rules: rules
        .filter((r) => r.mentorId === m.id)
        .map(({ weekday, startTime, durationMinutes }) => ({ weekday, startTime, durationMinutes })),
    }));
  }

  insert(mentor: Omit<Mentor, 'id'>, rules: WeeklyRule[]): number {
    const { lastInsertRowid } = this.db
      .prepare(
        `INSERT INTO mentors (name, email, timezone, expertise, bio, years_experience)
         VALUES (@name, @email, @timezone, @expertise, @bio, @yearsExperience)`,
      )
      .run(mentor);
    const id = Number(lastInsertRowid);
    const insertRule = this.db.prepare(
      `INSERT INTO mentor_availability (mentor_id, weekday, start_time, duration_minutes)
       VALUES (?, ?, ?, ?)`,
    );
    for (const r of rules) insertRule.run(id, r.weekday, r.startTime, r.durationMinutes);
    return id;
  }
}
