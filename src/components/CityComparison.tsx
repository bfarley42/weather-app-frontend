import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, CloudRain, Moon, Share2, Snowflake, Sun, Thermometer, SunMedium } from 'lucide-react';
import { API_URL } from '../config';
import { chartDesign, chartDuration, gradient } from '../utils/chartDesign';
import { climateText, climateValue, comparisonLink, headline, loadComparison, metrics, monthRange,
  placeFor, sunshineValue, type Comparison, type Place } from '../utils/cityComparison';
import ModalChart from './ModalChart';
import StationSearch from './StationSearch';
import './Snowfall.css';
import './CityComparison.css';

const sides = ['a', 'b'] as const;
type Side = typeof sides[number];
const icons = { winter: Thermometer, summer: SunMedium, rain: CloudRain, snow: Snowflake };
const titles = { winter: 'Winter average', summer: 'Summer average', rain: 'Rain and melted snow, per year', snow: 'Snowfall, per season' };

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
  const items = metrics.map(metric => data.elements.find(item => item.element === metric));
  const messages = [items[0], items[3], items[1], items[2]].map(headline).filter(Boolean).slice(0, 2);
  const card = 'snowfall-chart-card cc-card' + (dark ? ' dark' : '');
  const label = (s: Side) => <strong><i style={{ background: colors[s] }} />{data[s].label}</strong>;
  const sources = new Set(sides.flatMap(s => [data.sunshine?.[s]?.source, data.sunshine?.[s]?.note]).filter(Boolean));
  return <>
    {messages.length > 0 && <section className="cc-summary">
      {messages.map(m => <p key={m}>{m}</p>)}
    </section>}
    <div className="cc-heading"><h2>Climate averages</h2><span>{data.years}</span></div>
    <div className="cc-stations">{sides.map(s => <div key={s}>
      {label(s)}<small>Data: {data[s].station_name} ({data[s].history_station})</small>
    </div>)}</div>
    <div className="cc-metrics">
      {metrics.map((metric, index) => {
        const item = items[index], Icon = icons[metric];
        const values = sides.flatMap(s => climateValue(item?.[s]) ?? []);
        // A shared zero baseline keeps lengths comparable, including subzero climates.
        const min = Math.min(0, ...values);
        const max = Math.max(0, ...values) || (min === 0 ? 1 : 0);
        const sentence = headline(item);
        return <section key={metric} className={card}>
          <h3><Icon size={19} />{item?.label || titles[metric]}</h3>
          {sides.map(s => {
            const side = item?.[s], value = climateValue(side);
            const temp = metric === 'winter' || metric === 'summer';
            return <div className="cc-row" key={s}>
              <div>{label(s)}{value == null ? <span title={side?.reason}>Not enough data</span> :
                <b>{climateText(metric, value)}</b>}</div>
              <Bar value={value} min={min} max={max} dark={dark} color={colors[s]} />
              <small>{value != null && temp && <span>{side?.high == null || side.low == null
                  ? 'High / low unavailable' : 'High ' + side.high.toFixed(1) + '° / low ' + side.low.toFixed(1) + '°'}</span>}
                {side?.years_used != null && side.years_expected != null && <span>{side.years_used} of {side.years_expected} years</span>}</small>
              {value != null && side?.note && <small>{side.note}</small>}
            </div>;
          })}
          {sentence && !messages.includes(sentence) && <p>{sentence}</p>}
        </section>;
      })}
    </div>
    <section className={card + ' cc-sun'}>
      <div className="cc-heading"><h2><Sun size={22} />Sunshine</h2><span>Estimated, last 12 months</span></div>
      <div className="cc-stations">{sides.map(s => {
        const sun = data.sunshine?.[s], value = sunshineValue(sun);
        return <div className="cc-row" key={s}>
          <div>{label(s)}{value == null ? <span>Not enough data</span> :
            <b title={sun?.cloud_pct != null ? sun.cloud_pct + '% daylight cloud cover' : undefined}>{value}%</b>}</div>
          <Bar value={value} min={0} max={100} dark={dark} color={colors[s]} />
          <small>{value == null ? 'No sunshine estimate for ' + data[s].label :
            [monthRange(sun?.months), sun?.station_id, sun?.days != null ? sun.days + ' days' : ''].filter(Boolean).join(' · ')}</small>
        </div>;
      })}</div>
      <small>{[...sources].join('. ').replaceAll('..', '.')}</small>
    </section>
  </>;
}

export default function CityComparison({ current, initialDark, onBack }: {
  current: Place | null; initialDark: boolean; onBack: () => void;
}) {
  const [dark, setDark] = useState(initialDark);
  const [places, setPlaces] = useState(() => {
    const query = new URLSearchParams(location.search);
    const place = (side: Side) => {
      const key = query.get(side) || '';
      return key && key === current?.key ? current : { key, label: '' };
    };
    return { a: place('a'), b: place('b') };
  });
  const [data, setData] = useState<Comparison>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [share, setShare] = useState('');
  const { a: { key: a }, b: { key: b } } = places;
  const ready = Boolean(a && b && a !== b);
  const palette = dark ? ['#52d5fa', '#ffb56e'] : ['#0077ac', '#ba500c'];
  // Ordering the keys keeps colors attached to places when swapping or reopening a link.
  const colors = a && b && a > b ? { a: palette[1], b: palette[0] } : { a: palette[0], b: palette[1] };

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    loadComparison(API_URL, a, b, signal).then(result => {
      if (signal.aborted) return;
      setData(result);
      setPlaces({ a: { key: a, label: result.a.label }, b: { key: b, label: result.b.label } });
    }).catch(e => {
      if (!signal.aborted) setError(e instanceof TypeError ? "Couldn't load the comparison." : e.message);
    });
    return () => controller.abort();
  }, [a, b, ready, retry]);

  function update(next: typeof places) {
    if (a === next.a.key && b === next.b.key) return;
    setData(undefined);
    setShare('');
    setError('');
    setPlaces(next);
    history.replaceState(history.state, '', comparisonLink(location.href, next.a.key, next.b.key));
  }

  async function shareLink() {
    const url = comparisonLink(location.origin + location.pathname, a, b);
    try {
      if (navigator.share) await navigator.share({ title: 'City vs. City', url });
      else { await navigator.clipboard.writeText(url); setShare('Link copied'); }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setShare(url);
    }
  }

  return <main className={'cc-page' + (dark ? ' dark' : '')}>
    <div className="cc-shell">
      <header>
        <button aria-label="Back to weather" onClick={onBack}><ArrowLeft size={19}/></button>
        <h1>City vs. City</h1>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}>
          {dark ? <Sun size={18}/> : <Moon size={18}/>}
        </button>
        <button disabled={!data} onClick={shareLink}><Share2 size={16} />Share</button>
      </header>
      {share && <div role="status">{share.startsWith('http') ?
        <input aria-label="Comparison link" readOnly value={share} onFocus={e => e.target.select()} /> : share}</div>}
      <div className="cc-pickers">
        {sides.map(s => <div className="cc-picker" key={s} style={{ color: colors[s] }}>
          <i />
          <StationSearch comparison={{ label: places[s].label, name: s === 'a' ? 'First city' : 'Second city',
            exclude: places[s === 'a' ? 'b' : 'a'].key }}
            onSelectStation={station => update({ ...places, [s]: placeFor(station) })} />
        </div>)}
        <button className="cc-swap" aria-label="Swap cities" disabled={!ready}
          onClick={() => update({ a: places.b, b: places.a })}><ArrowLeftRight size={20}/></button>
      </div>
      {!ready ? <p role="status">Choose two different places to compare their climate.</p> :
        error ? <div role="alert">{error}<button onClick={() => { setError(''); setRetry(retry + 1); }}>Try again</button></div> :
        data ? <Results data={data} colors={colors} dark={dark} /> : <p role="status">Loading comparison…</p>}
    </div>
  </main>;
}
