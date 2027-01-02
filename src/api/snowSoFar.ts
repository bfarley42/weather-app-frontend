import { API_URL } from '../config';
import { parseSnowSoFar, type SnowSoFar } from '../utils/snowSoFar';

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<SnowSoFar> }>();

/** Snow so far for the station's local day (today, or `date` = yesterday). Cached for 5 minutes. */
export function fetchSnowSoFar(stationId: string, date?: string): Promise<SnowSoFar> {
  const key = `${stationId}|${date ?? 'today'}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const query = date ? `?date=${date}` : '';
  const value = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/snowfall/so-far${query}`, { signal: AbortSignal.timeout(12000) })
    .then(async response => {
      if (!response.ok) throw new Error(`Snow so far request failed: ${response.status}`);
      return parseSnowSoFar(await response.json());
    });
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}
