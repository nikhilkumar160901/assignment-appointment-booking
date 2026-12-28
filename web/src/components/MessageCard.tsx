import type { NotificationDto } from '../api/types';

/** Renders a mocked confirmation message the way the recipient would receive it. */
export function MessageCard({ message, title }: { message: NotificationDto; title: string }) {
  return (
    <article className="message-card">
      <header className="message-card__header">
        <h3>{title}</h3>
        <span className="badge">{message.timezone}</span>
      </header>
      <dl className="message-card__meta">
        <div>
          <dt>To</dt>
          <dd>
            {message.recipientName} &lt;{message.recipientEmail}&gt;
          </dd>
        </div>
        <div>
          <dt>Subject</dt>
          <dd>{message.subject}</dd>
        </div>
      </dl>
      <pre className="message-card__body">{message.body}</pre>
    </article>
  );
}
