import { API_URL } from '../config';
import { parseForecastHistory, type ForecastSnapshot } from '../utils/forecastHistory';

const cache = new Map<string, Promise<ForecastSnapshot[]>>();

/** The NWS forecasts captured for a past day (all leads); [] when none. Cached per station and date. */
export function fetchForecastHistory(stationId: string, date: string): Promise<ForecastSnapshot[]> {
  const key = `${stationId}|${date}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const value = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast-history?date=${date}`)
    .then(async response => {
      if (!response.ok) throw new Error(`Forecast history request failed: ${response.status}`);
      return parseForecastHistory(await response.json());
    });
  cache.set(key, value);
  value.catch(() => cache.delete(key));
  return value;
}
