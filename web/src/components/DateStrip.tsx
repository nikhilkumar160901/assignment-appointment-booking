import { useEffect, useRef } from 'react';
import type { DayAvailabilityDto } from '../api/types';
import { dateParts } from '../lib/time';

interface Props {
  days: DayAvailabilityDto[];
  selected: string | null;
  onSelect: (date: string) => void;
}

export function DateStrip({ days, selected, onSelect }: Props) {
  const selectedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [selected]);

  return (
    <div className="date-strip" role="group" aria-label="Choose a date">
      {days.map((d) => {
        const { weekday, dayMonth, long } = dateParts(d.date);
        const status = d.availableSlots > 0 ? `${d.availableSlots} open` : d.totalSlots > 0 ? 'Full' : 'No classes';
        const isSelected = d.date === selected;
        return (
          <button
            key={d.date}
            ref={isSelected ? selectedRef : undefined}
            type="button"
            className={`date-chip${isSelected ? ' is-selected' : ''}${d.availableSlots === 0 ? ' is-full' : ''}`}
            aria-pressed={isSelected}
            aria-label={`${long}: ${status}`}
            onClick={() => onSelect(d.date)}
          >
            <span className="date-chip__weekday">{weekday}</span>
            <span className="date-chip__day">{dayMonth}</span>
            <span className="date-chip__status">{status}</span>
          </button>
        );
      })}
    </div>
  );
}
