import { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { climateText, placeFor, type Place } from '../utils/cityComparison';
import { labels, yearsIn } from '../utils/cityYears';
import { available, comparable, thenLink, timeline, type Report } from '../utils/thenNow';
import ComparisonHeader from './ComparisonHeader';
import ComparisonYears from './ComparisonYears';
import StationSearch from './StationSearch';
import './Snowfall.css';
import './CityComparison.css';
import './ThenNow.css';

function History({ data, dark, params, change }: {
  data: Report; dark: boolean; params: URLSearchParams; change: (url: string) => void;
}) {
  const items = available(data.elements);
  const item = items.find(m => m.element === params.get('measure')) ?? items[0];
  if (!item) return <p role="status">{data.notes[0]?.text ?? data.elements[0]?.notes[0]?.text ?? 'No yearly readings available.'}</p>;
  const place = params.get('then-now')!;
  const metric = item.element;
  const full = params.has('full');
  const original = params.has('original') && !!item.original;
  const v = original ? item.original! : item;
  const show = comparable(v);
  const { years, values, trend, earlier } = timeline(v, full);
  const colors = dark ? ['#7cc6ff', '#ffb347'] : ['#006aa6', '#aa4900'];
  const periods = [data.then, data.now].flatMap((span, i) => {
    const value = (i ? v.now : v.then).value;
    const range = yearsIn(span);
    const start = years.findIndex(y => range.includes(y));
    if (!show || value == null || start < 0) return [];
    return [{ span, start, end: start + years.filter(y => range.includes(y)).length - 1, value, color: colors[i] }];
  });
  const notes = [...item.notes, ...data.notes];
  const noaa = notes.find(n => n.kind === 'noaa_corrected');
  const reason = notes.find(n => n.kind === 'station_moved')?.text || v.then.reason || v.now.reason;
  const card = 'snowfall-chart-card cc-card' + (dark ? ' dark' : '');
  const unit = metric === 'snow' ? 'snow season' : metric === 'rain' ? 'year' : metric;
  const start = years[0];
  return <>
    <section className="cc-summary" aria-live="polite">
      <h2>{show && v.sentence ? v.sentence : item.label + ' in ' + data.place.label}</h2>
      {show ? <p>{item.label} · {climateText(metric, v.then.value!)} in {data.then} and {climateText(metric, v.now.value!)} in {data.now}.</p>
        : <p>{reason || 'Not enough data to compare these periods.'}</p>}
    </section>
    <div className="cc-layout">
      <section className={card + ' cc-score tn-measures'} aria-label="Measures">
        {items.some(comparable) && <small>{[data.then, data.now].map((span,i) =>
          <span key={span}><i style={{ background: colors[i] }} />{span}</span>)}</small>}
        {items.map(m => {
          const row = m === item ? v : m;
          const compare = comparable(row);
          return <button key={m.element} aria-pressed={m === item} onClick={() => {
            if (m !== item) change(thenLink(place, m.element, full));
          }}>
            <span>{labels[m.element]}{compare && <small>
              <b style={{ color: colors[0] }}>{climateText(m.element, row.then.value!)}</b> to{' '}
              <b style={{ color: colors[1] }}>{climateText(m.element, row.now.value!)}</b>
            </small>}</span>
            {compare && <strong>{row.change! > 0 ? '+' : ''}{climateText(m.element, row.change!)}</strong>}
          </button>;
        })}
      </section>
      <section className={card + ' cc-detail'}>
        <ComparisonYears key={[metric, start, original].join('-')} metric={metric} dark={dark}
          years={years} pair={{ a: values, b: [] }} rare={{}} names={{ a: '', b: '' }}
          colors={{ a: dark ? '#edf5ff' : '#214c70', b: '' }}
          historyView={{ title: 'Every ' + unit + ' since ' + start, periods, trend,
            toggle: earlier && <button className="tn-range" onClick={() => change(thenLink(place, metric, !full, original))}>
              {full ? 'Start at 1900' : 'Show full history'}</button> }} />
        {(periods.length > 0 || trend.length > 0) && <div className="tn-key">
          {periods.map(p => <span key={p.span}><i style={{ background: p.color }} />{p.span} average</span>)}
          {!!trend.length && <span><i />Trend since {v.trend!.first_year}</span>}
        </div>}
      </section>
    </div>
    <footer>
      {noaa && <p>{original ? 'Original numbers' : noaa.text}{' '}
        {item.original && <button onClick={() => change(thenLink(place, metric, full, !original))}>
          {original ? 'See NOAA corrections' : 'See original numbers'}</button>}</p>}
      {!original && notes.filter(n => n !== noaa && n.text !== reason).map((n,i) => <p key={i}>{n.text}</p>)}
      {[v.then, v.now].map((p,i) => p.note && <p key={i}>{p.note}</p>)}
      {values.includes(null) && <p>Gaps in the line are years without enough data.</p>}
      <p>{data.place.station_name} ({data.place.history_station})</p>
    </footer>
  </>;
}

export default function ThenNow({ current, initialDark, onBack }: {
  current: Place | null; initialDark: boolean; onBack: () => void;
}) {
  const [dark, setDark] = useState(initialDark);
  const [url, setUrl] = useState(() => {
    const query = new URLSearchParams(location.search);
    return thenLink(query.get('then-now') || '', query.get('measure') || undefined,
      query.get('full') === '1', query.get('original') === '1');
  });
  const params = new URL(url).searchParams;
  const place = params.get('then-now') || '';
  const [data, setData] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(!place);
  function change(next: string) {
    history.replaceState(history.state, '', next);
    setUrl(next);
  }
  useEffect(() => {
    if (!place) return;
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    fetch(API_URL + '/api/climate/then-now?' + new URLSearchParams({ place }), { signal })
      .then(response => {
        if (!response.ok) throw Error('Climate history unavailable');
        return response.json();
      })
      .then(report => { if (!signal.aborted) setData(report); })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [place, retry]);

  return <main className={'cc-page tn' + (dark ? ' dark' : '')}>
    <div className="cc-shell">
      <ComparisonHeader key={url} title="Then vs. Now" url={data ? url : ''} dark={dark} setDark={setDark} onBack={onBack} />
      <div className="cc-picker tn-place">
        {editing ? <div className="tn-search">
          <StationSearch comparison={{ name: 'Search for a place', autoFocus: true, exclude: '', label: '' }} onSelectStation={station => {
            const next = placeFor(station).key;
            if (next !== place) { setData(undefined); change(thenLink(next)); }
            setEditing(false);
          }} />
          {place && <button onClick={() => setEditing(false)}>Cancel</button>}
        </div> : <button onClick={() => setEditing(true)}>
          <strong>{data?.place.label || (current?.key === place && current.label) || place}</strong>Change
        </button>}
      </div>
      {data ? <History data={data} dark={dark} params={params} change={change} /> :
        failed ? <div role="alert">Couldn’t load this history.<button onClick={() => setRetry(n => n+1)}>Try again</button></div> :
        place && <p role="status">Loading history…</p>}
    </div>
  </main>;
}
