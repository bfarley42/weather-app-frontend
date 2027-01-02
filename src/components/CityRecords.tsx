import { useEffect, useState } from 'react';
import { CloudRain, Snowflake, Thermometer, Trophy } from 'lucide-react';
import { API_URL } from '../config';
import type { Comparison } from '../utils/cityComparison';
import { sides, type Side } from '../utils/cityYears';
import { categories, displayExtreme, loadRecords, loadSources, moreExtreme, rareSnow,
  recordStarts, recordLabels, sharedPeriodCount, since, snowMinimum, snowMessage, type Metric, type Results, type Source } from '../utils/cityRecords';
import './CityRecords.css';

type Props = {
  data: Comparison;
  dark: boolean;
  colors: Record<Side,string>;
  shared: boolean;
  onShared: (value: boolean) => void;
};

function title(results: Results, names: Record<Side,string>, incomplete: boolean) {
  const hot = moreExtreme('hottest', results.hottest);
  const cold = moreExtreme('coldest', results.coldest);
  if (hot && hot === cold) return names[hot] + ' has both the hottest and coldest days';
  if (hot && cold) return names[hot] + ' hit ' + results.hottest[hot]?.value + '°F and ' +
    names[cold] + ' fell to ' + results.coldest[cold]?.value + '°F';
  if (hot) return names[hot] + ' had the hottest day';
  if (cold) return names[cold] + ' had the coldest day';
  const snowy = !incomplete && moreExtreme('snow', results.snow);
  if (snowy) return names[snowy] + ' had the snowiest season';
  return 'Weather records';
}

function Facts({ source, results, data, dark, colors, shared }: Omit<Props, 'onShared'> & {
  source: Source; results: Results;
}) {
  const a = data.a.label.split(',')[0], b = data.b.label.split(',')[0];
  const names = a === b ? { a: data.a.label, b: data.b.label } : { a, b };
  const { stations, today } = source;
  const rare = { a: rareSnow(stations.a.rows, today), b: rareSnow(stations.b.rows, today) };
  const minimum = {
    a: snowMinimum(results.snow.a, results.snowfall.a),
    b: snowMinimum(results.snow.b, results.snowfall.b),
  };
  const incomplete = !!(minimum.a || minimum.b);
  const icons = { Temperature: Thermometer, Snow: Snowflake, Precipitation: CloudRain };
  function row(key: Metric) {
    const pair = results[key];
    const starts = recordStarts(stations, key, today, shared);
    const showStarts = !shared && (starts.a !== starts.b || sides.some(s => starts[s] !== since(stations[s])));
    const uncertain = key === 'snow' && incomplete;
    const leader = uncertain ? null : moreExtreme(key, pair);
    const tied = !uncertain && pair.a && pair.b && !leader;
    const count = shared ? sharedPeriodCount(stations, key, today) : null;
    return <div key={key} className="cr-row" role="group" aria-label={recordLabels[key]}>
      <div className="cr-label">{recordLabels[key]}{tied && <small>Tie</small>}
        {shared && starts.a != null && <small>Since {starts.a}</small>}
        {count != null && <small>{count} shared {count === 1 ? 'year' : 'years'}</small>}</div>
      {sides.map(s => {
        const item = pair[s];
        const bound = key === 'snow' && minimum[s];
        const snow = key === 'snow' || key === 'snowfall';
        return <div className={'cr-value cr-' + s + (leader === s ? ' cr-leader' : '')}
          key={s} style={{ color: colors[s] }}>
          <span className="cr-sr">{data[s].label}</span>
          {bound ? <>
            <span>At least</span><b>{bound.amount}</b>
            <small>in {bound.season} (incomplete season)</small>
          </> : item ? <>
            <b>{leader === s && <Trophy size={15} aria-label="More extreme" role="img" />}
              {displayExtreme(key, item.value)}</b>
            <small>{item.date}</small>
          </> : <span>{snow && rare[s] ? snowMessage : data.legacyLink ? 'Not enough data' : count === 0 ? 'No shared years' : 'No record available'}</span>}
          {showStarts && starts[s] != null && <small>Since {starts[s]}</small>}
        </div>;
      })}
    </div>;
  }
  return <>
    <section className="cc-summary"><h2>{title(results, names, incomplete)}</h2>
      <p>{shared ? 'Only years with reports for both cities count for each record.' :
        'Each city uses its full history.'} The trophy marks the more extreme value.</p>
    </section>
    <div className="cr-places">
      {sides.map(s => {
        const start = since(stations[s]);
        const daily = stations[s].firstDay?.slice(0,4);
        return <div key={s}><strong style={{ color:colors[s] }}>{data[s].label}</strong>
          <span>{start ? 'Records since ' + start : 'Start year unavailable'}</span>
          {daily && Number(daily) !== start && <small>Daily records since {daily}</small>}
        </div>;
      })}
    </div>
    <div className="cr-grid">{categories.map(([group,...keys]) => {
      const Icon = icons[group];
      return <section key={group} className={'snowfall-chart-card cc-card cr-section' + (dark ? ' dark' : '')}>
        <h3><Icon size={17} />{group}</h3>
        {keys.map(row)}
      </section>;
    })}</div>
    <footer>
      {sides.map(s => <small key={s}><span style={{ color:colors[s] }}>{data[s].label}</span> · {data[s].station_name} ({data[s].history_station})</small>)}
      <small>Seasonal and annual records use complete periods{incomplete ? ' except where a minimum is shown' : ''}. Summer and winter use average temperatures. Snow seasons run July–June. Precipitation includes melted snow.</small>
      <small>Seasonal and annual records can include earlier stations. Daily extremes use the named station only.</small>
    </footer>
  </>;
}

export default function CityRecords(props: Props) {
  const { data, shared, onShared } = props;
  const [retry, setRetry] = useState(0);
  const [source, setSource] = useState<Source>();
  const [loaded, setLoaded] = useState<{ shared: boolean; results: Results; failed: boolean }>();
  useEffect(() => {
    const ctrl = new AbortController();
    loadSources(API_URL, data, ctrl.signal).then(result => {
      if (!ctrl.signal.aborted) setSource(result);
    });
    return () => ctrl.abort();
  }, [data, retry]);

  useEffect(() => {
    if (!source) return;
    const ctrl = new AbortController();
    loadRecords(API_URL, source, shared, ctrl.signal).then(result => {
      if (!ctrl.signal.aborted) setLoaded({ ...result, shared });
    }).catch(error => { if (!ctrl.signal.aborted) console.error(error); });
    return () => ctrl.abort();
  }, [source, shared]);

  return <>
    <button className="cr-switch" role="switch" aria-checked={shared} onClick={() => onShared(!shared)}>
      Only years both cities have <span aria-hidden="true" />
    </button>
    {source && loaded?.shared === shared ? <>
      {loaded.failed && <div role="alert">Some records couldn’t load.
        <button onClick={() => { setLoaded(undefined); setSource(undefined); setRetry(n => n+1); }}>Try again</button></div>}
      <Facts {...props} source={source} results={loaded.results} />
    </> : <p role="status">Checking station records…</p>}
  </>;
}
