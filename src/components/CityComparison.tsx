import { selectSearchResult } from '../utils/locationSelection';
import CityNav, {lastCity} from './CityNav';
import { publicNote } from '../utils/thenNow';
import ReportDisclaimer from './ReportDisclaimer';
import ComparisonHeader from './ComparisonHeader';
import { useEffect, useState, useMemo, useRef } from 'react';
import { ArrowLeftRight, Sun } from 'lucide-react';
import { API_URL } from '../config';
import { chartDesign, chartDuration, gradient } from '../utils/chartDesign';
import { climateText, climateValue, comparisonLink, loadComparison, monthRange,
  nearbyReading, comparisonReason, placeFor, sunshineValue, type Comparison, type Place } from '../utils/cityComparison';
import ModalChart from './ModalChart';
import StationSearch from './StationSearch';
import './Snowfall.css';
import './CityComparison.css';

import { getHistory, labels, score, seasons, sides, story, yearsIn, type Season, type Side } from '../utils/cityYears';
import CityRecords from './CityRecords';
import { rareSnow, snowMessage, summary } from '../utils/cityRecords';
import ComparisonYears from './ComparisonYears';

function Bar({ value, min, max, color, dark }: {
  value: number | null; min: number; max: number; color: string; dark: boolean;
}) {
  if (value == null) return <div className="cc-gap" />;
  const theme = chartDesign(dark);
  return <ModalChart height={12} inputs={[value, min, max, color, dark]} option={{
    grid: { left: 0, right: 0, top: 0, bottom: 0 },
    xAxis: { type: 'value', min, max, show: false },
    yAxis: { type: 'category', data: [''], show: false },
    series: [{ type: 'bar', data: [value], barWidth: 10, showBackground: true,
      backgroundStyle: { color: theme.grid, borderRadius: 5 },
      itemStyle: { color: gradient(color + '99', color, true), borderRadius: 5 },
      emphasis: { itemStyle: { shadowBlur: 8, shadowColor: color } } }],
    animationDuration: chartDuration.precipitation,
  }} />;
}

function Results({ data, colors, dark }: { data: Comparison; colors: Record<Side, string>; dark: boolean }) {
  const detail = useRef<HTMLElement>(null);
  const [metric, setMetric] = useState<Season | 'sun'>('winter');
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getHistory>>>();
  const [rare, setRare] = useState<Partial<Record<Side,boolean>>>({});
  useEffect(() => {
    const controller = new AbortController();
    const snow = data.elements.find(e => e.element === 'snow');
    for (const s of sides) {
      if (climateValue(snow?.[s]) != null) continue;
      summary(API_URL, data[s].history_station, controller.signal, true).then(rows => {
        if (!controller.signal.aborted && rareSnow(rows, new Date().toISOString().slice(0,10)))
          setRare(previous => ({ ...previous, [s]: true }));
      }).catch(() => { /* Keep missing data unclassified when history is unavailable. */ });
    }
    return () => controller.abort();
  }, [data]);
  const [attempt, setAttempt] = useState(0);
  const years = useMemo(() => yearsIn(data.years), [data.years]);
  useEffect(() => {
    const controller = new AbortController();
    getHistory(API_URL, data, years, controller.signal).then(result => {
      if (!controller.signal.aborted) setHistory(result);
    }).catch(error => { if (!controller.signal.aborted) console.error(error); });
    return () => controller.abort();
  }, [data, years, attempt]);

  const a = data.a.label.split(',')[0], b = data.b.label.split(',')[0];
  const names = a === b ? { a: data.a.label, b: data.b.label } : { a, b };
  const { title, sentence } = story(data, names);
  const card = 'snowfall-chart-card cc-card' + (dark ? ' dark' : '');
  const sources = new Set(sides.flatMap(s => [data.sunshine?.[s]?.source, publicNote(data.sunshine?.[s]?.note)]).filter(Boolean));
  const missing = data.legacyLink ? 'Not enough data' : 'No average available';
  const active = data.elements.find(item => item.element === metric);
  const rows = [...seasons, 'sun'] as const;
  return <>
    <section className="cc-summary"><h2>{title}</h2>{sentence && <p>{sentence}</p>}</section>
    <div className="cc-layout">
      <section className={card + ' cc-score'} aria-label="Climate scoreboard">
        {rows.map(id => {
          const item = data.elements.find(e => e.element === id);
          const counts = id !== 'sun' && item?.difference !== null && history ? score(history.series[id]) : null;
          const text = (s: Side) => {
            const v = id === 'sun' ? sunshineValue(data.sunshine?.[s]) : climateValue(item?.[s]);
            return <span className={v == null ? 'cc-missing' : 'cc-number'} style={{ color: colors[s] }}
              title={data[s].label}>
              {v == null ? (id === 'snow' && rare[s] ? snowMessage : missing) : id === 'sun' ? v + '%' : climateText(id, v).replace('°F', '°')}
              {v != null && id === 'snow' && item?.[s].source?.label && <small>{item[s].source.label}</small>}
            </span>;
          };
          return <button key={id} aria-pressed={metric === id} onClick={() => {
            setMetric(id);
            if (window.innerWidth <= 800) requestAnimationFrame(() =>
              detail.current?.scrollIntoView({ block: 'nearest' }));
          }}>
            {text('a')}
            <span className="cc-middle">{labels[id]}
              {id === 'sun' ? <small>Estimated, 12 months</small> :
                counts && counts.total > 0 ?
                  <span className="cc-split" role="img" title={names.a + ' ' + counts.a + ' · ' + names.b + ' ' + counts.b + ' · Tied ' + counts.tied} aria-label={names.a + ' higher ' + counts.a + ' times, ' +
                    names.b + ' higher ' + counts.b + ' times, ' + counts.tied + ' tied'}>
                    {counts.a > 0 && <i style={{ background: colors.a, flex: counts.a }} />}
                    {counts.tied > 0 && <i style={{ background: 'var(--muted)', flex: counts.tied }} />}
                    {counts.b > 0 && <i style={{ background: colors.b, flex: counts.b }} />}
                  </span> : <small>{item?.difference === null ? 'Separate averages' : history ? 'No shared record' : 'Loading…'}</small>}
            </span>
            {text('b')}
          </button>;
        })}
        <small>Bars show how often each city came out higher in years with data for both. Gray marks ties. Tap a row for details.</small>
      </section>
      <section ref={detail} className={card + ' cc-detail'} aria-label={labels[metric] + ' details'}>
        {metric !== 'sun' && sides.map(s => {
          const reading = active?.[s];
          const note = publicNote(reading?.note);
          if (!note || climateValue(reading) == null) return null;
          const message = nearbyReading(metric, note);
          return <small className="cc-reading-source" key={s}>
            <strong style={{ color: colors[s] }}>{names[s]}</strong>
            {message}
          </small>;
        })}
        {metric === 'sun' ? <>
          <div className="cc-detail-head"><div><h2><Sun size={21} />Sunshine</h2><small>Estimated, 12 months</small></div></div>
          {sides.map(s => {
            const sun = data.sunshine?.[s], value = sunshineValue(sun);
            return <div className="cc-row" key={s}>
              <div><strong style={{ color: colors[s] }}>{names[s]}</strong>{value == null ? <span>{data.legacyLink ? 'Not enough data' : 'No estimate'}</span> :
                <b title={sun?.cloud_pct != null ? sun.cloud_pct + '% daylight cloud cover' : undefined}>{value}% of daylight</b>}</div>
              <Bar value={value} min={0} max={100} dark={dark} color={colors[s]} />
              <small>{value == null ? 'No sunshine estimate for ' + data[s].label :
                [monthRange(sun?.months), sun?.station_id, sun?.days != null ? sun.days + ' days' : ''].filter(Boolean).join(' · ')}</small>
            </div>;
          })}
          <small>{[...sources].join('. ').replaceAll('..', '.')}</small>
        </> : history ? <>
          <ComparisonYears rare={rare} key={metric} metric={metric} pair={history.series[metric]} years={history.axes[metric]} data={data}
            dark={dark} colors={colors} names={names} />
        </> : <p role="status">Loading yearly records…</p>}
        {history?.failed && metric !== 'sun' && <div role="alert">Some yearly records couldn’t load.
          <button onClick={() => { setHistory(undefined); setAttempt(attempt + 1); }}>Retry</button></div>}
      </section>
    </div>
    <footer>Climate averages · {data.years} · Temperatures in °F
      {sides.map(s => <small key={s}><span style={{ color: colors[s] }}>{data[s].label}</span> · {data[s].station_name} ({data[s].history_station})</small>)}
    </footer>
  </>;
}

export default function CityComparison({ current: fromApp, initialDark, onBack }: {
  current: Place | null; initialDark: boolean; onBack: () => void;
}) {
  const [current] = useState(() => fromApp ?? lastCity());
  const [records, setRecords] = useState(() => new URLSearchParams(location.search).get('tab') === 'records');
  const [shared, setShared] = useState(() => new URLSearchParams(location.search).get('shared') === '1');
  function tabLink(url: string, showRecords: boolean, common: boolean) {
    const link = new URL(url);
    if (showRecords) link.searchParams.set('tab', 'records');
    else link.searchParams.delete('tab');
    if (showRecords && common) link.searchParams.set('shared', '1');
    else link.searchParams.delete('shared');
    return link.href;
  }
  function view(showRecords: boolean, common: boolean) {
    setRecords(showRecords);
    setShared(common);
    history.replaceState(history.state, '', tabLink(location.href, showRecords, common));
  }
  const [dark, setDark] = useState(initialDark);
  const [legacyLink, setLegacyLink] = useState(() => {
    const query = new URLSearchParams(location.search);
    return !query.has('compareVersion') && !!(query.get('a') && query.get('b'));
  });
  const [places, setPlaces] = useState(() => {
    const query = new URLSearchParams(location.search);
    const place = (side: Side) => {
      const key = query.get(side) || '';
      if (key && key === current?.key) {
        if (!query.get('b') && current.ready_to_compare === false) return { key: '', label: '' };
        return current;
      }
      return { key, label: '' };
    };
    return { a: place('a'), b: place('b') };
  });
  const [data, setData] = useState<Comparison>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { a: { key: a }, b: { key: b } } = places;
  const ready = Boolean(a && b && a !== b);
  const palette = dark ? ['#ffb84d', '#7cc6f8'] : ['#ad4b09', '#006e9e'];
  // Ordering the keys keeps colors attached to places when swapping or reopening a link.
  const colors = a && b && a > b ? { a: palette[1], b: palette[0] } : { a: palette[0], b: palette[1] };

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    loadComparison(API_URL, a, b, signal).then(result => {
      if (signal.aborted) return;
      setData({ ...result, legacyLink });
      setPlaces({ a: { key: a, label: result.a.label }, b: { key: b, label: result.b.label } });
    }).catch(e => {
      if (!signal.aborted) setError(e instanceof TypeError ? "Couldn't load the comparison." : e.message);
    });
    return () => controller.abort();
  }, [a, b, ready, retry, legacyLink]);

  function update(next: typeof places) {
    if (a === next.a.key && b === next.b.key) return;
    if (a !== next.b.key || b !== next.a.key) setLegacyLink(false);
    setData(undefined);
    setError('');
    setPlaces(next);
    history.replaceState(history.state, '', comparisonLink(location.href, next.a.key, next.b.key));
  }

  const alternative = current?.nearest_ready_city;
  const suggestion = alternative?.result_type === 'city' && alternative.ready_to_compare !== false &&
    alternative.selected_location?.kind === 'city' ? placeFor(selectSearchResult(alternative)) : null;

  return <main className={'cc-page' + (dark ? ' dark' : '')}>
    <div className="cc-shell">
      <CityNav active="Compare" place={places.a} exclude={b} select={s => update({...places,a:placeFor(s)})} />
      <ComparisonHeader key={JSON.stringify([a,b,records,shared])} title="City vs. City" dark={dark} setDark={setDark} onBack={onBack}
        url={data ? tabLink(comparisonLink(location.origin + location.pathname, a, b), records, shared) : ''} />
      <div className="cc-pickers">
        {sides.map(s => <div className="cc-picker" key={s} style={{ color: colors[s] }}>
          <i />
          {places[s].label.includes(', ') && <span aria-hidden="true" className="cc-place-label">
            <b>{places[s].label.split(', ')[0]}</b><small>{places[s].label.split(', ').slice(1).join(', ')}</small>
          </span>}
          <StationSearch comparison={{ readyOnly: true, label: places[s].label, name: s === 'a' ? 'Search for the first place' : 'Search for the second place',
            exclude: places[s === 'a' ? 'b' : 'a'].key }}
            onSelectStation={station => update({ ...places, [s]: placeFor(station) })} />
        </div>)}
        <button className="cc-swap" aria-label="Swap cities" disabled={!ready}
          onClick={() => update({ a: places.b, b: places.a })}><ArrowLeftRight size={20}/></button>
      </div>
      <nav className="cc-tabs" aria-label="Comparison view">
        <button aria-pressed={!records} onClick={() => view(false, shared)}>Averages</button>
        <button aria-pressed={records} onClick={() => view(true, shared)}>Records</button>
      </nav>
      {current?.ready_to_compare === false && !a && <div className="cc-unavailable">
        <p role="status">{comparisonReason(current, current.label)}</p>
        {suggestion && suggestion.key !== b && suggestion.key !== current.key &&
          <button onClick={() => update({ ...places, a: suggestion })}>Try {suggestion.label}</button>}
      </div>}
      {!ready ? <p role="status">Choose two different places to compare their climate.</p> :
        error ? <div role="alert">{error}<button onClick={() => { setError(''); setRetry(retry + 1); }}>Try again</button></div> :
        data && records ? <CityRecords data={data} colors={colors} dark={dark} shared={shared} onShared={next => view(true,next)} /> :
        data ? <Results data={data} colors={colors} dark={dark} /> : <p role="status">Loading comparison…</p>}
      <ReportDisclaimer />
    </div>
  </main>;
}
