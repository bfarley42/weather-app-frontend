// Share in-flight requests across mounts. A failed lookup must never prevent
// navigation or impose the previous station's date limit.
const cache = new Map<string, { expires: number; request: Promise<string | null> }>();

export function stationAvailability(api: string, stationId: string): Promise<string | null> {
  const station = stationId.toUpperCase();
  const url = api + '/api/stations/' + encodeURIComponent(station) + '/availability';
  const cached = cache.get(url);
  if (cached && cached.expires > Date.now()) return cached.request;

  const request = fetch(url, { signal: AbortSignal.timeout(5000) })
    .then(async response => {
      if (!response.ok) return null;
      const { station_id, earliest_date: date } = await response.json();
      if (station_id !== station || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
      const parsed = new Date(date + 'T00:00:00Z');
      return parsed.toISOString().slice(0, 10) === date && date >= '0001-01-01' ? date : null;
    })
    .catch(() => null);
  cache.delete(url);
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  const entry = { request, expires: Date.now() + 60_000 };
  cache.set(url, entry);
  request.then(date => { if (date) entry.expires = Date.now() + 15 * 60_000; });
  return request;
}
