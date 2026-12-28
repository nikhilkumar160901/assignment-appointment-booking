import type { SlotDto } from '../api/types';
import { formatShortDate, formatTime, zoneLabel } from '../lib/time';

interface Props {
  slots: SlotDto[];
  timezone: string;
  onPick: (slot: SlotDto) => void;
}

export function Alternatives({ slots, timezone, onPick }: Props) {
  if (slots.length === 0) {
    return <p className="muted">There are no other open times in the next two weeks. Please check back soon; new slots open every day.</p>;
  }
  return (
    <div className="alternatives">
      {slots.map((s) => (
        <button key={s.startUtc} type="button" className="alt-chip" onClick={() => onPick(s)}>
          <span className="alt-chip__date">{formatShortDate(s.startUtc, timezone)}</span>
          <span className="alt-chip__time">
            {formatTime(s.startUtc, timezone)} <small>{zoneLabel(s.startUtc, timezone)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
