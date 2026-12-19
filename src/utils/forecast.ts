import { parseDaytimeCondition, type DaytimeCondition } from './daytimeCondition.ts';
// NWS forecast helpers (pure; no network). Period start/end times carry the
// forecast location's UTC offset, so their first 16 characters are local clock.

export interface ForecastPeriod {
  number: number;
  name: string | null;
  start_time: string;
  end_time: string;
  is_daytime: boolean;
  temperature: number | null;
  temperature_unit: string | null;
  precip_probability: number | null;
  wind_speed: string | null;
  wind_direction: string | null;
  short_forecast: string | null;
  detailed_forecast: string | null;
}

export interface Forecast {
  station_id: string;
  kind: 'daily' | 'hourly';
  timezone: string | null;
  office: string | null;
  updated_at: string | null;
  fetched_at: string;
  stale: boolean;
  periods: ForecastPeriod[];
}

export interface ForecastDay {
  date: string;
  label: string;
  high: number | null;
  low: number | null;
  precip: number | null;
  summary: string | null;
  iconPeriod: ForecastPeriod;
  day: ForecastPeriod | null;
  night: ForecastPeriod | null;
}

const OFFSET_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)$/;

export function parseForecast(data: unknown, kind: 'daily' | 'hourly'): Forecast {
  if (!data || typeof data !== 'object') throw new Error('Invalid forecast');
  const body = data as Record<string, unknown>;
  if (body.kind !== kind || typeof body.station_id !== 'string' || !Array.isArray(body.periods)) throw new Error('Invalid forecast');
  const text = (row: Record<string, unknown>, field: string) => { const v = row[field]; if (v == null) return null; if (typeof v !== 'string') throw new Error('Invalid ' + field); return v; };
  const number = (row: Record<string, unknown>, field: string) => { const v = row[field]; if (v == null) return null; if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('Invalid ' + field); return v; };
  const periods = body.periods.map((value): ForecastPeriod => {
    if (!value || typeof value !== 'object') throw new Error('Invalid forecast period');
    const row = value as Record<string, unknown>;
    const start = text(row, 'start_time'), end = text(row, 'end_time');
    if (!start || !end || !OFFSET_TIME.test(start) || !OFFSET_TIME.test(end)) throw new Error('Invalid forecast period time');
    if (typeof row.is_daytime !== 'boolean' || typeof row.number !== 'number') throw new Error('Invalid forecast period');
    const pop = number(row, 'precip_probability');
    if (pop != null && (pop < 0 || pop > 100)) throw new Error('Invalid precip_probability');
    return {
      number: row.number, name: text(row, 'name'), start_time: start, end_time: end, is_daytime: row.is_daytime,
      temperature: number(row, 'temperature'), temperature_unit: text(row, 'temperature_unit'), precip_probability: pop,
      wind_speed: text(row, 'wind_speed'), wind_direction: text(row, 'wind_direction'),
      short_forecast: text(row, 'short_forecast'), detailed_forecast: text(row, 'detailed_forecast'),
    };
  });
  return {
    station_id: body.station_id, kind, timezone: typeof body.timezone === 'string' ? body.timezone : null,
    office: typeof body.office === 'string' ? body.office : null,
    updated_at: typeof body.updated_at === 'string' ? body.updated_at : null,
    fetched_at: typeof body.fetched_at === 'string' ? body.fetched_at : '',
    stale: body.stale === true, periods,
  };
}

// Map NWS short-forecast wording onto the METAR-style codes the app's icons use.
// Precipitation wording wins over sky wording ("Chance Showers then Mostly Sunny" -> rain).
export function forecastIconCodes(shortForecast: string | null): { sky: string | null; wx: string | null } {
  const text = (shortForecast ?? '').toLowerCase();
  const wx: [RegExp, string][] = [[/thunder|t-storm/, 'TS'], [/freezing (rain|drizzle)/, 'FZRA'], [/snow|flurr|blizzard/, 'SN'],
    [/sleet|ice pellet/, 'PL'], [/rain|shower/, 'RA'], [/drizzle/, 'DZ'], [/fog/, 'FG'], [/haze|smoke|dust/, 'HZ']];
  for (const [pattern, code] of wx) if (pattern.test(text)) return { sky: null, wx: code };
  const sky: [RegExp, string][] = [[/mostly (sunny|clear)/, 'FEW'], [/partly (sunny|cloudy)/, 'SCT'], [/mostly cloudy/, 'BKN'],
    [/cloudy|overcast/, 'OVC'], [/sunny|clear|fair/, 'CLR']];
  for (const [pattern, code] of sky) if (pattern.test(text)) return { sky: code, wx: null };
  return { sky: null, wx: null };
}

const localDate = (iso: string) => iso.slice(0, 10);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (date: string) => WEEKDAYS[new Date(date + 'T00:00:00Z').getUTCDay()];

// Pair each local date's daytime period (high) with the night that starts on it (low).
// The first entry may be night-only ("Tonight"); it then has no high.
export function dailyForecastDays(periods: ForecastPeriod[], maxDays = 7): ForecastDay[] {
  const byDate = new Map<string, { day: ForecastPeriod | null; night: ForecastPeriod | null }>();
  for (const period of [...periods].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))) {
    const date = localDate(period.start_time);
    const entry = byDate.get(date) ?? { day: null, night: null };
    if (period.is_daytime) entry.day ??= period; else entry.night ??= period;
    byDate.set(date, entry);
  }
  return Array.from(byDate, ([date, { day, night }], index): ForecastDay => {
    const pops = [day?.precip_probability, night?.precip_probability].filter((v): v is number => v != null);
    const first = (day ?? night)!;
    return {
      date,
      // NWS names the first period "This Afternoon", "Overnight", ...: too long for a tile.
      label: index === 0 ? (first.is_daytime ? 'Today' : 'Tonight') : weekday(date),
      high: day?.temperature ?? null,
      low: night?.temperature ?? null,
      precip: pops.length ? Math.max(...pops) : null,
      summary: first.short_forecast,
      iconPeriod: first,
      day,
      night,
    };
  }).slice(0, maxDays);
}

export function forecastHourLabel(start: string): string {
  const hour = Number(start.slice(11, 13));
  return hour === 0 ? '12 AM' : hour === 12 ? '12 PM' : hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
}

export function forecastDayLabel(start: string): string {
  const date = localDate(start);
  const [, month, day] = date.split('-').map(Number);
  return `${weekday(date)} ${month}/${day}`;
}

// --- Live latest observation (NWS) -----------------------------------------
export interface LatestObservation {
  station_id: string;
  observed_at: string;
  temp_f: number;
  feels_like_f: number | null;
  humidity_pct: number | null;
  /** Optional (older backends omit it). */
  dewpoint_f?: number | null;
  wind_mph: number | null;
  wind_gust_mph: number | null;
  wind_direction_deg: number | null;
  /** Set when the latest report had no wind and the wind comes from an earlier report. */
  wind_observed_at: string | null;
  condition: string | null;
  sky_code: string | null;
  wx_code: string | null;
  /** The report's sky is only what a ceilometer sees (below 12,000 ft). Optional (older backends omit it). */
  sky_sensor_limited?: boolean | null;
  /** sky_cover_pct: NWS grid total sky cover (all levels) for the hour. Optional (older backends omit it). */
  hourly_context: { time: string; temp_f: number | null; apparent_f: number | null; sky_cover_pct?: number | null }[];
}

export interface HeroWind { mph: number | null; directionDeg: number | null; observedAt: string | null }

/** Today hero wind. The live report's wind (possibly from an earlier report, see wind_observed_at);
 *  if the live report has none, our latest database row's wind when that row is at most 2 hours old;
 *  never a guess. Without a live report the database row is used as before. */
export function heroWind(
  live: Pick<LatestObservation, 'wind_mph' | 'wind_direction_deg' | 'wind_observed_at'> | null,
  db: { wind_mph: number | null; wind_direction_deg?: number | null; observed_at?: string | null; hours_ago: number | null },
): HeroWind {
  const fromDb = { mph: db.wind_mph, directionDeg: db.wind_direction_deg ?? null, observedAt: db.observed_at ?? null };
  if (!live) return fromDb;
  if (live.wind_mph != null) return { mph: live.wind_mph, directionDeg: live.wind_direction_deg, observedAt: live.wind_observed_at };
  if (db.wind_mph != null && db.hours_ago != null && db.hours_ago <= 2) return fromDb;
  return { mph: null, directionDeg: null, observedAt: null };
}

const finiteOrNull = (value: unknown, field: string): number | null => {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Invalid ' + field);
  return value;
};
const textOrNull = (value: unknown, field: string): string | null => {
  if (value == null) return null;
  if (typeof value !== 'string') throw new Error('Invalid ' + field);
  return value;
};

export function parseLatestObservation(data: unknown): LatestObservation {
  if (!data || typeof data !== 'object') throw new Error('Invalid observation');
  const row = data as Record<string, unknown>;
  const temp = finiteOrNull(row.temp_f, 'temp_f');
  if (typeof row.station_id !== 'string' || typeof row.observed_at !== 'string' || !OFFSET_TIME.test(row.observed_at.replace(/\.\d+/, '')) || temp == null) {
    throw new Error('Invalid observation');
  }
  const context = Array.isArray(row.hourly_context) ? row.hourly_context : [];
  return {
    station_id: row.station_id, observed_at: row.observed_at, temp_f: temp,
    feels_like_f: finiteOrNull(row.feels_like_f, 'feels_like_f'), humidity_pct: finiteOrNull(row.humidity_pct, 'humidity_pct'),
    dewpoint_f: typeof row.dewpoint_f === 'number' && Number.isFinite(row.dewpoint_f) ? row.dewpoint_f : null,
    wind_mph: finiteOrNull(row.wind_mph, 'wind_mph'), wind_gust_mph: finiteOrNull(row.wind_gust_mph, 'wind_gust_mph'),
    wind_direction_deg: finiteOrNull(row.wind_direction_deg, 'wind_direction_deg'),
    // Optional (older backends omit it); a malformed value is dropped rather than failing the hero.
    wind_observed_at: typeof row.wind_observed_at === 'string' && OFFSET_TIME.test(row.wind_observed_at.replace(/\.\d+/, '')) ? row.wind_observed_at : null,
    condition: textOrNull(row.condition, 'condition'), sky_code: textOrNull(row.sky_code, 'sky_code'), wx_code: textOrNull(row.wx_code, 'wx_code'),
    // Optional; anything but a boolean is "unknown" (the sky is then left as reported).
    sky_sensor_limited: typeof row.sky_sensor_limited === 'boolean' ? row.sky_sensor_limited : null,
    hourly_context: context.map(value => {
      const point = (value ?? {}) as Record<string, unknown>;
      if (typeof point.time !== 'string') throw new Error('Invalid hourly_context');
      // sky_cover_pct is optional: a malformed value is dropped rather than failing the hero.
      const sky = typeof point.sky_cover_pct === 'number' && Number.isFinite(point.sky_cover_pct) ? point.sky_cover_pct : null;
      return { time: point.time, temp_f: finiteOrNull(point.temp_f, 'temp_f'), apparent_f: finiteOrNull(point.apparent_f, 'apparent_f'), sky_cover_pct: sky };
    }),
  };
}

// --- One forecast calendar day (NWS grid) ----------------------------------
export interface ForecastDayData {
  station_id: string;
  date: string;
  timezone: string;
  issued_at: string | null;
  high_f: number | null;
  low_f: number | null;
  range_low_f: number | null;
  range_high_f: number | null;
  feels_like_low_f: number | null;
  feels_like_high_f: number | null;
  condition: string | null;
  condition_is_daytime: boolean | null;
  max_wind_mph: number | null;
  max_wind_direction: string | null;
  max_gust_mph: number | null;
  precip_probability_max: number | null;
  precip_in: number | null;
  snow_in: number | null;
  cloud_cover_avg_pct: number | null;
  humidity_avg_pct: number | null;   // null from backends without these fields
  dewpoint_avg_f: number | null;
  hours_in_day: number;
  hours_covered: number;
  daytime_condition: DaytimeCondition | null;
}

export function parseForecastDay(data: unknown, date: string): ForecastDayData {
  if (!data || typeof data !== 'object') throw new Error('Invalid forecast day');
  const row = data as Record<string, unknown>;
  if (row.date !== date || typeof row.station_id !== 'string' || typeof row.timezone !== 'string') throw new Error('Invalid forecast day');
  const n = (field: string) => finiteOrNull(row[field], field);
  const hoursInDay = n('hours_in_day'), hoursCovered = n('hours_covered');
  if (hoursInDay == null || hoursCovered == null) throw new Error('Invalid forecast day');
  return {
    station_id: row.station_id, date, timezone: row.timezone, issued_at: textOrNull(row.issued_at, 'issued_at'),
    high_f: n('high_f'), low_f: n('low_f'), range_low_f: n('range_low_f'), range_high_f: n('range_high_f'),
    feels_like_low_f: n('feels_like_low_f'), feels_like_high_f: n('feels_like_high_f'),
    condition: textOrNull(row.condition, 'condition'),
    condition_is_daytime: typeof row.condition_is_daytime === 'boolean' ? row.condition_is_daytime : null,
    max_wind_mph: n('max_wind_mph'), max_wind_direction: textOrNull(row.max_wind_direction, 'max_wind_direction'),
    max_gust_mph: n('max_gust_mph'), precip_probability_max: n('precip_probability_max'),
    // Beyond the amount horizon (amounts_shown false) only the chance is shown, as on the precip tile.
    precip_in: row.amounts_shown === false ? null : n('precip_in'),
    snow_in: row.amounts_shown === false ? null : n('snow_in'),
    cloud_cover_avg_pct: n('cloud_cover_avg_pct'),
    humidity_avg_pct: n('humidity_avg_pct'), dewpoint_avg_f: n('dewpoint_avg_f'),
    hours_in_day: hoursInDay, hours_covered: hoursCovered,
    daytime_condition: parseDaytimeCondition(row.daytime_condition),
  };
}

// A 404 from our forecast endpoints carries a reason ("No NWS forecast for this station's
// location"): NWS has nothing for this place or date. FastAPI's bare "Not Found" means the
// endpoint itself is missing (an older backend), which is an outage, not "no forecast".
export function isNwsNotFound(status: number, body: unknown): boolean {
  if (status !== 404) return false;
  const detail = (body as { detail?: unknown } | null)?.detail;
  return typeof detail === 'string' && detail.trim() !== '' && detail !== 'Not Found';
}
