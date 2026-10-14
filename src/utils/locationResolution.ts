import type { SelectedLocation } from './locationSelection';

export interface ResolvedStation {
  station_id: string; name: string | null; state: string | null; lat: number; lon: number; timezone: string;
}
export interface LocationResolution {
  contract_version: 'location-weather-selection-v1';
  location: SelectedLocation;
  current_station: ResolvedStation | null;
  calendar_station: ResolvedStation | null;
  published_baseline_station: ResolvedStation | null;
  resolver_report: Record<string, unknown>;
  limitations: string[];
}

export function locationFeatureEnabled(dev: boolean, value: unknown): boolean {
  return dev && value === 'true'; // Production builds always retain existing selection.
}

export function temperatureLabels(locationHistory: boolean, sources?: { tmax_f?: string | null; tmin_f?: string | null }) {
  if (!locationHistory) return { high: 'DAILY HIGH', range: 'DAILY HIGH / LOW', title: 'Observed daily high' };
  const high = sources?.tmax_f; const low = sources?.tmin_f;
  return {
    high: high === 'hourly_obs' ? 'HOURLY HIGH' : high === 'daily_obs' ? 'DAILY HIGH' : 'HIGH',
    range: high === 'hourly_obs' && low === 'hourly_obs' ? 'HOURLY HIGH / LOW'
      : high === 'daily_obs' && low === 'daily_obs' ? 'DAILY HIGH / LOW' : 'HIGH / LOW',
    title: high === 'hourly_obs' ? 'Maximum of observed hourly mean temperatures'
      : high === 'daily_obs' ? 'Observed daily high' : 'Observed high; temperature derivation unavailable',
  };
}

export function resolutionKey(location: SelectedLocation): string {
  return `${location.kind}:${location.id}`;
}

export function validateResolution(value: unknown, requested: SelectedLocation): LocationResolution {
  if (!value || typeof value !== 'object') throw new Error('Invalid location selection response');
  const r = value as LocationResolution;
  if (r.contract_version !== 'location-weather-selection-v1' || !r.location ||
      resolutionKey(r.location) !== resolutionKey(requested)) throw new Error('Location selection does not match your search');
  for (const s of [r.current_station, r.calendar_station, r.published_baseline_station]) {
    if (s !== null && (!s || typeof s.station_id !== 'string' || !s.station_id || typeof s.timezone !== 'string')) {
      throw new Error('Invalid source station');
    }
  }
  if (typeof r.location.label !== 'string') throw new Error('Missing location label');
  return r;
}

const cache = new Map<string, { expires: number; value: LocationResolution }>();
export async function resolveLocation(api: string, location: SelectedLocation, signal: AbortSignal,
  fetcher: typeof fetch = fetch, now = Date.now()): Promise<LocationResolution> {
  const key = `${api}:${resolutionKey(location)}`;
  const cached = cache.get(key);
  if (cached && cached.expires > now) return structuredClone(cached.value);
  const url = `${api}/api/locations/resolve?kind=${encodeURIComponent(location.kind)}&id=${encodeURIComponent(location.id)}`;
  const response = await fetcher(url, { signal });
  if (!response.ok) throw new Error(`Unable to select local weather: ${response.status}`);
  const value = validateResolution(await response.json(), location);
  if (signal.aborted) throw new Error('Location selection cancelled');
  if (cache.size >= 50) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: now + 300_000, value: structuredClone(value) });
  return value;
}
