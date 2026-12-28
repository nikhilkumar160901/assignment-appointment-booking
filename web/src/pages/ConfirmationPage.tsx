import { Link, useLocation, useParams } from 'react-router';
import { api } from '../api/client';
import type { BookingDto } from '../api/types';
import { CopyButton } from '../components/CopyButton';
import { MentorCard } from '../components/MentorCard';
import { MessageCard } from '../components/MessageCard';
import { ErrorState, Spinner } from '../components/StateViews';
import { useApi } from '../hooks/useApi';

export function ConfirmationPage() {
  const { id = '' } = useParams();
  const fromBooking = (useLocation().state as { booking?: BookingDto } | null)?.booking;
  // Straight after booking we already have the data; on reload or a shared link, fetch it.
  const res = useApi(`booking|${id}`, (signal) =>
    fromBooking?.id === id ? Promise.resolve(fromBooking) : api.booking(id, signal),
  );

  if (res.loading && !res.data) return <Spinner label="Loading your booking…" />;
  if (res.error || !res.data) {
    const notFound = res.error?.code === 'NOT_FOUND' || res.error?.code === 'VALIDATION_ERROR';
    return (
      <div className="card">
        <ErrorState
          title={notFound ? "We couldn't find this booking" : "We couldn't load your booking"}
          message={notFound ? 'Please check the link in your confirmation email.' : (res.error?.message ?? '')}
          onRetry={notFound ? undefined : res.reload}
        />
        <p className="center">
          <Link to="/" className="btn btn--secondary">
            Book a trial class
          </Link>
        </p>
      </div>
    );
  }

  const b = res.data;
  const parentMsg = b.notifications.find((n) => n.recipientRole === 'parent');
  const mentorMsg = b.notifications.find((n) => n.recipientRole === 'mentor');

  return (
    <div className="confirmation">
      <section className="card card--success">
        <p className="success-icon" aria-hidden="true">
          🎉
        </p>
        <h1>You're booked!</h1>
        <p className="lead">
          {b.parent.childName}'s free trial class is confirmed. We've sent the details to <strong>{b.parent.email}</strong>.
        </p>

        <div className="when">
          <span className="when__label">When (your time)</span>
          <strong className="when__value">{b.parentView.label}</strong>
          <span className="muted">{b.parentView.timezone}</span>
        </div>

        <div className="class-link">
          <span className="when__label">Class link</span>
          <div className="class-link__row">
            <a href={b.classLink} target="_blank" rel="noopener noreferrer" className="class-link__url">
              {b.classLink}
            </a>
            <CopyButton text={b.classLink} label="Copy link" />
          </div>
          <a href={b.classLink} target="_blank" rel="noopener noreferrer" className="btn btn--primary">
            Open class link
          </a>
        </div>
      </section>

      <section className="card">
        <h2>Your mentor</h2>
        <MentorCard mentor={b.mentor} />
        <p className="muted small">
          {b.mentor.name.split(' ')[0]} teaches from India: for them the class is at <strong>{b.mentorView.label}</strong>.
        </p>
      </section>

      <section className="card">
        <h2>Confirmation messages</h2>
        <p className="muted small">
          Both of you receive the class link, each in your own local time. (Delivery is simulated in this demo; the mentor's address is
          hidden for privacy.)
        </p>
        <div className="messages">
          {parentMsg && <MessageCard title="Your confirmation" message={parentMsg} />}
          {mentorMsg && <MessageCard title={`Mentor's copy (${b.mentorView.abbreviation ?? b.mentorView.utcOffset})`} message={mentorMsg} />}
        </div>
      </section>

      <p className="center">
        <Link to="/" className="btn btn--secondary">
          Book another class
        </Link>
      </p>
    </div>
  );
}
