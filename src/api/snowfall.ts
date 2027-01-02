import { API_URL } from '../config';
import { parseSnowfall, type SnowfallResponse } from '../utils/snowfall';

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<SnowfallResponse> }>();

/** Snowfall days for a station (local standard-time days). Cached briefly per station and range. */
export function fetchSnowfall(stationId: string, start: string, end: string = start): Promise<SnowfallResponse> {
  const key = `${stationId}|${start}|${end}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/snowfall?start=${start}&end=${end}`, { signal: AbortSignal.timeout(12000) })
    .then(async response => {
      if (!response.ok) throw new Error(`Snowfall request failed: ${response.status}`);
      return parseSnowfall(await response.json());
    });
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}
