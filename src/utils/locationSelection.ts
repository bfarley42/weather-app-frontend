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

export interface SelectedStation {
  now_station?: NowStation | null;
  station_id: string;
  name: string;
  state: string;
  lat: number;
  lon: number;
  selected_location?: SelectedLocation | null;
}

export interface LocationSearchResult {
  result_type: 'city' | 'zipcode' | 'station';
  display_name: string;
  station_id: string;
  station_name: string | null;
  state: string | null;
  lat: number;
  lon: number;
  selected_location?: SelectedLocation | null;
  now_station?: NowStation | null;
}

export function selectSearchResult(result: LocationSearchResult): SelectedStation {
  return {
    station_id: result.station_id, name: result.station_name || result.station_id,
    state: result.state || '', lat: result.lat, lon: result.lon,
    now_station: result.result_type === 'station' ? null : result.now_station ?? null,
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
