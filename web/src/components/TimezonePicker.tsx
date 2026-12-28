import { useId, useMemo } from 'react';
import { otherTimeZones, PINNED_GROUPS, zoneDisplayName } from '../lib/timezones';
import { zoneLabel } from '../lib/time';

interface Props {
  timezone: string;
  detected: string | null;
  onChange: (zone: string) => void;
}

export function TimezonePicker({ timezone, detected, onChange }: Props) {
  const id = useId();
  const nowIso = useMemo(() => new Date().toISOString(), []);
  const others = useMemo(otherTimeZones, []);
  const pinned = new Set(PINNED_GROUPS.flatMap((g) => g.zones.map((z) => z.zone)));
  // Make sure the current/detected zone is always selectable even if the browser lists it under an alias.
  const extras = [timezone, detected].filter((z, i, a): z is string => !!z && !pinned.has(z) && !others.includes(z) && a.indexOf(z) === i);

  const option = (zone: string, label = zoneDisplayName(zone)) => (
    <option key={zone} value={zone}>
      {label} · {zoneLabel(nowIso, zone)}
      {zone === detected ? ' · detected' : ''}
    </option>
  );

  return (
    <div className="tz-picker">
      <label htmlFor={id} className="tz-picker__label">
        Your time zone
      </label>
      <select id={id} className="tz-picker__select" value={timezone} onChange={(e) => onChange(e.target.value)}>
        {extras.length > 0 && <optgroup label="Your browser">{extras.map((z) => option(z))}</optgroup>}
        {PINNED_GROUPS.map((g) => (
          <optgroup key={g.group} label={g.group}>
            {g.zones.map((z) => option(z.zone, z.label))}
          </optgroup>
        ))}
        <optgroup label="All time zones">{others.map((z) => option(z))}</optgroup>
      </select>
      <p className="tz-picker__hint">
        {detected && timezone === detected ? (
          <>Detected from your device. All times below are in {zoneLabel(nowIso, timezone)}.</>
        ) : detected ? (
          <>
            All times below are in {zoneLabel(nowIso, timezone)}.{' '}
            <button type="button" className="link-btn" onClick={() => onChange(detected)}>
              Use my device's zone ({zoneDisplayName(detected)})
            </button>
          </>
        ) : (
          <>We couldn't detect your time zone, so please choose it.</>
        )}
      </p>
    </div>
  );
}
