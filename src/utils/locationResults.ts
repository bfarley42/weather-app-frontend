import { uniquePlaces } from './cityComparison.ts';
import type { LocationSearchResult } from './locationSelection';

export function locationResults(rows: LocationSearchResult[], query: string, exclude = '') {
  const code = query.trim().toUpperCase();
  // Keep the API's first mapping, including its separate current station.
  return uniquePlaces(rows.filter(row => row.result_type !== 'station' ||
    row.station_id === code || (/^[A-Z]{3}$/.test(code) && row.station_id === 'K' + code)), exclude);
}

export function locationLabel(row: LocationSearchResult) {
  if (row.result_type === 'station') {
    const name = row.station_name ? row.station_name + ' (' + row.station_id + ')' : row.station_id;
    return name + (row.history_only ? ' · history only' : '');
  }
  return row.selected_location?.label || row.display_name.split('—')[0].trim();
}
