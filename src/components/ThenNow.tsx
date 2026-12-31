import ReportDisclaimer from './ReportDisclaimer';
import { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { placeFor, type Place } from '../utils/cityComparison';
import { yearsIn } from '../utils/cityYears';
import { NOAA_AREA, amount, estimatedYears, contextLines, matchingOriginal, coverageNote, estimateNote, available, publicNote, stationLine, comparable, measureNames, periodLabel, summary, thenLink, timeline, type Report } from '../utils/thenNow';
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
  const item = items.find(row => row.element === params.get('measure')) ?? items[0];
  if (!item) return <p role="status">We don’t have enough weather history for {data.place.label} yet.</p>;
  const place = params.get('then-now')!;
  const metric = item.element;
  const full = params.has('full');
  const raw = matchingOriginal(item);
  const original = params.has('original') && !!raw;
  const copy = summary(item, data);
  const spans = [periodLabel(item.then, data.then), periodLabel(item.now, data.now)];
  const show = comparable(item);
  const { years, values, trend, earlier } = timeline(item, full);
  const colors = dark ? ['#7cc4fa', '#ffb74d'] : ['#006aa6', '#aa4900'];
  const periods = spans.flatMap((span, i) => {
    const value = (i ? item.now : item.then).value;
    const range = /^\d{4}$/.test(span) ? [Number(span)] : yearsIn(span);
    const start = years.findIndex(y => range.includes(y));
    if (!show || value == null || start < 0) return [];
    return [{ span, start, end: start + years.filter(y => range.includes(y)).length - 1, value, color: colors[i] }];
  });
  const notes = [...item.notes, ...data.notes];
  const noaa = notes.find(n => n.kind === 'noaa_corrected');
  const otherNotes = notes.filter(n => publicNote(n.text) && !['missing_years', 'carried', 'filled', 'nearby', 'low_confidence', 'few_years', 'nearby_disagree', 'noaa_corrected', 'off_trend', 'small_change', 'station_moved'].includes(n.kind));
  const { lead, extra } = contextLines(copy.context);
  const confidence = publicNote(notes.find(n => n.kind === 'low_confidence')?.text)
    || (item.confidence?.level === 'low' && publicNote(item.confidence.text));
  const estimated = estimatedYears(item);
  const reason = publicNote(item.station?.reason || notes.find(n => n.kind === 'other_station')?.text);
  const station = stationLine(item, data.place, reason);
  const estimate = estimateNote(notes, estimated);
  const details = new Set([
    ...[item.then, item.now].map((p, i) => coverageNote(p, spans[i])),
    ...otherNotes.map(n => publicNote(n.text)),
    publicNote(item.then.note), publicNote(item.now.note),
  ]);
  details.delete(reason);
  if (item.station?.role === 'noaa') details.delete(NOAA_AREA);     // the station line says it
  details.delete('');
  const card = 'snowfall-chart-card cc-card' + (dark ? ' dark' : '');
  const unit = metric === 'snow' ? 'snow season' : metric === 'rain' ? 'year' : metric;
  const start = years[0];
  const hasHistory = values.some(value => value != null);
  return <>
    <section className="cc-summary" aria-live="polite">
      <h2>{copy.headline}</h2>
      <p>{copy.explanation}</p>
      {lead && <p className="tn-context">{lead}</p>}
    </section>
    <div className="cc-layout">
      <section className={card + ' cc-score tn-measures'} aria-label="Measures">
        {items.some(comparable) && <small>{spans.map((span,i) =>
          <span key={span}><i style={{ background: colors[i] }} />{span}</span>)}</small>}
        {items.map(row => {
          const compare = comparable(row);
          return <button key={row.element} aria-pressed={row === item} onClick={() => {
            if (row !== item) change(thenLink(place, row.element, full));
          }}>
            <span>{measureNames[row.element]}{compare && <small>
              <span style={{ color: colors[0] }}>{amount(row.element, row.then.value!, true)}</span> to{' '}
              <span style={{ color: colors[1] }}>{amount(row.element, row.now.value!, true)}</span>
            </small>}</span>
            {compare && <strong>{row.change! > 0 ? '+' : ''}{amount(row.element, row.change!, true)}</strong>}
          </button>;
        })}
      </section>
      <section className={card + ' cc-detail'}>
        {hasHistory ? <ComparisonYears key={[metric, start].join('-')} metric={metric} dark={dark}
          years={years} pair={{ a: values, b: [] }} rare={{}} names={{ a: '', b: '' }}
          colors={{ a: dark ? '#cbd5e1' : '#214c70', b: '' }}
          historyView={{ title: 'Every ' + unit + ' since ' + start, periods, trend, estimated,
            toggle: earlier && <button className="tn-range" onClick={() => change(thenLink(place, metric, !full, original))}>
              {full ? 'Start at 1900' : 'Show full history'}</button> }} /> : <p>Yearly readings aren’t available for this measure.</p>}
        {(periods.length > 0 || trend.length > 0) && <div className="tn-key">
          {periods.map(p => <span key={p.span}><i style={{ background: p.color }} />{p.span} average</span>)}
          {!!trend.length && <span><i />Long-term trend</span>}
        </div>}
      </section>
    </div>
    <footer>
      {noaa && <p>Temperatures are corrected by NOAA for station changes.{' '}
        {raw && comparable(raw) && <button aria-expanded={original}
          onClick={() => change(thenLink(place, metric, full, !original))}>
          {original ? 'Hide' : 'See'} original numbers</button>}</p>}
      {original && raw && comparable(raw) && <p className="tn-before">
        Before the correction: {amount(metric, raw.then.value!)} then, {amount(metric, raw.now.value!)} now,
        a change of {raw.change! > 0 ? '+' : ''}{amount(metric, raw.change!)}.
      </p>}
      {hasHistory && <p>Gaps in the line are years without enough data.</p>}
      <p>{station}</p>
      {estimate && <p>{estimate}</p>}
      {confidence && <p>{confidence}</p>}
      {extra && <p>{extra}</p>}
      {Array.from(details, text => <p key={text}>{text}</p>)}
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
      <ReportDisclaimer />
    </div>
  </main>;
}
