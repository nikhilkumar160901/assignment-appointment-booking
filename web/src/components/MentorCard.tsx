import type { MentorDto } from '../api/types';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export function MentorCard({ mentor }: { mentor: MentorDto }) {
  return (
    <div className="mentor-card">
      <div className="avatar" aria-hidden="true">
        {initials(mentor.name)}
      </div>
      <div>
        <p className="mentor-card__name">{mentor.name}</p>
        <p className="mentor-card__meta">
          {mentor.expertise} · {mentor.yearsExperience} years' experience
        </p>
        <p className="mentor-card__bio">{mentor.bio}</p>
      </div>
    </div>
  );
}
