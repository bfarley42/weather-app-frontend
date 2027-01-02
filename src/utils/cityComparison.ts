import type { ComparisonAvailability, SelectedStation, LocationSearchResult } from './locationSelection';

export type Place = ComparisonAvailability & { key: string; label: string };
type Station = Pick<SelectedStation, 'selected_location' | 'station_id'>;

export function placeKey(s: Station) {
  const loc = s.selected_location;
  if (loc?.kind === 'zipcode' && /^\d{5}$/.test(loc.id)) return 'zip:' + loc.id;
  if (loc?.kind === 'city' && /^-?\d+$/.test(loc.id)) return 'city:' + loc.id;
  return 'station:' + s.station_id;
}

export function placeFor(s: SelectedStation): Place {
  const place = { key: placeKey(s), label: s.selected_location?.label || s.name };
  return s.ready_to_compare === false ? { ...place, ready_to_compare: false,
    comparison_reason: s.comparison_reason, nearest_ready_city: s.nearest_ready_city } : place;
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
  link.searchParams.set('compareVersion', '2');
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
  source?: { kind: string; label?: string; station_id?: string | null; station_name?: string | null; distance_mi?: number | null } | null;
  yearly?: { year: number; value: number | null }[] | null;
  used_years?: number[];
  years_used: number; years_expected: number;
};
type Sun = {
  sunshine_est_pct: number; cloud_pct: number; station_id: string; days: number; months: string; source: string; note: string;
};
export const metrics = ['winter','summer','rain','snow'] as const;
type Element = { difference?: number | null; element: typeof metrics[number]; label: string; sentence: string | null; a: Reading; b: Reading };
export type Comparison = {
  legacyLink?: boolean;
  a: StationLabel; b: StationLabel; years: string; elements: Element[];
  sunshine?: { a: Sun | null; b: Sun | null };
};

export function climateValue(side?: Reading) {
  return side?.status === 'shown' && Number.isFinite(side.value) ? side.value : null;
}

export function headline(item?: Element) {
  return item?.difference !== null && climateValue(item?.a) != null && climateValue(item?.b) != null ? item?.sentence ?? null : null;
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

export function comparisonReason(city: ComparisonAvailability, name: string) {
  const reason = typeof city.comparison_reason === 'string' && city.comparison_reason.trim();
  return name + ' · ' + (reason || 'This place isn’t ready to compare yet.');
}

export function comparisonChoices(rows: LocationSearchResult[], exclude: string) {
  // Older servers do not send readiness. Never infer it from a station's status.
  if (!rows.some(r => typeof r.ready_to_compare === 'boolean')) return { results: rows };
  const ready = rows.filter(r => r.ready_to_compare === true);
  const blocked = rows[0]?.ready_to_compare === false ? rows[0] : undefined;
  if (!blocked) return { results: ready };
  const suggestion = blocked.nearest_ready_city;
  const nearest = suggestion && suggestion.result_type === 'city' && suggestion.ready_to_compare !== false &&
    suggestion.selected_location?.kind === 'city' && placeKey(suggestion) !== exclude &&
    !rows.some(r => r.ready_to_compare === false && placeKey(r) === placeKey(suggestion)) ? suggestion : null;
  const reason = comparisonReason(blocked, blocked.selected_location?.label || blocked.display_name);
  if (!nearest) return { results: ready, reason };
  const distance = nearest.distance_mi;
  const hint = 'Nearest ready city' + (distance != null ? ' · ' + Math.round(distance) + ' mi away' : '');
  return { results: uniquePlaces([nearest, ...ready], exclude), reason, hint };
}

export function nearbyReading(metric: typeof metrics[number], note: string) {
  // Summarize only the explicit alternate-station clause. Keep other notes intact.
  const source = note.match(/\bso this uses (.+?, [\d.]+ miles? away)\.?$/i);
  const label = { winter: 'Winter temperatures', summer: 'Summer temperatures', rain: 'Rain', snow: 'Snowfall' };
  return source ? label[metric] + ' measured at ' + source[1] + '.' : note;
}
