import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';

interface State<T> {
  data?: T;
  error?: ApiError;
  loading: boolean;
}

const toApiError = (e: unknown) =>
  e instanceof ApiError ? e : new ApiError(0, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');

/**
 * Fetches when `key` changes; aborts stale requests so a slow response for an old date or zone can
 * never overwrite a newer one. `reload()` refetches but keeps showing the current data meanwhile.
 */
export function useApi<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<State<T>>({ loading: key !== null });
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (key === null) {
      setState({ loading: false });
      return;
    }
    const sameKey = lastKey.current === key;
    lastKey.current = key;
    const ctrl = new AbortController();
    setState((s) => ({ data: sameKey ? s.data : undefined, loading: true }));
    loadRef.current(ctrl.signal).then(
      (data) => !ctrl.signal.aborted && setState({ data, loading: false }),
      (e) => !ctrl.signal.aborted && setState((s) => ({ data: sameKey ? s.data : undefined, error: toApiError(e), loading: false })),
    );
    return () => ctrl.abort();
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}
