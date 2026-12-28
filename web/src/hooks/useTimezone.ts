import { useCallback, useMemo, useState } from 'react';
import { detectTimeZone, isSupportedZone } from '../lib/timezones';

const STORAGE_KEY = 'codeyoung.timezone';

function readSaved(): string | null {
  try {
    const z = localStorage.getItem(STORAGE_KEY);
    return z && isSupportedZone(z) ? z : null;
  } catch {
    return null;
  }
}

/** Detected from the browser, overridable, and remembered across visits. */
export function useTimezone() {
  const detected = useMemo(detectTimeZone, []);
  const [timezone, setState] = useState<string>(() => readSaved() ?? detected ?? 'UTC');

  const setTimezone = useCallback((zone: string) => {
    if (!isSupportedZone(zone)) return;
    try {
      localStorage.setItem(STORAGE_KEY, zone);
    } catch {
      /* private mode: still works for this visit */
    }
    setState(zone);
  }, []);

  return { timezone, setTimezone, detected };
}
