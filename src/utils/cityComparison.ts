import type { SelectedStation, LocationSearchResult } from './locationSelection';

export type Place = { key: string; label: string };
type Station = Pick<SelectedStation, 'selected_location' | 'station_id'>;

export function placeKey(s: Station) {
  const loc = s.selected_location;
  if (loc?.kind === 'zipcode' && /^\d{5}$/.test(loc.id)) return 'zip:' + loc.id;
  if (loc?.kind === 'city' && /^\d+$/.test(loc.id)) return 'city:' + loc.id;
  return 'station:' + s.station_id;
}

export function placeFor(s: SelectedStation): Place {
  return { key: placeKey(s), label: s.selected_location?.label || s.name };
}

export function uniquePlaces<T extends LocationSearchResult>(items: T[], exclude: string) {
  const seen = new Set([exclude]);
  return items.filter(item => {
    const key = placeKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function comparisonLink(url: string, a: string, b: string) {
  const link = new URL(url);
  link.searchParams.set('compare', '1');
  for (const [name, key] of [['a', a], ['b', b]]) {
    if (key) link.searchParams.set(name, key);
    else link.searchParams.delete(name);
  }
  return link.href;
}

export function monthRange(value?: string) {
  const months = value?.split('..');
  if (!months || months.length !== 2 || !months.every(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))) return '';
  const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return months.map(m => formatter.format(new Date(m + '-01T00:00Z'))).join(' – ');
}

type StationLabel = { label: string; station_name: string; history_station: string; place: string };
type Reading = {
  value: number | null; status: string; high?: number; low?: number; reason?: string; note?: string;
  years_used: number; years_expected: number;
};
type Sun = {
  sunshine_est_pct: number; cloud_pct: number; station_id: string; days: number; months: string; source: string; note: string;
};
export const metrics = ['winter','summer','rain','snow'] as const;
type Element = { element: typeof metrics[number]; label: string; sentence: string | null; a: Reading; b: Reading };
export type Comparison = {
  a: StationLabel; b: StationLabel; years: string; elements: Element[];
  sunshine?: { a: Sun | null; b: Sun | null };
};

export function climateValue(side?: Reading) {
  return side?.status === 'shown' && Number.isFinite(side.value) ? side.value : null;
}

export function headline(item?: Element) {
  return climateValue(item?.a) != null && climateValue(item?.b) != null ? item?.sentence ?? null : null;
}

export function sunshineValue(side?: Sun | null) {
  const n = side?.sunshine_est_pct;
  return n != null && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

export function climateText(metric: typeof metrics[number], value: number) {
  if (metric === 'winter' || metric === 'summer') return value.toFixed(1) + '°F';
  return value.toFixed(metric === 'rain' ? 2 : 1) + '″';
}

export async function loadComparison(api: string, a: string, b: string, signal: AbortSignal): Promise<Comparison> {
  const response = await fetch(api + '/api/climate/compare?' + new URLSearchParams({ a, b }), { signal });
  if (response.status === 404) throw Error("We don't have climate data for one of these places.");
  if (response.status === 503) throw Error('Climate comparisons are being updated. Try again later.');
  if (response.status === 422) {
    console.error('Invalid comparison parameters', a, b);
    throw Error('Something went wrong.');
  }
  if (!response.ok) throw Error("Couldn't load the comparison.");
  const data = await response.json();
  if (!data?.a?.label || !data?.b?.label || !Array.isArray(data.elements)) throw Error("Couldn't load the comparison.");
  return data;
}
