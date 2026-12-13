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
      label: index === 0 && first.name ? first.name : weekday(date),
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
