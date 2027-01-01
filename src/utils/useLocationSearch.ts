import { useEffect, useMemo, useState } from 'react';
import { locationResults } from './locationResults';
import type { LocationSearchResult } from './locationSelection';
import { startSearch, type SearchUpdate } from './searchRequest';

export function useStationRequest<T extends LocationSearchResult>(api: string, query: string, limit: number) {
  const text = query.trim();
  const [attempt, setAttempt] = useState(0);
  // Returning to the same spelling after an edit is still a new request.
  const key = useMemo(() => ({ api, text, limit, attempt }), [api, text, limit, attempt]);
  const [state, setState] = useState<{ key: typeof key; event: SearchUpdate<T> }>();

  useEffect(() => {
    if (key.text.length < 2) return;
    return startSearch<T>(key.api, key.text, key.limit, event => setState({ key, event }));
  }, [key]);

  const current = state?.key === key ? state.event : undefined;
  const phase = text.length < 2 ? 'idle' : current?.phase ?? 'loading';
  return {
    phase, loading: phase === 'loading' || phase === 'slow',
    results: current?.phase === 'ready' ? current.results : [],
    retry: () => setAttempt(value => value + 1),
  };
}

export function useLocationSearch(api: string, query: string, exclude = '') {
  const request = useStationRequest<LocationSearchResult>(api, query, 10);
  return { ...request, results: locationResults(request.results, query.trim(), exclude) };
}
