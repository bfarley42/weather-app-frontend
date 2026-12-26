import { observationInstant, stationDate, stationInstant } from './todayTemperature.ts';
import type { ForecastDetail } from './forecastRows';

export const HOUR = 3600000;
export interface TodayScope {
  date: string;
  timezone: string;
  now: number;
  detail: ForecastDetail | null;
}
export interface Reading {
  ts_local: string;
  ts_utc?: string | null;
  tmpf?: number | null;
  feelslike_f?: number | null;
  avg_wspd_mph?: number | null;
  max_gust_mph?: number | null;
  precip_in?: number | null;
  pop_pct?: number | null;
}
export type Metric = 'tmpf' | 'feelslike_f' | 'avg_wspd_mph' | 'precip_in';

// The hourly grid has an issue time but no expiry. Reject undated, future and old runs.
export function freshGrid({ date, timezone, now, detail }: TodayScope) {
  if (!detail || detail.stale || detail.date !== date || detail.timezone !== timezone || stationDate(new Date(now), timezone) !== date) return null;
  const age = now - Date.parse(detail.issuedAt ?? '');
  return age >= 0 && age <= 12 * HOUR ? detail : null;
}

export function hourFormatter(timezone: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hour12: true });
}

export function todayPlot(scope: TodayScope, rows: Reading[], metric: Metric) {
  const { date, timezone, now } = scope;
  const tomorrow = new Date(Date.parse(date + 'T00:00Z') + 24 * HOUR).toISOString().slice(0, 10);
  const start = stationInstant(date + 'T00:00:00', timezone);
  const end = stationInstant(tomorrow + 'T00:00:00', timezone);
  const grid = freshGrid(scope);
  let previous = -Infinity;
  const measured = rows.map(row => {
    const time = observationInstant({ ts_local: row.ts_local, ts_utc: row.ts_utc ?? undefined }, timezone, previous);
    previous = time;
    return { time, row };
  }).filter(p => p.time >= start && p.time < end && p.time <= now).sort((a, b) => a.time - b.time);
  const wind = metric === 'avg_wspd_mph';
  const rain = metric === 'precip_in';
  const field = rain ? 'pop_pct' : metric;
  const valid = measured.filter(p => p.row[metric] != null);
  const last = valid.at(-1);
  const cutoff = Math.max(last?.time ?? start - 1, now);
  const future = (grid?.rows ?? []).map(row => ({ time: Date.parse(row.ts_utc), row }))
    .filter(p => p.time > cutoff && p.time < end && (p.row[field] != null || (wind && p.row.max_gust_mph != null)))
    .sort((a, b) => a.time - b.time);
  // Never consume the grid's distributed hourly precip_in or prorate a block.
  // A period crossing midnight retains its full label and is excluded from today's subtotal.
  const blocks = rain && grid?.amountsShown === true ? grid.qpfBlocks.map(b => ({
    from: Date.parse(b.start), to: Date.parse(b.end), amount: b.amount_in,
  })).filter(b => b.from >= now && b.from > (last?.time ?? -Infinity) && b.from < end && b.to > b.from && b.amount >= 0)
    .sort((a, b) => a.from - b.from) : [];
  const whole = blocks.filter(b => b.to <= end);
  const expected = whole.length ? whole.reduce((sum, b) => sum + b.amount, 0) : null;
  const hasForecast = future.length > 0 || blocks.length > 0;
  const values = valid.map(p => p.row[metric]!);
  const high = Math.max(...values), low = Math.min(...values);
  const temps = future.filter(p => p.row[metric] != null);
  const marks = rain || wind ? [] : tempMarks(values);
  const labels = [];
  if (!rain && !wind && values.length && temps.length) {
    const sorted = [...temps].sort((a, b) => a.row[metric]! - b.row[metric]!);
    const min = sorted[0], max = sorted.at(-1)!;
    if (Math.round(max.row[metric]!) > Math.round(high)) labels.push({ kind: 'high', time: max.time, value: max.row[metric]! });
    if (Math.round(min.row[metric]!) < Math.round(low)) labels.push({ kind: 'low', time: min.time, value: min.row[metric]! });
  }
  return { start, end, measured, future, blocks, expected, hasForecast, high, low, last, marks, labels };
}

// Suppress an endpoint badge if it rounds to the same degree as an extreme.
export function tempMarks(values: number[]) {
  if (!values.length) return [];
  const candidates = [Math.max(...values), Math.min(...values), values[values.length - 1]];
  return candidates.filter((v, i) => candidates.findIndex(n => Math.round(n) === Math.round(v)) === i);
}
