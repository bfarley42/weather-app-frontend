import { feelsLikeF } from './feelsLike.ts';
import { historicalPrecipitation } from './historicalPrecipitation.ts';
import { observationInstant, stationDate, stationInstant } from './todayTemperature.ts';
import { blocksForDay, type ForecastDetail } from './forecastRows.ts';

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
  relh_pct?: number | null;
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

// Both sides of the join use identical inputs and thresholds. Never substitute
// a forecast provider's apparent temperature when a required input is missing.
function temperatureRow(row: Reading): Reading {
  const { tmpf, relh_pct, avg_wspd_mph } = row;
  const missing = tmpf == null || (tmpf <= 50 && avg_wspd_mph == null) || (tmpf >= 80 && relh_pct == null);
  return { ...row, feelslike_f: missing ? null : feelsLikeF(tmpf, relh_pct, avg_wspd_mph) };
}

export function temperatureScale(values: number[]) {
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 10;
  const interval = Math.max(5, Math.ceil((max - min) / 25) * 5);
  const floor = Math.floor((min - 1) / interval) * interval;
  const count = Math.max(3, Math.ceil((max + 1 - floor) / interval));
  return { floor, interval, count };
}

export function temperatureReadout(hour: string, row: Reading, feels: boolean, forecast: boolean) {
  const degrees = (value?: number | null) => value == null ? 'unavailable' : Math.round(value) + '°';
  return [hour, forecast && 'Forecast', feels && 'Feels like ' + degrees(row.feelslike_f),
    'Temperature ' + degrees(row.tmpf)].filter(Boolean).join(' · ');
}

export function todayPlot(scope: TodayScope, rows: Reading[], metric: Metric) {
  const { date, timezone, now } = scope;
  const tomorrow = new Date(Date.parse(date + 'T00:00Z') + 24 * HOUR).toISOString().slice(0, 10);
  const start = stationInstant(date + 'T00:00:00', timezone);
  const end = stationInstant(tomorrow + 'T00:00:00', timezone);
  const grid = freshGrid(scope);
  const feels = metric === 'feelslike_f';
  let previous = -Infinity;
  const measured = rows.map(row => {
    const time = observationInstant({ ts_local: row.ts_local, ts_utc: row.ts_utc ?? undefined }, timezone, previous);
    previous = time;
    return { time, row: feels ? temperatureRow(row) : row };
  }).filter(p => p.time >= start && p.time < end && p.time <= now).sort((a, b) => a.time - b.time);
  const wind = metric === 'avg_wspd_mph';
  const rain = metric === 'precip_in';
  const field = rain ? 'pop_pct' : metric;
  const valid = measured.filter(p => p.row[metric] != null);
  const last = valid.at(-1);
  // An observed bucket covers that hour, including a reported zero or trace.
  const boundary = last ? last.time + HOUR : start + Math.floor((now - start) / HOUR) * HOUR;
  const cutoff = rain ? boundary - 1 : Math.max(last?.time ?? start - 1, now);
  const future = (grid?.rows ?? []).map(row => ({ time: Date.parse(row.ts_utc), row: feels ? temperatureRow(row) : row }))
    .filter(p => p.time > cutoff && p.time < end && (p.row[field] != null || (feels && p.row.tmpf != null) || (wind && p.row.max_gust_mph != null)))
    .sort((a, b) => a.time - b.time);
  const remaining = rain && grid?.amountsShown ? grid.qpfBlocks : [];
  const day = blocksForDay(remaining, new Date(boundary).toISOString(), new Date(end).toISOString());
  const blocks = day.items.map(b => ({
    from: Math.max(boundary, Date.parse(b.start)), to: Date.parse(b.end), amount: b.share,
    original: b.amount_in, sourceStart: Date.parse(b.start),
  })).sort((a, b) => a.from - b.from);
  const expected = blocks.length ? day.total : null;
  const hasForecast = future.length > 0 || blocks.length > 0;
  const values = valid.map(p => p.row[metric]!);
  const high = Math.max(...values), low = Math.min(...values);
  const temps = future.filter(p => p.row[metric] != null);
  const marks = feels || rain || wind ? [] : tempMarks(values);
  const labels = [];
  if (feels && valid.length + temps.length > 0) {
    const sorted = [...valid, ...temps].sort((a, b) => a.row.feelslike_f! - b.row.feelslike_f!);
    const min = sorted[0], max = sorted.at(-1)!;
    labels.push({ kind: 'high', time: max.time, value: max.row.feelslike_f! });
    if (Math.round(min.row.feelslike_f!) !== Math.round(max.row.feelslike_f!))
      labels.push({ kind: 'low', time: min.time, value: min.row.feelslike_f! });
  } else if (!rain && !wind && values.length && temps.length) {
    const sorted = [...temps].sort((a, b) => a.row[metric]! - b.row[metric]!);
    const min = sorted[0], max = sorted.at(-1)!;
    if (Math.round(max.row[metric]!) > Math.round(high)) labels.push({ kind: 'high', time: max.time, value: max.row[metric]! });
    if (Math.round(min.row[metric]!) < Math.round(low)) labels.push({ kind: 'low', time: min.time, value: min.row[metric]! });
  }
  return { grid, boundary, start, end, measured, future, blocks, expected, hasForecast, high, low, last, marks, labels };
}

// Suppress an endpoint badge if it rounds to the same degree as an extreme.
export function tempMarks(values: number[]) {
  if (!values.length) return [];
  const candidates = [Math.max(...values), Math.min(...values), values[values.length - 1]];
  return candidates.filter((v, i) => candidates.findIndex(n => Math.round(n) === Math.round(v)) === i);
}

export function todayRain(scope: TodayScope, readings: Reading[]) {
  const plot = todayPlot(scope, readings, 'precip_in');
  const { start, end, boundary, measured } = plot;
  const grid = plot.grid;
  const amounts = historicalPrecipitation(measured.map(({ row }) => ({
    ts_local: row.ts_local, ts_utc: row.ts_utc ?? null, precip_in: row.precip_in ?? null,
  })));
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: scope.timezone });
  const rows = Array.from({ length: (end - start) / HOUR }, (_, i) => {
    const time = start + i * HOUR;
    const hour = clock.format(time);
    const index = measured.findIndex(p => p.time === time);
    const forecast = time >= boundary;
    return {
      ts_utc: new Date(time).toISOString(), ts_local: scope.date + 'T' + hour + ':00:00',
      group: Math.floor(Number(hour) / 3), forecast,
      measured: measured[index]?.row.precip_in ?? null,
      cumulative: amounts.cumulative[index] ?? null,
      pop_pct: forecast ? grid?.rows.find(r => Date.parse(r.ts_utc) === time)?.pop_pct ?? null : null,
      amount: amounts.values[index] ?? null, trace: !!amounts.traces[index],
    };
  });
  const groups = Array.from({ length: 8 }, (_, i) => {
    const hours = rows.filter(r => r.group === i);
    const observed = hours.filter(h => h.measured != null);
    const chances = hours.flatMap(h => h.pop_pct == null ? [] : [h.pop_pct]);
    return {
      hours, observed, chance: chances.length ? Math.max(...chances) : null,
      amount: observed.length ? observed.reduce((sum, h) => sum + (h.amount ?? 0), 0) : null,
      trace: observed.some(h => h.trace),
    };
  });
  return { ...plot, rows, groups, total: amounts.total, trace: amounts.traces.some(Boolean) };
}
