import type { Season } from './cityYears';

type Note = { kind: string; text: string };
type Period = { value: number | null; status: string; reason?: string; note?: string };
type Trend = { first_year: number; last_year: number; start_value: number; end_value: number };
export type Values = {
  then: Period; now: Period; change: number | null; sentence: string | null;
  yearly: { year: number; value: number | null }[];
  trend?: Trend | null;
};
export type Measure = Values & {
  element: Season; label: string; notes: Note[]; original?: Values;
  basis: 'own' | 'no_claim' | 'noaa_corrected';
};
export type Report = {
  then: string; now: string; elements: Measure[]; notes: Note[];
  place: { label: string; history_station: string; station_name: string };
};

export function available(items: Measure[]) {
  return items.filter(m => m.yearly.some(p => p.value != null));
}

export function comparable(v: Values) {
  return v.change != null && v.then.status === 'shown' && v.now.status === 'shown'
    && v.then.value != null && v.now.value != null;
}

export function timeline(v: Values, full: boolean) {
  const numbers = new Map(v.yearly.map(p => [p.year, p.value]));
  const first = Math.min(...numbers.keys());
  const last = Math.max(...numbers.keys());
  const start = full || last < 1900 ? first : 1900;
  const years = Array.from({ length: last - start + 1 }, (_, i) => start + i);
  const values = years.map(y => numbers.get(y) ?? null);
  // Clip the API's fit to the viewport without fitting a new trend to partial data.
  const fit = v.trend;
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
