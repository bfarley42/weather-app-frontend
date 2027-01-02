import { API_URL } from '../config';
import { isNwsNotFound, parseForecast, parseForecastDay, parseLatestObservation, type Forecast, type ForecastDayData, type LatestObservation } from '../utils/forecast';
import { parseDaytimeCondition, type DaytimeCondition } from '../utils/daytimeCondition';
import { parseForecastPrecip, type ForecastPrecipDay } from '../utils/forecastPrecip';
import { parseForecastDetail, type ForecastDetail } from '../utils/forecastRows';

export class ForecastUnavailableError extends Error {}

// True only for a 404 that says NWS has nothing (see isNwsNotFound); a missing endpoint is
// treated like any other failure ("temporarily unavailable").
async function nwsNotFound(response: Response): Promise<boolean> {
  if (response.status !== 404) return false;
  try { return isNwsNotFound(404, await response.clone().json()); } catch { return false; }
}

// The backend caches NWS responses (forecast up to 60 min), so this is cheap to call.
export async function fetchForecast(stationId: string, kind: 'daily' | 'hourly', signal?: AbortSignal): Promise<Forecast> {
  const response = await fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast?kind=${kind}`, { signal });
  if (await nwsNotFound(response)) throw new ForecastUnavailableError('No NWS forecast for this location');
  if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`);
  return parseForecast(await response.json(), kind);
}

// One shared request per station for the daily forecast (the 7-day strip and
// the day navigation both need it), reused for 5 minutes; failures aren't kept.
const DAILY_TTL_MS = 5 * 60 * 1000;
const dailyCache = new Map<string, { expires: number; promise: Promise<Forecast> }>();
export function getDailyForecast(stationId: string, signal?: AbortSignal): Promise<Forecast> {
  const hit = dailyCache.get(stationId);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetchForecast(stationId, 'daily', signal);
  // An immediate remount (including Strict Mode) must not inherit an aborted request.
  const evict = () => { if (dailyCache.get(stationId)?.promise === promise) dailyCache.delete(stationId); };
  signal?.addEventListener('abort', evict, { once: true });
  dailyCache.set(stationId, { expires: Date.now() + DAILY_TTL_MS, promise });
  promise.then(() => signal?.removeEventListener('abort', evict), evict);
  return promise;
}

export async function fetchLatestObservation(stationId: string, signal?: AbortSignal): Promise<LatestObservation> {
  const response = await fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/observation/latest`, { signal });
  if (await nwsNotFound(response)) throw new ForecastUnavailableError('No NWS observation for this station');
  if (!response.ok) throw new Error(`Observation request failed: ${response.status}`);
  return parseLatestObservation(await response.json());
}

export async function fetchForecastDay(stationId: string, date: string, signal?: AbortSignal): Promise<ForecastDayData> {
  const response = await fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast-day?date=${date}`, { signal });
  if (await nwsNotFound(response)) throw new ForecastUnavailableError('No NWS forecast for this date');
  if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`);
  return parseForecastDay(await response.json(), date);
}

// 8 AM-6 PM condition per forecast date, from the NWS grid (same rules as observed
// days). Shared and reused for 5 minutes like the daily forecast; failures aren't kept.
// Each day also carries its warmest feels-like (null from older backends) for the
// strip's comfort chip.
export type ForecastDaytimeDay = DaytimeCondition & { feels_like_high_f: number | null };
const daytimeCache = new Map<string, { expires: number; promise: Promise<Record<string, ForecastDaytimeDay>> }>();
export function getForecastDaytime(stationId: string): Promise<Record<string, ForecastDaytimeDay>> {
  const hit = daytimeCache.get(stationId);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast-daytime`, { signal: AbortSignal.timeout(12000) }).then(async response => {
    if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`);
    const body = await response.json() as { days?: Record<string, unknown> };
    const days: Record<string, ForecastDaytimeDay> = {};
    for (const [date, value] of Object.entries(body?.days ?? {})) {
      const condition = parseDaytimeCondition(value);
      const feels = (value as { feels_like_high_f?: unknown } | null)?.feels_like_high_f;
      if (condition?.label && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        days[date] = { ...condition, feels_like_high_f: typeof feels === 'number' && Number.isFinite(feels) ? feels : null };
      }
    }
    return days;
  });
  daytimeCache.set(stationId, { expires: Date.now() + DAILY_TTL_MS, promise });
  promise.catch(() => { if (daytimeCache.get(stationId)?.promise === promise) daytimeCache.delete(stationId); });
  return promise;
}

// Expected snow/rain, chance and type per local date (today = the hours still ahead), for the
// precip tile and the 7-day strip. Shared and reused for 5 minutes; failures aren't kept.
const precipCache = new Map<string, { expires: number; promise: Promise<Record<string, ForecastPrecipDay>> }>();
export function getForecastPrecip(stationId: string): Promise<Record<string, ForecastPrecipDay>> {
  const hit = precipCache.get(stationId);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast-precip`, { signal: AbortSignal.timeout(12000) }).then(async response => {
    if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`);
    return parseForecastPrecip(await response.json());
  });
  precipCache.set(stationId, { expires: Date.now() + DAILY_TTL_MS, promise });
  promise.catch(() => { if (precipCache.get(stationId)?.promise === promise) precipCache.delete(stationId); });
  return promise;
}

// A forecast day's grid hours in the observed-row shape (utils/forecastRows), for the
// forecast-day modals. Shared per station-date for 5 minutes; failures aren't kept.
const detailCache = new Map<string, { expires: number; promise: Promise<ForecastDetail> }>();
export function getForecastDetail(stationId: string, date: string): Promise<ForecastDetail> {
  const key = `${stationId}|${date}`;
  const hit = detailCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast-hours?date=${date}`, { signal: AbortSignal.timeout(12000) }).then(async response => {
    if (await nwsNotFound(response)) throw new ForecastUnavailableError('No NWS forecast for this date');
    if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`);
    return parseForecastDetail(await response.json(), stationId, date);
  });
  detailCache.set(key, { expires: Date.now() + DAILY_TTL_MS, promise });
  promise.catch(() => { if (detailCache.get(key)?.promise === promise) detailCache.delete(key); });
  return promise;
}
