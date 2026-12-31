import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../config';
import { stationCaption, type SelectedStation } from '../utils/locationSelection';
import { dayFields, sourceName, type RecentDay } from '../utils/recent';
import type { NowStation } from '../utils/locationSelection';
import './WeatherSources.css';

type Props = {
  day?: RecentDay;
  current?: NowStation | null;
  original: SelectedStation;
  selected: SelectedStation;
  onChoose: (station: SelectedStation) => void;
  dark: boolean;
};

function DaySources({ day }: { day: RecentDay }) {
  const groups = new Map<string, ReturnType<typeof dayFields>>();
  for (const item of dayFields(day)) {
    const id = item.field.source?.station_id ?? '';
    const group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
  }
  return <section className="day-sources">
    <h3>Readings · {day.date}</h3>
    {day.estimates && <dl>{Object.entries(day.estimates).map(([field, info]) => info &&
      <div key={field}><dt>{field}</dt><dd>{info.text}</dd></div>)}</dl>}
    {[...groups].map(([id, rows]) => {
      const source = rows[0].field.source;
      return <div key={id}>
        {source && <>
          <strong>{sourceName(source)} ({id})</strong>
          {source.day === 'observer_24h' && <small>24 hours to the morning reading</small>}
          {source.day === 'midnight' && <small>Midnight to midnight standard time</small>}
        </>}
        <dl>{rows.map(({ label, value, field }) => <div key={label}>
          <dt>{label}</dt>
          <dd>{value}{field.unverified && ' · unverified'}
            {field.from_hourly && ' · from hourly readings'}
            {field.source?.method && ' · ' + field.source.method}
            {field.source?.confidence && ' · ' + field.source.confidence}
          </dd>
        </div>)}</dl>
      </div>;
    })}
  </section>;
}

export default function WeatherSources({ day, current, original, selected, onChoose, dark }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [stations, setStations] = useState<SelectedStation[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lat = original.selected_location?.lat ?? original.lat;
  const lon = original.selected_location?.lon ?? original.lon;
  const automatic = !!original.place && original === selected;
  const now = current ?? selected.now_station;
  const suggestion = selected.history_only && selected.complete_station;
  const [choosing, setChoosing] = useState(false);
  const [choiceError, setChoiceError] = useState(false);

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

  async function choose(station: SelectedStation | NowStation) {
    if (choosing) return;
    setChoiceError(false);
    if (station === original) {
      dialog.current?.close();
      onChoose(original);
      return;
    }
    setChoosing(true);
    try {
      // Nearby rows are lightweight. The detail endpoint carries station-specific routing.
      const response = await fetch(API_URL + '/api/stations/' + encodeURIComponent(station.station_id));
      if (!response.ok) throw Error();
      const detail: SelectedStation = await response.json();
      if (detail.station_id !== station.station_id) throw Error();
      if (!dialog.current?.open) return;
      dialog.current.close();
      onChoose(detail);
    } catch {
      if (!dialog.current?.open) return;
      if ('lat' in station) {
        dialog.current?.close();
        onChoose(station);
      } else setChoiceError(true);
    } finally {
      setChoosing(false);
    }
  }

  return <>
    {selected.history_only && <span className="station-source">history only</span>}
    <button className="sources-open sources-trigger" type="button" aria-haspopup="dialog" onClick={() => {
      setFailed(false);
      setChoiceError(false);
      setOpen(true);
      dialog.current?.showModal();
    }}>Weather sources</button>
    <dialog ref={dialog} className={'weather-sources' + (dark ? ' dark' : '')}
      aria-labelledby="sources-title" onClose={() => setOpen(false)}>
      <button type="button" className="sources-close" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
      <h2 id="sources-title">Weather sources</h2>
      <dl>
        <dt>Current weather</dt>
        <dd>{now ? sourceName(now) + ' (' + now.station_id + ')' : stationCaption(selected.station_id, selected.name)}</dd>
        <dt>History and records</dt>
        <dd>{stationCaption(selected.station_id, selected.name)}</dd>
      </dl>
      {suggestion && <button type="button" className="suggestion" disabled={choosing}
        onClick={() => choose(suggestion)}>Suggested station · {sourceName(suggestion)} ({suggestion.station_id})</button>}
      {choiceError && <small role="alert">Couldn’t open the suggested station. Try again.</small>}
      {day && <DaySources day={day} />}
      {original.place && <button type="button" aria-pressed={automatic} onClick={() => choose(original)}>
        Automatic · {original.place.label}
      </button>}
      <h3>Choose a station</h3>
      {failed ? <p role="alert">Nearby stations unavailable. <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</button></p>
        : !stations ? <p role="status">Loading nearby stations…</p>
        : !stations.length ? <p>No nearby stations found.</p>
        : stations.map(row => <button key={row.station_id} type="button"
          aria-pressed={!automatic && selected.station_id === row.station_id}
          onClick={() => choose(row)}>{stationCaption(row.station_id, row.name)}{row.history_only && ' · history only'}</button>)}
    </dialog>
  </>;
}
