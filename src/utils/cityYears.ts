import { climateValue, headline, type Comparison } from './cityComparison.ts';

export const seasons = ['winter', 'summer', 'snow', 'rain'] as const;
export type Season = typeof seasons[number];
export const period = { winter: 'winter', summer: 'summer', rain: 'year', snow: 'snow_season' };
export const labels = { winter: 'Winter', summer: 'Summer', rain: 'Rain and melted snow', snow: 'Snow', sun: 'Sunshine' };
export const sides = ['a','b'] as const;
export type Side = typeof sides[number];
export type Row = {
  year: number; period: string; months_ok_temp: number; months_expected: number;
  mean_temp_f: number | null; prcp_in: number | null; snow_in: number | null;
};
export type Series = (number | null)[];
export type Pair = Record<Side, Series>;
export type History = Record<Season, Pair>;

export function yearsIn(window: string) {
  const [from, to] = window.split(/[–-]/).map(Number);
  if (!Number.isInteger(from) || !Number.isInteger(to) || to < from || to - from > 150) return [];
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export function yearLabel(year: number, season: Season) {
  return season === 'winter' || season === 'snow' ? (year - 1) + '–' + String(year).slice(-2) : String(year);
}

export function yearlyValues(rows: Row[], years: number[], season: Season): Series {
  const byYear = new Map(rows.filter(r => r.period === period[season]).map(r => [r.year, r]));
  return years.map(year => {
    const r = byYear.get(year);
    if (!r) return null;
    const value = season === 'rain' ? r.prcp_in : season === 'snow' ? r.snow_in :
      r.months_expected > 0 && r.months_ok_temp === r.months_expected ? r.mean_temp_f : null;
    return Number.isFinite(value) ? value : null;
  });
}

// Older comparisons name a borrowed station in prose. Require an unambiguous
// exact match and never show another station when the lookup fails.
export async function seriesStation(api: string, home: string, reading: Comparison['elements'][number]['a'], signal: AbortSignal) {
  if (reading.source) return reading.source.station_id || (reading.source.kind === 'own' ? home : null);
  const name = reading.note?.match(/so this uses (.+?), [\d.]+ miles? away/i)?.[1];
  if (!name) return home;
  const response = await fetch(api + '/api/stations/search?' + new URLSearchParams({ q:name, limit:'50' }), { signal });
  if (!response.ok) throw Error('Station lookup unavailable');
  const rows: {station_id:string; station_name:string}[] = await response.json();
  const matches = new Set(rows.filter(r => r.station_name?.trim().toLowerCase() === name.trim().toLowerCase()).map(r => r.station_id));
  return matches.size === 1 ? [...matches][0] : null;
}

export async function getHistory(api: string, data: Comparison, years: number[], signal: AbortSignal) {
  let failed = false;
  const axes = {} as Record<Season, number[]>;
  async function load(s: Side, metric: Season) {
    const years = axes[metric];
    const reading = data.elements.find(e => e.element === metric)?.[s];
    if (!reading || !years.length || climateValue(reading) == null) return years.map(() => null);
    if (Array.isArray(reading.yearly)) {
      const values = new Map(reading.yearly.map(r => [r.year, r.value]));
      return years.map(y => values.get(y) ?? null);
    }
    try {
      const station = await seriesStation(api, data[s].history_station, reading, signal);
      if (!station) return years.map(() => null);
      const query = new URLSearchParams({ station, from: String(years[0]), to: String(years.at(-1)), period: period[metric] });
      const res = await fetch(api + '/api/climate/summary?' + query, { signal });
      if (!res.ok) throw Error('Summary request failed');
      const body = await res.json();
      if (body.station_id !== station || !Array.isArray(body.rows)) throw Error('Invalid station history');
      return yearlyValues(body.rows, years, metric).map((value, i) =>
        reading.used_years?.length && !reading.used_years.includes(years[i]) ? null : value);
    } catch (error) {
      if (signal.aborted) throw error;
      failed = true;
      return years.map(() => null);
    }
  }
  const entries = await Promise.all(seasons.map(async metric => {
    const item = data.elements.find(e => e.element === metric);
    const supplied = sides.flatMap(s => item?.[s].yearly?.map(r => r.year) ?? []);
    const range = item && sides.every(s => Array.isArray(item[s].yearly)) && supplied.length ? supplied : [...years, ...supplied];
    const start = Math.min(...range);
    axes[metric] = Array.from({ length: Math.max(...range) - start + 1 }, (_, i) => start + i);
    const [a,b] = await Promise.all(sides.map(s => load(s, metric)));
    return [metric, { a, b }] as const;
  }));
  return { axes, series: Object.fromEntries(entries) as History, failed };
}

export function score({ a, b }: Pair) {
  const counts = { a: 0, b: 0, tied: 0, total: 0 };
  a.forEach((v,i) => {
    const other = b[i];
    if (v == null || other == null) return;
    counts.total++;
    counts[v > other ? 'a' : v < other ? 'b' : 'tied']++;
  });
  return counts;
}

export function scoreTitle(metric: Season, pair: Pair, names: Record<Side,string>) {
  const n = score(pair);
  if (!n.total) return labels[metric] + ' by year';
  const unit = { winter: 'winters', summer: 'summers', rain: 'years', snow: 'seasons' }[metric];
  if (n.a === n.b) return n.a ? 'Each city came out higher ' + n.a + ' times' : 'Tied every year';
  const side = n.a > n.b ? 'a' : 'b';
  const word = { winter: 'Milder', summer: 'Warmer', snow: 'Snowier', rain: 'Wetter' }[metric];
  const count = n[side] === n.total ? 'all ' + n.total : n[side] + ' of ' + n.total;
  return word + ' in ' + names[side] + ' ' + count + ' ' + (n.total === 1 ? unit.slice(0,-1) : unit);
}

export function story(data: Comparison, names: Record<Side,string>) {
  const item = (id: Season) => data.elements.find(e => e.element === id);
  const winter = item('winter'), snow = item('snow');
  const cold = headline(winter), flakes = headline(snow);
  const extra = [headline(item('summer')), headline(item('rain'))].filter(Boolean);
  if (!cold || !winter) return { title: flakes || extra.shift() || 'Climate comparison', sentence: extra[0] };
  if (cold.includes('about the same')) return { title: cold, sentence: flakes || extra[0] };
  const mild = winter.a.value! > winter.b.value!;
  let title = names.a + ' has ' + (mild ? 'milder' : 'colder') + ' winters';
  if (snow && flakes && !flakes.includes('about the same') && !snow.a.note && !snow.b.note) {
    const more = snow.a.value! > snow.b.value!;
    title = names.a + ' is ' + (mild ? 'milder' : 'colder') + (more === mild ? ' but ' : ' and ') + (more ? 'snowier' : 'less snowy');
  }
  // Retain the server's rounding and tie language while removing repeated names.
  const first = cold.replace('Winters in ' + names.a + ' are ', 'Its winters are ')
    .replace('than in ' + names.b + '.', 'than those in ' + names.b + '.').replace(' °F', '°F');
  let second = flakes || extra[0];
  if (!second) return { title, sentence: first };
  if (second.startsWith(names.a + ' gets '))
    second = 'it' + second.slice(names.a.length).replace(' than ' + names.b + '.', '.');
  else if (second.startsWith('Summers ') && second.includes('about the same'))
    second = 'their summers are about the same.';
  else if (second.startsWith('Summers ') || second.startsWith('It '))
    second = second[0].toLowerCase() + second.slice(1);
  return { title, sentence: first.replace(/\.$/, '') + ', and ' + second.replaceAll(' °F', '°F') };
}
