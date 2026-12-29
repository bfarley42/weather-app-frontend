import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../config';
import { stationCaption, type SelectedStation } from '../utils/locationSelection';
import './WeatherSources.css';

type Props = {
  original: SelectedStation;
  selected: SelectedStation;
  onChoose: (station: SelectedStation) => void;
  dark: boolean;
};

export default function WeatherSources({ original, selected, onChoose, dark }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [stations, setStations] = useState<SelectedStation[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lat = original.selected_location?.lat ?? original.lat;
  const lon = original.selected_location?.lon ?? original.lon;
  const automatic = !!original.place && original === selected;
  const now = selected.now_station;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams({ lat: String(lat), lon: String(lon), limit: '20' });
    fetch(API_URL + '/api/stations/nearby?' + params, { signal })
      .then(response => {
        if (!response.ok) throw Error('Nearby stations unavailable');
        return response.json();
      })
      .then((rows: SelectedStation[]) => {
        if (!signal.aborted) setStations(rows);
      })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open, lat, lon, attempt]);

  function choose(station: SelectedStation) {
    dialog.current?.close();
    onChoose(station);
  }

  return <>
    <button className="sources-open" type="button" aria-haspopup="dialog" onClick={() => {
      setFailed(false);
      setOpen(true);
      dialog.current?.showModal();
    }}>Weather sources</button>
    <dialog ref={dialog} className={'weather-sources' + (dark ? ' dark' : '')}
      aria-labelledby="sources-title" onClose={() => setOpen(false)}>
      <button type="button" className="sources-close" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
      <h2 id="sources-title">Weather sources</h2>
      <dl>
        <dt>Current weather</dt>
        <dd>{now ? stationCaption(now.station_id, now.name) : stationCaption(selected.station_id, selected.name)}</dd>
        <dt>History and records</dt>
        <dd>{stationCaption(selected.station_id, selected.name)}</dd>
      </dl>
      {original.place && <button type="button" aria-pressed={automatic} onClick={() => choose(original)}>
        Automatic · {original.place.label}
      </button>}
      <h3>Choose a station</h3>
      {failed ? <p role="alert">Nearby stations unavailable. <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</button></p>
        : !stations ? <p role="status">Loading nearby stations…</p>
        : !stations.length ? <p>No nearby stations found.</p>
        : stations.map(row => <button key={row.station_id} type="button"
          aria-pressed={!automatic && selected.station_id === row.station_id}
          onClick={() => choose(row)}>{stationCaption(row.station_id, row.name)}</button>)}
    </dialog>
  </>;
}
