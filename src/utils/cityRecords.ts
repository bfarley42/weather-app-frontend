import { official } from './estimates.ts';
import { period, seasons, sides, yearLabel, yearlyValues, type Row, type Season, type Side } from './cityYears.ts';
import type { Comparison } from './cityComparison.ts';

export const daily = ['hottest', 'coldest', 'snowfall', 'precipitation'] as const;
export type Daily = typeof daily[number];
export type Metric = Season | Daily;
export const categories = [
  ['Temperature', 'hottest', 'coldest', 'summer', 'winter'],
  ['Snow', 'snow', 'snowfall'],
  ['Precipitation', 'rain', 'precipitation'],
] as const;
export const recordLabels: Record<Metric, string> = {
  hottest: 'Hottest day', coldest: 'Coldest day', summer: 'Hottest summer', winter: 'Coldest winter',
  snow: 'Snowiest season', snowfall: 'One-day snowfall', rain: 'Wettest year', precipitation: 'One-day precipitation',
};

type Summary = Row & { days_tmax?: number; days_tmin?: number; months_ok_prcp?: number; months_ok_snow?: number };
type Station = { id: string; firstDay: string | null; rows: Summary[] };
type Item = { value: number; period_label: string };
export type Extreme = { value: number; date: string };
export type ResultRow = Record<Side, Extreme | null>;
export type Results = Record<Metric, ResultRow>;
type Stations = Record<Side, Station>;
export type Source = { stations: Stations; today: string; failed: boolean };
const lower = (key: Metric) => key === 'coldest' || key === 'winter';
export const snowMessage = 'Almost never snows';

export function moreExtreme(key: Metric, { a, b }: ResultRow): Side | null {
  if (!a || !b || a.value === b.value) return null;
  return (lower(key) ? a.value < b.value : a.value > b.value) ? 'a' : 'b';
}

export function displayExtreme(key: Metric, v: number) {
  if (key === 'rain' || key === 'precipitation') return v.toFixed(2) + '″';
  if (key === 'snowfall' || key === 'snow') return v.toFixed(1) + '″';
  return (key === 'summer' || key === 'winter' ? v.toFixed(1) : String(v)) + '°F';
}

// Daily ranking labels use "Jan 15, 1932". Snow seasons start on July 1.
export function snowMinimum(season: Extreme | null, day: Extreme | null) {
  if (!season || !day || day.value <= season.value) return null;
  const match = /^([A-Z][a-z]{2}) \d{1,2}, (\d{4})$/.exec(day.date);
  if (!match) return null;
  const end = Number(match[2]) + Number(['Jul','Aug','Sep','Oct','Nov','Dec'].includes(match[1]));
  return { amount: displayExtreme('snow', day.value), season: yearLabel(end, 'snow') };
}

export function extreme(key: Metric, items: Extreme[]): Extreme | null {
  return items.reduce<Extreme | null>((best, item) => {
    if (!Number.isFinite(item.value)) return best;
    if (!best || (lower(key) ? item.value < best.value : item.value > best.value)) return item;
    return best;
  }, null);
}

// Skip open periods even if enough monthly reports have already arrived.
export function closed(metric: Season, year: number, today: string) {
  const nextDay = { winter: year + '-03-01', summer: year + '-09-01',
    snow: year + '-07-01', rain: (year + 1) + '-01-01' };
  return nextDay[metric] <= today;
}

export function bySeason(rows: Summary[], metric: Season, today: string) {
  const years = [...new Set(rows.filter(r => r.period === period[metric] && closed(metric, r.year, today))
    .map(r => r.year))].sort((a,b) => a - b);
  const values = yearlyValues(rows, years, metric);
  return new Map(years.flatMap((y,i) => {
    const value = values[i];
    return value == null ? [] : [[y, value] as const];
  }));
}

export function rareSnow(rows: Summary[], today: string) {
  const reported = [...bySeason(rows, 'snow', today).values()];
  if (reported.length < 20) return false;
  // Sum in tenths before comparing so a run of 0.1-inch seasons stays on the boundary.
  return reported.reduce((sum, inches) => sum + inches * 10, 0) < reported.length;
}

export function seasonalRecords(stations: Stations, metric: Season, today: string, shared: boolean): ResultRow {
  const a = bySeason(stations.a.rows, metric, today);
  const b = bySeason(stations.b.rows, metric, today);
  const best = (values: Map<number, number>, other: Map<number, number>) =>
    extreme(metric, [...values].flatMap(([year,value]) => shared && !other.has(year)
      ? [] : [{ value, date: yearLabel(year, metric) }]));
  return { a: best(a,b), b: best(b,a) };
}

export function since(station: Station) {
  const first = station.firstDay ? Number(station.firstDay.slice(0,4)) : Infinity;
  const year = Math.min(first, ...station.rows.map(r => r.year));
  return Number.isFinite(year) ? year : null;
}

// Summary series can include predecessor stations. Daily rankings cover only
// the named station, starting at the date returned by /availability.
export function sharedPeriodCount(stations: Stations, metric: Metric, today: string) {
  if (daily.some(d => d === metric)) return sharedYears(stations, metric as Daily).length;
  const a = bySeason(stations.a.rows, metric as Season, today);
  const b = bySeason(stations.b.rows, metric as Season, today);
  return [...a.keys()].filter(year => b.has(year)).length;
}

function reportYears(station: Station, key: Daily) {
  const first = station.firstDay ? Number(station.firstDay.slice(0,4)) : Infinity;
  const field = { hottest:'days_tmax', coldest:'days_tmin', snowfall:'months_ok_snow',
    precipitation:'months_ok_prcp' } as const;
  return new Set(station.rows.filter(r => r.period === 'year' && r.year >= first && (r[field[key]] ?? 0) > 0)
    .map(r => r.year));
}

// Use the same evidence and closed periods as each record, not the first
// row of an unrelated measure or an earlier station in a threaded history.
export function recordStarts(stations: Stations, metric: Metric, today: string, shared: boolean) {
  function years(station: Station) {
    return daily.some(d => d === metric) ? reportYears(station, metric as Daily)
      : new Set(bySeason(station.rows, metric as Season, today).keys());
  }
  function first(values: Set<number>) {
    if (!values.size) return null;
    const year = Math.min(...values);
    // Winter and snow seasons are indexed by the year in which they end.
    return metric === 'snow' || metric === 'winter' ? year - 1 : year;
  }
  const a = years(stations.a), b = years(stations.b);
  if (!shared) return { a: first(a), b: first(b) };
  const start = first(new Set([...a].filter(year => b.has(year))));
  return { a: start, b: start };
}

export function sharedYears(stations: Stations, key: Daily) {
  const a = reportYears(stations.a, key), b = reportYears(stations.b, key);
  return [...a].filter(y => b.has(y)).sort((x,y) => x - y);
}

export async function summary(api: string, station: string, signal: AbortSignal, snowOnly = false): Promise<Summary[]> {
  const query = new URLSearchParams({ station });
  if (snowOnly) query.set('period', 'snow_season');
  const res = await fetch(api + '/api/climate/summary?' + query, { signal });
  if (!res.ok) throw Error('Summary unavailable');
  const data = await res.json();
  if (data.station_id !== station || !Array.isArray(data.rows)) throw Error('Invalid climate history');
  return data.rows;
}

export async function loadSources(api: string, data: Comparison, signal: AbortSignal): Promise<Source> {
  let failed = false;
  const load = async (s: Side): Promise<Station> => {
    const id = data[s].history_station;
    const [history, availability] = await Promise.allSettled([
      summary(api, id, signal),
      fetch(api + '/api/stations/' + encodeURIComponent(id) + '/availability', { signal }).then(async res => {
        if (!res.ok) throw Error('Availability unavailable');
        const body = await res.json();
        if (body.station_id !== id) throw Error('Invalid station');
        return body.earliest_date ?? null;
      }),
    ]);
    if (history.status === 'rejected' || availability.status === 'rejected') failed = true;
    return { id, rows: history.status === 'fulfilled' ? history.value : [],
      firstDay: availability.status === 'fulfilled' ? availability.value : null };
  };
  const [a,b] = await Promise.all(sides.map(load));
  return { stations: { a,b }, failed, today: new Date().toISOString().slice(0,10) };
}

export async function dailyRecord(api: string, station: Station, metric: Daily, today: string,
  years: number[] | null, signal: AbortSignal): Promise<Extreme | null> {
  const { firstDay, id } = station;
  if (!firstDay || years?.length === 0) return null;
  async function ranked(start: string, end: string) {
    if (start > end) return [];
    const params = new URLSearchParams({ station: id, metric, start, end, period:'daily' });
    const res = await fetch(api + '/api/weather/top10?' + params, { signal });
    if (!res.ok) throw Error('Rankings unavailable');
    const body = await res.json();
    if (body.note) return [];
    if (body.station_id !== id || body.metric !== metric || !Array.isArray(body.items)) throw Error('Invalid rankings');
    return (body.items as (Item & {estimated?: unknown})[]).filter(item => official(item.value,item.estimated,metric));
  }
  const start = (year: number) => firstDay > year + '-01-01' ? firstDay : year + '-01-01';
  const end = (year: number) => today < year + '-12-31' ? today : year + '-12-31';
  const items = years ? await ranked(start(years[0]), end(years[years.length - 1])) : await ranked(firstDay, today);
  const choose = (list: Item[]) => extreme(metric, list.flatMap(item => {
    const year = Number(item.period_label.slice(-4));
    return !Number.isInteger(year) || (years && !years.includes(year)) ? [] : [{ value:item.value, date:item.period_label }];
  }));
  const best = choose(items);
  if (!years || best || items.length < 10) return best;
  // All ten ranked days fell in excluded years. Rank each uninterrupted
  // shared interval separately so an eleventh-place record is not lost.
  const candidates: Item[] = [];
  for (let i=0; i<years.length; i++) {
    const from = years[i];
    while (years[i+1] === years[i] + 1) i++;
    candidates.push(...await ranked(start(from), end(years[i])));
  }
  return choose(candidates);
}

export async function loadRecords(api: string, source: Source, shared: boolean, signal: AbortSignal) {
  const { stations, today } = source;
  const results = {} as Results;
  let failed = source.failed;
  for (const metric of seasons) results[metric] = seasonalRecords(stations, metric, today, shared);
  // Limit concurrent requests to one per city.
  for (const metric of daily) {
    signal.throwIfAborted();
    const years = shared ? sharedYears(stations, metric) : null;
    const [a,b] = await Promise.all(sides.map(async s => {
      try { return await dailyRecord(api, stations[s], metric, today, years, signal); }
      catch (error) {
        if (signal.aborted) throw error;
        failed = true;
        return null;
      }
    }));
    results[metric] = { a,b };
  }
  return { results, failed };
}
