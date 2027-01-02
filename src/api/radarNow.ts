import { API_URL } from '../config';
import { parseRadarNow, type RadarNow } from '../utils/nowConditions';

const TTL_MS = 60 * 1000;   // the API keeps the MRMS file (new every 2 min); this only dedupes the card's calls
const cache = new Map<string, { at: number; value: Promise<RadarNow> }>();
/** Radar at the station's grid cell now (NOAA MRMS). Errors resolve to "unavailable": radar only adds to
 *  the surface report, so its absence must never break the hero. */
export function fetchRadarNow(stationId: string): Promise<RadarNow> {
  const hit = cache.get(stationId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const unavailable: RadarNow = { status: 'unavailable', valid_at: null, precip_flag: null, precip_type: null, rate_mm_h: null };
  const value = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/radar-now`, { signal: AbortSignal.timeout(12000) })
    .then(async response => (response.ok ? parseRadarNow(await response.json()) : unavailable))
    .catch(() => unavailable);
  cache.set(stationId, { at: Date.now(), value });
  return value;
}
