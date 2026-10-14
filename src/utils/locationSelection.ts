export interface SelectedLocation {
  kind: 'city' | 'zipcode';
  id: string;
  label: string;
  lat: number | null;
  lon: number | null;
}

export interface SelectedStation {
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
}

export function selectSearchResult(result: LocationSearchResult): SelectedStation {
  return {
    station_id: result.station_id, name: result.station_name || result.station_id,
    state: result.state || '', lat: result.lat, lon: result.lon,
    // Old servers may omit location coordinates; never substitute station coordinates.
    selected_location: result.result_type === 'station' ? null : result.selected_location || {
      kind: result.result_type, id: result.display_name, label: result.display_name,
      lat: null, lon: null,
    },
  };
}
