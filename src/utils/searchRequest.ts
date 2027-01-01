import type { LocationSearchResult } from './locationSelection';

export type SearchUpdate<T> =
  | { phase: 'slow' | 'failed' | 'timeout' }
  | { phase: 'ready'; results: T[] };

export function startSearch<T extends LocationSearchResult>(
  api: string, text: string, limit: number, update: (event: SearchUpdate<T>) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const slow = setTimeout(() => update({ phase: 'slow' }), 3000);
  const deadline = setTimeout(() => {
    controller.abort();
    update({ phase: 'timeout' });
  }, 20000);

  function clearTimers() {
    clearTimeout(slow);
    clearTimeout(deadline);
  }

  const debounce = setTimeout(async () => {
    try {
      const params = new URLSearchParams({ q: text, limit: String(limit) });
      const response = await fetch(api + '/api/stations/search?' + params, { signal });
      if (!response.ok) throw Error('Search failed');
      const results = await response.json();
      if (!Array.isArray(results) || results.some(row => !row?.station_id || !row.display_name)) {
        throw Error('Invalid search response');
      }
      if (!signal.aborted) update({ phase: 'ready', results });
    } catch {
      if (!signal.aborted) update({ phase: 'failed' });
    } finally {
      clearTimers();
    }
  }, 300);

  return () => {
    controller.abort();
    clearTimeout(debounce);
    clearTimers();
  };
}
