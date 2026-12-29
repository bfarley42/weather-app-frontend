import { useEffect, useState } from 'react';
import StationSummaryCard from './StationSummaryCard';
import { API_URL } from '../config';
import { placeKey } from '../utils/cityComparison';
import type { Sources } from './StationSummaryCard';
import type { SelectedStation } from '../utils/locationSelection';
import { locationFeatureEnabled, resolutionKey, resolveLocation, type LocationResolution } from '../utils/locationResolution';

export default function LocationWeatherCard({ station, darkMode, sources }: { sources: Sources; station: SelectedStation; darkMode: boolean }) {
  const active = locationFeatureEnabled(import.meta.env.DEV, import.meta.env.VITE_LOCATION_RESOLVER_ENABLED) && !!station.selected_location;
  const [selection, setSelection] = useState<LocationResolution | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const location = station.selected_location;
  useEffect(() => {
    if (!active || !location) return;
    const controller = new AbortController();
    setSelection(null); setError(null);
    resolveLocation(API_URL, location, controller.signal).then(value => {
      if (!controller.signal.aborted) setSelection(value);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to select local weather');
    });
    return () => controller.abort();
  }, [active, location, attempt]);
  if (!active) return <StationSummaryCard stationId={station.station_id} stationName={station.name} place={station.place} darkMode={darkMode}
    recentKey={placeKey(station)} sources={sources} nowStation={station.now_station} />;
  if (error) return <div className="station-day-placeholder" role="alert"><p>{error}</p>
    <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button></div>;
  if (!selection || !location || resolutionKey(selection.location) !== resolutionKey(location))
    return <div className="station-day-placeholder" role="status">Selecting local weather…</div>;
  // A missing primary is not silently promoted to fresh weather. Retain the existing station view with a material warning.
  const current = selection.current_station;
  const calendar = selection.calendar_station || current;
  return <>
    {!current && <p className="station-day-placeholder" role="status">Recent local weather observations are limited.</p>}
    <StationSummaryCard stationId={current?.station_id || station.station_id}
      historicalStationId={calendar?.station_id || station.station_id}
      publishedStationId={selection.published_baseline_station?.station_id || calendar?.station_id || station.station_id}
      stationName={current?.name || (current ? current.station_id : station.name)}
      place={{ ...station.place, label: selection.location.label, stationId: station.station_id }} darkMode={darkMode} locationCalendarView />
  </>;
}
