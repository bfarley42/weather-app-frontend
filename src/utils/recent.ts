import { stationCaption, type NowStation } from './locationSelection.ts';

type Source = NowStation & { day?: 'observer_24h' | 'midnight'; method?: string; confidence?: string };
type Status = 'measured' | 'nearby' | 'estimated' | 'not_reported' | 'almost_never_snows';
type Field<T = number> = {
  value: T | null;
  status: Status;
  source: Source | null;
  percent?: number | null;
  coverage?: string;
  trace?: boolean;
  unverified?: boolean;
  from_hourly?: boolean;
  sky_code?: string | null;
  wx_code?: string | null;
};
export type Observation = {
  temp_f: number; feels_like_f: number | null; wind_mph: number | null; wind_direction_deg: number | null;
  dewpoint_f: number | null; humidity_pct: number | null; visibility_mi: number | null; wind_gust_mph: number | null;
  condition: string | null; wx_code: string | null; sky_code: string | null; observed_at: string;
};
export type RecentDay = {
  date: string;
  estimates?: import('./estimates').Estimated | null;
  now?: Field<Observation>;
  high_so_far_f?: Field;
  low_so_far_f?: Field;
  precip_so_far_in?: Field;
  high_f?: Field;
  low_f?: Field;
  precip_in?: Field;
  snow_in?: Field;
  humidity_pct?: Field;
  condition?: Field<string>;
  wind_mph?: Field;
  sunshine?: Field;
};
export type Recent = { timezone?: string; local_date: string; today: RecentDay; days: RecentDay[] };

export function sourceName(source: NowStation) {
  const caption = stationCaption(source.station_id, source.name).replace(/ \([^()]+\)$/, '')
    .replace(/\bAfb\b/g, 'AFB');
  const name = /\b(AP|AIRPORT)$/i.test(source.name ?? '') && !/airport$/i.test(caption)
    ? caption + ' Airport' : caption;
  return name + (source.distance_mi == null ? '' : ', ' + source.distance_mi + ' mi');
}

export function reading<T>(field?: Field<T>): T | null {
  if (!field || !['nearby','measured','estimated'].includes(field.status)) return null;
  return field.value ?? null;
}

export function displayField(field: Field<number | string>, unit: string) {
  if (field.status === 'almost_never_snows') return 'Almost never snows';
  const value = reading(field);
  if (field.trace && field.status !== 'not_reported') return 'Trace';
  if (value == null) return 'Not reported';
  if (unit === ' mph' && value === 0) return 'Calm';
  const label = typeof value === 'string' ? value :
    (unit === '″' ? value.toFixed(2) : unit === ' h' ? value.toFixed(1) : Math.round(value)) + unit;
  return label + (field.status === 'estimated' ? ' est.' : '');
}

export function sunshineDetail(field?: RecentDay['sunshine']) {
  if (field?.coverage === 'partial') return 'Partial coverage';
  return field && reading(field) != null && field.percent != null ? Math.round(field.percent) + '%' : '';
}

export function dayFields(day: RecentDay) {
  const fields: [string, Field<number | string> | undefined, string][] = [
    ['Rain', day.precip_so_far_in ?? day.precip_in, '″'],
    ['High', day.high_so_far_f ?? day.high_f, '°'],
    ['Low', day.low_so_far_f ?? day.low_f, '°'],
    ['Snow', day.snow_in, '″'],
    ['Humidity', day.humidity_pct, '%'],
    ['Wind', day.wind_mph, ' mph'],
    ['Daytime conditions', day.condition, ''],
    ['Sunshine', day.sunshine, ' h'],
  ];
  return fields.flatMap(([label, field, unit]) => field?.status ? [{
    label, value: displayField(field, unit), field,
  }] : []);
}

export function nearbyNote(day: RecentDay, creditedStation?: string) {
  const borrowed = dayFields(day).filter(({field}) => field.status === 'nearby' && field.source && field.source.station_id !== creditedStation);
  const source = borrowed[0]?.field.source;
  if (!source) return null;
  const range = borrowed[0].label === 'High' && borrowed[1]?.label === 'Low' &&
    borrowed[1].field.source?.station_id === source.station_id;
  return (range ? 'High and low' : borrowed[0].label) + ' from ' + sourceName(source);
}

// One request per place per ten minutes, including disabled responses. A failed dashboard request can retry.
const requests = new Map<string, { expires: number; data: Promise<Recent | null> }>();
export function loadRecent(api: string, place: string, signal?: AbortSignal) {
  const key = api + '/api/combined/recent?' + new URLSearchParams({ place, days: '6' });
  const now = Date.now();
  for (const [k, entry] of requests) if (entry.expires <= now) requests.delete(k);
  const cached = requests.get(key);
  if (cached) return cached.data;
  const data = fetch(key, { signal }).then(async response => {
    if (signal && !response.ok && response.status !== 404) throw Error('Nearby readings unavailable');
    if (!response.ok) return null;
    const result = await response.json();
    if (!result?.today?.date || result.local_date !== result.today.date || !Array.isArray(result.days)) return null;
    return result as Recent;
  }).catch(error => {
    if (!signal) return null;
    if (requests.get(key)?.data === data) requests.delete(key);
    throw error;
  });
  signal?.addEventListener('abort', () => {
    if (requests.get(key)?.data === data) requests.delete(key);
  }, { once: true });
  requests.set(key, { expires: now + 600000, data });
  return data;
}
