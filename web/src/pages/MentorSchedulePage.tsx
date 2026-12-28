import { useSearchParams } from 'react-router';
import { api } from '../api/client';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews';
import { useApi } from '../hooks/useApi';
import { dateParts, todayIn, zoneLabel } from '../lib/time';
import { zoneDisplayName } from '../lib/timezones';

export function MentorSchedulePage() {
  const [params, setParams] = useSearchParams();
  const mentors = useApi('mentors', (signal) => api.mentors(signal));
  const mentorId = Number(params.get('mentor')) || mentors.data?.[0]?.id || null;
  const schedule = useApi(mentorId ? `schedule|${mentorId}` : null, (signal) => api.schedule(mentorId!, signal));

  if (mentors.loading && !mentors.data) return <Spinner label="Loading mentors…" />;
  if (mentors.error && !mentors.data) return <ErrorState title="We couldn't load mentors" message={mentors.error.message} onRetry={mentors.reload} />;

  const s = schedule.data;
  const nowIso = new Date().toISOString();
  const total = s?.days.reduce((n, d) => n + d.classCount, 0) ?? 0;
  const today = s ? todayIn(s.timezone) : null;

  return (
    <div className="schedule-page">
      <section className="hero">
        <h1>Mentor schedule</h1>
        <p>What each mentor sees: their trial classes in their own time zone, and how many of their 2 daily classes are taken.</p>
      </section>

      <section className="card">
        <label htmlFor="mentor" className="tz-picker__label">
          Mentor
        </label>
        <select
          id="mentor"
          className="tz-picker__select"
          value={mentorId ?? ''}
          onChange={(e) => setParams({ mentor: e.target.value })}
        >
          {mentors.data?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.expertise}
            </option>
          ))}
        </select>
        {s && (
          <p className="tz-picker__hint">
            Times in {zoneLabel(nowIso, s.timezone)}, {zoneDisplayName(s.timezone)}. {total} trial class{total === 1 ? '' : 'es'} in the next
            two weeks.
          </p>
        )}
        <p className="muted small">
          🔒 No login yet, so this page hides parents' contact details and class links. Mentors receive those in their confirmation
          message.
        </p>
      </section>

      {schedule.loading && !s ? (
        <Spinner label="Loading schedule…" />
      ) : schedule.error && !s ? (
        <ErrorState title="We couldn't load this schedule" message={schedule.error.message} onRetry={schedule.reload} />
      ) : s && total === 0 ? (
        <div className="card">
          <EmptyState icon="☕" title={`No trial classes booked for ${s.mentor.name} yet`}>
            <p className="muted">Bookings will appear here as soon as a parent is matched with this mentor.</p>
          </EmptyState>
        </div>
      ) : s ? (
        <ol className="schedule">
          {s.days.map((d) => {
            const { long } = dateParts(d.date);
            const full = d.classCount >= d.maxClasses;
            return (
              <li key={d.date} className={`schedule-day${d.classCount === 0 ? ' is-empty' : ''}`}>
                <header className="schedule-day__header">
                  <h3>
                    {long}
                    {d.date === today && <span className="badge badge--accent">Today</span>}
                  </h3>
                  <span className={`capacity${full ? ' is-full' : ''}`} aria-label={`${d.classCount} of ${d.maxClasses} classes`}>
                    {Array.from({ length: d.maxClasses }, (_, i) => (
                      <span key={i} className={`capacity__dot${i < d.classCount ? ' is-on' : ''}`} aria-hidden="true" />
                    ))}
                    {d.classCount} of {d.maxClasses}
                    {full ? ' · full' : ''}
                  </span>
                </header>
                {d.classes.length === 0 ? (
                  <p className="muted small">No trial classes</p>
                ) : (
                  <ul className="schedule-classes">
                    {d.classes.map((c) => (
                      <li key={c.bookingId} className="schedule-class">
                        <strong className="schedule-class__time">
                          {c.mentorView.startTime} – {c.mentorView.endTime} {c.mentorView.abbreviation ?? c.mentorView.utcOffset}
                          {c.mentorView.endsNextDay && <span className="badge">ends next day</span>}
                        </strong>
                        <span>Student: {c.childName}</span>
                        <span className="muted small">
                          Parent's time: {c.parentView.label} · {c.parentTimezone}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
