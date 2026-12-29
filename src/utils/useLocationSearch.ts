import { useEffect, useState } from 'react';
import { locationResults } from './locationResults';
import type { LocationSearchResult } from './locationSelection';

export function useLocationSearch(api: string, query: string, exclude = '') {
  const text = query.trim();
  const [state, setState] = useState<{
    text: string; exclude: string; results: LocationSearchResult[]; failed: boolean;
  }>();
  useEffect(() => {
    if (text.length < 2) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: text, limit: '10' });
        const response = await fetch(api + '/api/stations/search?' + params, { signal });
        if (!response.ok) throw Error('Search failed');
        const results = locationResults(await response.json(), text, exclude);
        if (!signal.aborted) setState({ text, exclude, results, failed: false });
      } catch {
        if (!signal.aborted) setState({ text, exclude, results: [], failed: true });
      }
    }, 300);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [api, text, exclude]);

  // Never offer the previous query's first match while typing or pressing Enter.
  const current = state?.text === text && state.exclude === exclude ? state : null;
  return { results: current?.results ?? [], loading: text.length >= 2 && !current, failed: current?.failed };
}
