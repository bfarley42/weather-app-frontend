import { yearsIn, type Season } from './cityYears.ts';

type Note = { kind: string; text: string };
type Period = { years?: string | null; used_years?: number[]; estimated_years?: number[]; years_used: number; years_expected?: number; value: number | null; status: string; reason?: string; note?: string };
type Trend = { per_decade: number; first_year: number; last_year: number; start_value: number; end_value: number };
export type Values = {
  then: Period; now: Period; change: number | null; sentence: string | null;
  yearly: { year: number; estimated?: boolean; value: number | null }[];
  trend_since_1900?: Trend | null;
  trend?: Trend | null;
};
type Station = { name: string; station_id: string; distance_mi: number };
export type Measure = Values & {
  direction: 'warmer' | 'colder' | 'more' | 'less' | 'same' | null;
  then_off_trend_f?: number; now_off_trend_f?: number;
  element: Season; label: string; notes: Note[]; original?: (Values & { station?: Station; station_id?: string }) | null;
  station?: (Station & {
    role: 'history' | 'nearby' | 'joined' | 'noaa'; reason?: string | null;
    then_station?: Station & { shared_years: number } | null;
  }) | null;
  confidence?: { level: 'high' | 'medium' | 'low'; text: string } | null;
  basis: 'joined' | 'own' | 'no_claim' | 'noaa_corrected' | 'noaa_grid' | 'no_data';
};
export type Report = {
  then: string; now: string; elements: Measure[]; notes: Note[];
  place: { label: string; history_station: string; station_name: string };
};

export const NOAA_AREA = 'Estimated by NOAA for this area.';

// Raw validation reasons are for API clients, not report copy.
export function publicNote(text?: string | null) {
  return text && !/too few|\d+ needed|insufficient (?:data|years)|no_claim/i.test(text) ? text.replace(/(\d)\s+°F/g, '$1°F') : '';
}

export function stationLine(item: Measure, place: Report['place'],
  reason = publicNote(item.station?.reason || item.notes?.find(n => n.kind === 'other_station')?.text)) {
  const source = item.station;
  if (!source) return 'Measured at ' + place.station_name + ' (' + place.history_station + ').';
  if (source.role === 'noaa') return reason ? NOAA_AREA + ' ' + reason : NOAA_AREA;
  const describe = (s: Station) => s.name + ' (' + s.station_id + '), ' + s.distance_mi + ' mi away';
  if (!source.then_station && reason.includes(source.name) && /\d+ (?:miles?|mi) away/.test(reason)) {
    return reason.replace(source.name, source.name + ' (' + source.station_id + ')');
  }
  const line = source.then_station
    ? 'Then: ' + describe(source.then_station) + '. Now: ' + describe(source) + '.'
    : 'Measured at ' + describe(source) + '.';
  return reason ? line + ' ' + reason : line;
}

export function matchingOriginal(item: Measure) {
  const raw = item.original;
  if (!raw || item.basis !== 'noaa_corrected' || !comparable(raw)) return;
  // #93 nests the original under its own measure. Never compare a different year set.
  const id = raw.station?.station_id ?? raw.station_id;
  if (id && id !== item.station?.station_id) return;
  for (const key of ['then', 'now'] as const) {
    const a = item[key].used_years, b = raw[key].used_years;
    if (!a?.length || !b || a.length !== b.length || !a.every(y => b.includes(y))) return;
  }
  return raw;
}

export function coverageNote(p: Period, span: string) {
  if (!p.used_years?.length) return '';
  const used = new Set([...p.used_years, ...p.estimated_years ?? []]);
  const missing = yearsIn(span).filter(year => !used.has(year));
  if (!missing.length) return '';
  if (missing.length === 1) return missing[0] + ' is missing.';
  if (missing.length === 2) return missing.join(' and ') + ' are missing.';
  return 'Years used for ' + span + ': ' + Array.from(used).sort().join(', ') + '.';
}

export function estimateNote(notes: Note[], estimated: Set<number>) {
  const kinds = new Set(notes.map(n => n.kind));
  const missing = notes.filter(n => n.kind === 'missing_years');
  if (missing.length && missing.every(n => n.text?.includes(NOAA_AREA))) return 'Diamonds mark years estimated by NOAA for this area.';
  const nearby = kinds.has('missing_years');
  const corrected = kinds.has('carried');
  if (nearby && corrected) return 'Diamonds mark estimates from nearby stations or NOAA’s latest correction.';
  if (nearby) return 'Diamonds mark years estimated from nearby stations.';
  const source = notes.find(n => n.kind === 'carried' || n.kind === 'filled');
  if (corrected && !kinds.has('filled')) return 'Diamonds mark estimates using NOAA’s latest correction.';
  return publicNote(source?.text) || (estimated.size ? 'Diamonds mark estimated years.' : '');
}

export function estimatedYears(item: Measure) {
  return new Set([
    ...item.yearly.filter(p => p.estimated).map(p => p.year),
    ...item.then.estimated_years ?? [], ...item.now.estimated_years ?? [],
  ]);
}

export function contextLines(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+/);
  return { lead: sentences.slice(0, 3).join(' '), extra: sentences.slice(3).join(' ') };
}

function coverage(p: Period) {
  return p.years_expected && p.years_used > 0 && p.years_used < p.years_expected
    ? ' (based on ' + p.years_used + ' of ' + p.years_expected + ' years)' : '';
}

export function available(items: Measure[]) {
  return items.filter(m => comparable(m) || (m.basis !== 'no_data' && m.yearly.some(p => p.value != null)));
}

export function comparable(v: Values) {
  return v.change != null && v.then.status === 'shown' && v.now.status === 'shown'
    && v.then.value != null && v.now.value != null;
}

export function timeline(v: Values, full: boolean) {
  const numbers = new Map(v.yearly.filter(p => p.value != null).map(p => [p.year, p.value]));
  if (!numbers.size) return { years: [], values: [], trend: [], earlier: false };
  const first = Math.min(...numbers.keys());
  const last = Math.max(...numbers.keys());
  const start = full || last < 1900 ? first : Math.max(first, 1900);
  const years = Array.from({ length: last - start + 1 }, (_, i) => start + i);
  const values = years.map(y => numbers.get(y) ?? null);
  // Use the API fit for the selected window, leaving years outside its bounds empty.
  const fit = full ? v.trend : v.trend_since_1900;
  const trend = fit && fit.last_year > fit.first_year ? years.map(y =>
    y < fit.first_year || y > fit.last_year ? null :
      fit.start_value + (fit.end_value - fit.start_value) * (y - fit.first_year) / (fit.last_year - fit.first_year)
  ) : [];
  return { years, values, trend, earlier: first < 1900 && last >= 1900 };
}

export function thenLink(place: string, measure?: string, full = false, original = false) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('then-now', place);
  if (measure) url.searchParams.set('measure', measure);
  if (full) url.searchParams.set('full', '1');
  if (original) url.searchParams.set('original', '1');
  return url.href;
}

export const measureNames = { winter: 'Winter', summer: 'Summer', rain: 'Rain and melted snow', snow: 'Snowfall' };

export function periodLabel(p: Period, fallback: string) {
  return (p.years || fallback).replace(/(\d)-(\d)/, '$1–$2');
}

export function amount(metric: Season, n: number, compact = false) {
  return n.toFixed(1) + (metric === 'snow' || metric === 'rain' ? '″' : compact ? '°' : '°F');
}

function context(m: Measure, then: string, now: string, a: string, b: string) {
  const metric = m.element;
  const temp = metric === 'winter' || metric === 'summer';
  const noun = temp ? metric + 's' : metric === 'snow' ? 'seasons' : 'years';
  if (m.direction === 'same') {
    const [start, end = start] = b.split('–').map(Number);
    const recent = m.yearly.filter(p => p.year >= start && p.year <= end && p.value != null
      && (!m.now.used_years || m.now.used_years.includes(p.year))).map(p => p.value!);
    if (recent.length < 2) return '';
    const subject = recent.length === 10 ? 'The last ten ' + noun : 'The ' + recent.length + ' reported ' + noun;
    const range = amount(metric, Math.min(...recent)) + ' to ' + amount(metric, Math.max(...recent));
    return (metric === 'snow' && m.notes.some(n => n.kind === 'small_change') && Math.min(...recent) !== Math.max(...recent) ? 'Snow swings a lot from year to year. ' : '')
      + subject + ' ranged from ' + range + '.';
  }
  const clauses: string[] = [];
  let effect = 0;
  for (const [i, period] of [then, now].entries()) {
    const delta = i ? m.now_off_trend_f : m.then_off_trend_f;
    const span = i ? b : a;
    if (!temp || !delta || !m.notes.some(n => n.kind === 'off_trend' &&
        [period, span].some(label => n.text.replaceAll('-', '–').includes(label.replaceAll('-', '–'))))) continue;
    const subject = i && m.now.years_used === 10 ? 'the last ten ' + noun + ' were' : span + ' was';
    clauses.push(subject + ' unusually ' + (delta < 0 ? 'cold' : 'warm'));
    effect += i ? delta : -delta;
  }
  const details = [];
  if (clauses.length) {
    const timing = effect * m.change! > 0 ? 'Part of that is timing: ' : '';
    const sentence = timing + clauses.join(', and ');
    details.push(sentence[0].toUpperCase() + sentence.slice(1) + '.');
  }
  const fit = m.trend_since_1900;
  if (fit) {
    const rate = fit.per_decade;
    const direction = temp ? (rate > 0 ? 'warmer' : 'colder') : (rate > 0 ? 'more' : 'less');
    const since = temp ? '' : ' since ' + fit.first_year;
    const size = Math.abs(rate) < 0.05 ? 'less than ' + amount(metric, 0.1) : 'about ' + amount(metric, Math.abs(rate));
    details.push('The long-term trend is ' + (rate ? size + ' ' + direction + ' each decade' : 'flat') + since + '.');
  }
  return details.join(' ');
}

export function summary(m: Measure, data: Report) {
  const metric = m.element;
  const temp = metric === 'winter' || metric === 'summer';
  const name = measureNames[metric];
  const city = data.place.label.split(',')[0];
  const then = periodLabel(m.then, data.then);
  const now = periodLabel(m.now, data.now);
  const nearby = publicNote(m.notes.find(n => n.kind === 'nearby' || n.kind === 'nearby_disagree')?.text);
  if (!comparable(m) || m.basis === 'no_claim') {
    return { headline: m.label + ' in ' + city, explanation: publicNote(m.notes.find(n => n.kind === 'station_moved')?.text)
      || 'There aren’t enough readings to compare these periods.', context: nearby };
  }
  const direction = m.direction;
  const change = Math.abs(m.change!);
  const subject = temp ? name + 's are' : name + (metric === 'snow' ? ' is' : ' are');
  const interval = metric === 'snow' ? ' a season' : ' a year';
  const headline = direction === 'same' ? subject + ' about the same'
    : !direction ? name + ' in ' + city
    : temp ? subject + ' about ' + amount(metric, change) + ' ' + direction
    : 'About ' + change.toFixed(1) + ' ' + (direction === 'less' ? 'fewer' : direction) + ' inches of ' + name.toLowerCase() + interval;
  // Keep the API's rounded rain change out of the headline.
  const percent = metric === 'rain' && m.sentence?.match(/\(([+−-]?\d+(?:\.\d+)?)\s*%\)/)?.[1];
  const explanation = city + (temp ? '’s ' + metric + 's' : '') + ' averaged ' +
    amount(metric, m.then.value!) + (temp ? '' : interval) + ' in ' + then + coverage(m.then) + ' and ' +
    amount(metric, m.now.value!) + ' in ' + now + coverage(m.now) + (percent ? ' (' + percent + '%)' : '') + '.';
  return { headline, explanation, context: [nearby, context(m, data.then, data.now, then, now)].filter(Boolean).join(' ') };
}
