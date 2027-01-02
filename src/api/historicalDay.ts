import type { Estimated } from '../utils/estimates';
import type { RecordSource } from '../utils/recordSource';
import { API_URL } from '../config';

export interface PublishedObservation {
  measurement_period: 'published_daily_reporting_period';
  station_id: string;
  obs_date: string;
  source: string | null;
  field_sources: Record<string, string | null>;
  proxy_station_ids: Record<string, string | null>;
  precipitation_evidence: 'provider_reported';
  values: { tmax_f: number | null; tmin_f: number | null; prcp_in: number | null; snow_in: number | null };
  flags: Record<string, unknown> & { derived?: { precip_check?: { result?: string; triggers?: string[] } } };
  precipitation_state: 'missing' | 'zero' | 'trace' | 'measurable' | 'unknown';
  snowfall_state: 'missing' | 'zero' | 'trace' | 'measurable' | 'unknown';
  snowfall_evidence?: { eligible_native: boolean; reason: string | null; state: string; provenance_verified: boolean };
  snow_source: string | null;
  snow_proxy_station_id: string | null;
  reporting_window: {
    win_start_local: string | null; win_end_local: string | null;
    win_start_utc: string | null; win_end_utc: string | null;
    observation_scheme: string | null; configured_observation_hour: number | null;
    basis: 'defaulted' | 'configured' | 'inferred' | 'unknown'; verified: boolean;
  };
}

export type { DaytimeCondition } from '../utils/daytimeCondition';
import type { DaytimeCondition } from '../utils/daytimeCondition';

export interface HistoricalDay {
  published_daily?: PublishedObservation['values'] & {
    precip_is_trace?: boolean; snow_is_trace?: boolean; snow_source?: string | null;
  } | null;
  pastSources?: { published: string[]; calendar: string[]; historyName?: string | null };
  estimated?: Estimated | null;
  record_source?: RecordSource | null;
  evidence?: { precipitation: { partial: boolean; accumulation_period_verified: boolean; kind: string }; variable_coverage: Record<string, number> };
  measurement_period?: 'station_local_calendar_day';
  published_observation?: PublishedObservation | null;
  dominant_condition?: string | null;
  /** 8 AM-6 PM local classification (backend api/daytime_condition.py). */
  daytime_condition?: DaytimeCondition | null;
  station_id: string;
  station_name: string | null;
  timezone: string;
  local_date: string;
  has_observations: boolean;
  not_reporting?: 'maintenance' | 'no_sensor_data' | null;
  gauge_status?: { reads: 'low' | 'high'; since: string; last_flagged?: string; days?: number } | null;
  snow_in?: number | null;
  precip_unverified?: boolean | null;
  /** True until the day's late reports are in. */
  is_preliminary?: boolean;
  high_f: number | null;
  low_f: number | null;
  precip_in: number | null;
  precip_is_trace: boolean | null;
  precip_has_trace: boolean | null;
  sunshine?: unknown;
  estimated_sunshine_hours: number | null;
  estimated_sunshine_pct: number | null;
  sunrise?: string | null;
  sunset?: string | null;
  cloud_cover_pct: number | null;
  avg_wind_mph: number | null;
  sources?: { prcp_in: string | null; tmax_f?: string | null; tmin_f?: string | null };
  coverage: { hourly_observation_count: number; completeness: string; calendar_day_hours?: number;
    precip_hours_with_evidence?: number; expected_hours?: number; maintenance_flag_hours?: number;
    temperature_observation_count?: number; precipitation_observation_count?: number; wind_observation_count?: number; daylight_hours_with_valid_sky?: number };
}

export interface HourlyPrecipitation {
  precip_from?: string | null;
  ts_local: string;
  ts_utc?: string | null;
  precip_in: number | null;
}

export async function fetchHistoricalPrecipitation(stationId: string, date: string, signal: AbortSignal): Promise<HourlyPrecipitation[]> {
  const response = await fetch(`${API_URL}/api/weather/hourly-day?station=${encodeURIComponent(stationId)}&date=${date}`, { signal });
  if (!response.ok) throw new Error(`Failed to fetch precip data: ${response.status}`);
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid hourly precipitation response');
  return rows.map((row: unknown) => {
    if (!row || typeof row !== 'object' || !('ts_local' in row) || typeof row.ts_local !== 'string' || row.ts_local.slice(0, 10) !== date) {
      throw new Error('Hourly observations do not match the selected date');
    }
    const amount = 'precip_in' in row ? row.precip_in : null;
    if (amount != null && (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0)) {
      throw new Error('Invalid hourly precipitation measurement');
    }
    return { ...('precip_from' in row && typeof row.precip_from === 'string' ? {precip_from: row.precip_from} : {}), ts_local: row.ts_local, ts_utc: 'ts_utc' in row && typeof row.ts_utc === 'string' ? row.ts_utc : null, precip_in: typeof amount === 'number' ? amount : null };
  });
}

// Cache in-flight requests as well as completed days; failed requests can be retried.
const days = new Map<string, Promise<HistoricalDay>>();

export function fetchHistoricalDay(stationId: string, date: string): Promise<HistoricalDay> {
  const key = `${stationId}:${date}`;
  const cached = days.get(key);
  if (cached) return cached;
  const request = fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/day-summary?date=${date}`)
    .then(async response => {
      if (!response.ok) throw new Error(`Unable to load historical observations (${response.status})`);
      const day: HistoricalDay = await response.json();
      if (day.station_id !== stationId || day.local_date !== date) {
        throw new Error('The response does not match the selected station and date');
      }
      return day;
    })
    .catch(error => {
      days.delete(key);
      throw error;
    });
  days.set(key, request);
  return request;
}
