export interface SelectedLocation {
  kind: 'city' | 'zipcode';
  id: string;
  label: string;
  lat: number | null;
  lon: number | null;
}

// A nearby live ASOS station that supplies "now" (current conditions, last 24 hours, hourly
// history) when the place's own station has no recent hourly data, e.g. DeKalb's COOP
// observer -> KDKB. Daily history, normals, records and snowfall stay on the place's station.
export interface NowStation {
  station_id: string;
  name: string | null;
  distance_mi: number | null;
}

// Provisional city search fields. Only City vs. City acts on them.
export interface ComparisonAvailability {
  ready_to_compare?: boolean;
  comparison_reason?: string;
  nearest_ready_city?: LocationSearchResult | null;
}

export interface SelectedStation extends ComparisonAvailability {
  place?: Place;
  now_station?: NowStation | null;
  history_only?: boolean | null;
  complete_station?: NowStation | null;
  station_id: string;
  name: string;
  state: string;
  lat: number;
  lon: number;
  selected_location?: SelectedLocation | null;
}

export interface LocationSearchResult extends ComparisonAvailability {
  distance_mi?: number | null;
  result_type: 'city' | 'zipcode' | 'station';
  display_name: string;
  station_id: string;
  station_name: string | null;
  state: string | null;
  lat: number;
  lon: number;
  selected_location?: SelectedLocation | null;
  now_station?: NowStation | null;
  history_only?: boolean | null;
  complete_station?: NowStation | null;
}

export function selectSearchResult(result: LocationSearchResult, nearby = false): SelectedStation {
  const label = nearby ? result.selected_location?.label || 'My location'
    : result.result_type === 'station' ? null : result.selected_location?.label || result.display_name;
  return {
    ...(label && { place: { label, stationId: result.station_id, distanceMi: result.distance_mi } }),
    station_id: result.station_id, name: result.station_name || result.station_id,
    state: result.state || '', lat: result.lat, lon: result.lon,
    ...(typeof result.ready_to_compare === 'boolean' && {
      ready_to_compare: result.ready_to_compare,
      comparison_reason: result.comparison_reason,
      nearest_ready_city: result.nearest_ready_city,
    }),
    now_station: result.now_station ?? null,
    history_only: result.history_only,
    complete_station: result.complete_station,
    // Old servers may omit location coordinates; never substitute station coordinates.
    selected_location: result.result_type === 'station' ? null : result.selected_location || {
      kind: result.result_type, id: result.display_name, label: result.display_name,
      lat: null, lon: null,
    },
  };
}

/** The station whose hourly data feeds Today: the "now" station when there is one; past days never. */
export function hourlyStationId(stationId: string, nowStation: NowStation | null | undefined, historical: boolean): string {
  return !historical && nowStation?.station_id ? nowStation.station_id : stationId;
}

/** current-summary URL: hourly parts from the now station, daily history and normals from the station. */
export function currentSummaryPath(stationId: string, hourlyId: string): string {
  const base = `/api/stations/${encodeURIComponent(stationId)}/current-summary`;
  return hourlyId && hourlyId !== stationId ? `${base}?now_station=${encodeURIComponent(hourlyId)}` : base;
}

/** "Now: De Kalb Taylor Municipal AP (KDKB) · 3.5 mi" */
export function nowStationLabel(nowStation: NowStation | null | undefined): string | null {
  if (!nowStation?.station_id) return null;
  const name = (nowStation.name || '').toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase())
    .replace(/\b(Ap|Afb|Nas|Muni)\b/g, w => (w === 'Muni' ? w : w.toUpperCase()));
  const where = name ? `${name} (${nowStation.station_id})` : nowStation.station_id;
  return nowStation.distance_mi != null ? `Now: ${where} · ${nowStation.distance_mi.toFixed(1)} mi` : `Now: ${where}`;
}

export interface Place {
  label: string;
  stationId: string;
  distanceMi?: number | null;
}

// Keep place identity separate from the station that supplies a particular view.
export function stationCaption(id: string, rawName?: string | null) {
  const raw = rawName?.trim() ?? '';
  if (!raw || raw.toUpperCase() === id.toUpperCase()) return id;
  const name = raw === raw.toUpperCase()
    ? raw.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())
      .replace(/\b(Afb|Nas|Nws|Coop|Wfo|Mcas)\b/g, code => code.toUpperCase())
      .replace(/\bInt'L\b/g, 'International')
    : raw;
  const short = name.replace(/\s+(National Airport|International Airport|Intl Ap|Municipal Airport|Municipal Ap|Airport|Ap)$/i, '');
  return short + ' (' + id + ')';
}

export function placeSource(place: Place, id: string, name: string | null | undefined,
  live: NowStation | null | undefined, history: boolean) {
  const label = stationCaption(id, name);
  if (history) return 'History from ' + label;
  const distance = live?.station_id === id ? live.distance_mi
    : place.stationId === id ? place.distanceMi : null;
  const miles = distance != null && Number.isFinite(distance) && distance >= 0
    ? ' · ' + Number(distance.toFixed(1)) + ' mi' : '';
  return 'Observed at ' + label + miles;
}

// Keep IDs in the source picker and use names in weather-page credits.
export function stationCredit(label: string | null | undefined, id: string) {
  if (!label || !id) return label;
  const named = label.replace(' (' + id + ')', '');
  return named === label ? named.replace(id, 'the local station') : named;
}
