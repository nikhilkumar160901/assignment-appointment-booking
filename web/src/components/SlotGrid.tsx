import type { SlotDto } from '../api/types';
import { formatTime, offsetMinutes, partOfDay, zoneLabel, type PartOfDay } from '../lib/time';

interface Props {
  slots: SlotDto[];
  timezone: string;
  selected: string | null;
  onSelect: (slot: SlotDto) => void;
  onSelectFull: (slot: SlotDto) => void;
}

const ORDER: PartOfDay[] = ['Early morning', 'Morning', 'Afternoon', 'Evening', 'Night'];

export function SlotGrid({ slots, timezone, selected, onSelect, onSelectFull }: Props) {
  // On DST-change days the offset differs within the day: label every slot so 1:00 AM EDT ≠ 1:00 AM EST.
  const mixedOffsets = new Set(slots.map((s) => offsetMinutes(s.startUtc, timezone))).size > 1;
  const groups = ORDER.map((part) => ({ part, slots: slots.filter((s) => partOfDay(s.startUtc, timezone) === part) })).filter(
    (g) => g.slots.length > 0,
  );

  return (
    <div className="slot-groups">
      {mixedOffsets && (
        <p className="notice notice--info" role="note">
          🕑 Clocks change on this day in your time zone, so each time shows its own zone label.
        </p>
      )}
      {groups.map((g) => (
        <section key={g.part} className="slot-group" aria-label={g.part}>
          <h4 className="slot-group__title">{g.part}</h4>
          <div className="slot-grid">
            {g.slots.map((s) => {
              const time = formatTime(s.startUtc, timezone);
              const zone = zoneLabel(s.startUtc, timezone);
              const isSelected = s.startUtc === selected;
              return (
                <button
                  key={s.startUtc}
                  type="button"
                  className={`slot${isSelected ? ' is-selected' : ''}${s.available ? '' : ' is-full'}`}
                  aria-pressed={s.available ? isSelected : undefined}
                  aria-label={s.available ? `${time} ${zone}, available` : `${time} ${zone}, fully booked. Show nearby times`}
                  onClick={() => (s.available ? onSelect(s) : onSelectFull(s))}
                >
                  <span className="slot__time">{time}</span>
                  {mixedOffsets && <span className="slot__zone">{zone}</span>}
                  {!s.available && <span className="slot__tag">Full</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
