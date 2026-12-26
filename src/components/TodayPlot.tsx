import { useEffect, useMemo, useRef, useState } from 'react';
import { HOUR, hourFormatter, todayPlot, type Metric, type Reading, type TodayScope } from '../utils/todayForecast';
import { historicalPrecipitation, precipLabel } from '../utils/historicalPrecipitation';
import './TodayPlot.css';

interface Props {
  scope: TodayScope;
  rows: Reading[];
  metric: Metric;
  dark: boolean;
  title?: string;
  average?: number | null;
  normals?: (number | null)[];
  cumulative?: boolean;
}

type Point = { time: number; row: Reading };
const degrees = (n: number) => Math.round(n) + '°';

export default function TodayPlot({ scope, rows, metric, dark, title, average, normals, cumulative }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(340);
  const [selection, select] = useState<number>();
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(Math.round(entry.contentRect.width)));
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  const { now, timezone } = scope;
  const { start, end, measured, future, hasForecast, last, high, low, marks, labels, blocks, expected } = useMemo(
    () => todayPlot(scope, rows, metric), [scope, rows, metric]);
  const rain = metric === 'precip_in', wind = metric === 'avg_wspd_mph';
  const temp = !rain && !wind;
  const field = rain ? 'pop_pct' : metric;
  const clock = useMemo(() => hourFormatter(timezone).format, [timezone]);
  const compact = width < 500;
  const height = compact ? 242 : 300;
  const left = rain ? 47 : 34, right = width - (rain && future.length ? 41 : 23);
  const top = 34, bottom = height - 30;
  const x = (t: number) => left + (right - left) * (t - start) / (end - start);
  const clamp = (pos: number, pad: number) => Math.max(pad, Math.min(width - pad, pos));
  const step = x(start + HOUR) - left;
  const ink = dark ? '#cbd5e1' : '#475569';
  const grid = dark ? '#364356' : '#e2e8f0';
  const color = wind ? (dark ? '#22d3ee' : '#07849c') : rain ? (dark ? '#60b6ff' : '#2076c8')
    : metric === 'feelslike_f' ? (dark ? '#ff955c' : '#db521d') : (dark ? '#34d399' : '#ae3434');
  const gust = dark ? '#fba45b' : '#c35508';
  const chance = dark ? '#c4b5fd' : '#7244b8';
  const combined = [...measured, ...future];
  const amounts = historicalPrecipitation(measured.map(({ row }) => ({
    ts_local: row.ts_local, ts_utc: row.ts_utc ?? null, precip_in: row.precip_in ?? null,
  })));
  const axisValues = rain ? [...amounts.values, ...blocks.map(b => b.amount), ...(cumulative ? amounts.cumulative : [])]
    : [...combined.flatMap(p => [p.row[metric], wind ? p.row.max_gust_mph : p.row.tmpf]), ...(normals ?? []), average];
  const values = axisValues.filter((v): v is number => v != null);
  const floor = temp && values.length ? Math.floor(Math.min(...values)) - 2 : 0;
  const rawMax = Math.max(floor + (temp ? 4 : rain ? .04 : 4), ...values);
  const interval = rain ? Math.ceil(rawMax * 25) / 100 : Math.ceil((rawMax - floor + (temp ? 2 : 0)) / 4);
  const y = (v: number) => bottom - (bottom - top) * (v - floor) / (4 * interval);
  const percentY = (v: number) => bottom - (bottom - top) * v / 100;
  const path = (points: Point[], key: keyof Omit<Reading, 'ts_local' | 'ts_utc'>, stroke: string, dashed = false) => {
    const valid = points.filter(p => p.row[key] != null);
    const scale = key === 'pop_pct' ? percentY : y;
    return <g fill={stroke}>
      <path d={valid.map(({ time, row }, i) => (i && (time - valid[i - 1].time <= HOUR || (dashed && i === 1 && valid[0] === last)) ? 'L' : 'M') + x(time) + ' ' + scale(row[key]!)).join(' ')}
        fill="none" stroke={stroke} strokeWidth={2.3} strokeLinejoin="round" strokeDasharray={dashed ? '5 4' : undefined} />
      {valid.map(({ time, row }) => <circle key={time} cx={x(time)} cy={scale(row[key]!)} r={dashed ? 1.7 : 2.2} />)}
    </g>;
  };
  const ticks = Array.from({ length: Math.round((end - start) / HOUR) + 1 }, (_, i) => start + i * HOUR)
    .filter(t => t === start || t === end || (t - start >= 3 * HOUR && end - t >= 3 * HOUR &&
      Number(clock(t).split(' ')[0]) % (compact ? 6 : 3) === 0));
  const activeTime = (combined.some(p => p.time === selection) || blocks.some(b => b.from === selection) ? selection : undefined) ?? last?.time ?? future[0]?.time ?? blocks[0]?.from;
  const selectedIndex = measured.findIndex(p => p.time === activeTime);
  const active = combined.find(p => p.time === activeTime);
  const predicted = activeTime != null && (activeTime > now || (!active && activeTime === now));
  const activeBlock = blocks.find(b => activeTime != null && b.from <= activeTime && b.to > activeTime);
  const readout = activeTime == null ? 'No readings yet' : [clock(activeTime), predicted ? 'Forecast' : 'Measured',
  rain ? predicted ? active?.row.pop_pct != null && Math.round(active.row.pop_pct) + '% chance'
    : active && precipLabel(active.row.precip_in)
    : active && active.row[metric] != null && (wind ? Math.round(active.row[metric]!) + ' mph' : degrees(active.row[metric]!)),
  rain && cumulative && selectedIndex >= 0 &&
  amounts.cumulative[selectedIndex] != null && 'Cumulative ' + precipLabel(amounts.cumulative[selectedIndex]),
  wind && active?.row.max_gust_mph != null && 'Gust ' + Math.round(active.row.max_gust_mph) + ' mph',
  activeBlock && clock(activeBlock.from) + '–' + clock(activeBlock.to) + (activeBlock.to > end ? ' tomorrow' : '') + ' · ' + activeBlock.amount.toFixed(2) + '"',
  ].filter(Boolean).join(' · ');
  const choices = [...new Set([...combined.map(p => p.time), ...blocks.map(b => b.from)])].sort((a, b) => a - b);
  function pick(px: number) {
    const period = blocks.find(b => x(b.from) <= px && px < x(b.to));
    if (period && !future.some(p => Math.abs(x(p.time) - px) <= step / 2)) { select(period.from); return; }
    if (choices.length) select(choices.reduce((a, b) => Math.abs(x(a) - px) < Math.abs(x(b) - px) ? a : b));
  }
  const peakGust = Math.max(...measured.map(p => p.row.max_gust_mph ?? 0));
  const futureLine = last && future.length ? [last, ...future] : future;
  return <div ref={root} className={'today-plot' + (dark ? ' dark' : '')} style={{ color: ink }}>
    {title && <div className="tp-title">{title}</div>}
    {rain && <div className="tp-totals">
      <div><strong style={{ color }}>{precipLabel(amounts.total, amounts.traces.some(Boolean))}</strong>So far today</div>
      {blocks.length > 0 && <div><strong>{expected == null ? 'See periods' : expected.toFixed(2) + '"'}</strong>Expected later today</div>}
    </div>}
    <div className="tp-key">
      <span><i style={{ borderColor: color }} />Measured</span>
      {hasForecast && <span><i style={{ borderColor: rain ? chance : color, borderTopStyle: 'dashed' }} />Forecast{rain && future.length ? ' chance' : ''}</span>}
      {wind && combined.some(p => p.row.max_gust_mph != null) && <span style={{ color: gust }}>◆ Gusts</span>}
      {rain && cumulative && <span style={{ color: gust }}><i style={{ borderColor: gust }} />Cumulative</span>}
      {rain && blocks.some(b => b.amount > 0) && <span style={{ color }}>▢ Amount</span>}
    </div>
    <svg viewBox={'0 0 ' + width + ' ' + height} role="slider" tabIndex={0} aria-label="Hourly weather"
      aria-valuemin={0} aria-valuemax={Math.max(0, choices.length - 1)} aria-valuenow={Math.max(0, choices.indexOf(activeTime!))} aria-valuetext={readout}
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); select(choices[Math.min(choices.length - 1, Math.max(0, choices.indexOf(activeTime!) + (e.key === 'ArrowRight' ? 1 : -1)))]); } }}
      onPointerDown={e => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)}
      onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) pick(e.clientX - e.currentTarget.getBoundingClientRect().left); }}>
      {hasForecast && <rect x={x(now)} y={top} width={right - x(now)} height={bottom - top} fill={color} opacity=".045" />}
      {[0, 1, 2, 3, 4].map(i => {
        const v = floor + i * interval;
        return <g key={i}>
          <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={grid} />
          <text x={left - 6} y={y(v) + 4} textAnchor="end">{rain ? v.toFixed(2) + '"' : wind ? v : degrees(v)}</text>
          {rain && !!future.length && <text x={right + 5} y={y(v) + 4} fill={chance} textAnchor="start">{i * 25}%</text>}
        </g>;
      })}
      {ticks.map(t => <text key={t} x={x(t)} y={bottom + 20}>{clock(t)}</text>)}
      {wind && <text x={left - 6} y={17} textAnchor="end">mph</text>}
      {hasForecast && <g>
        <line x1={x(now)} x2={x(now)} y1={top - 6} y2={bottom} stroke={ink} strokeWidth="1" />
        <text x={x(now)} y={18} fontWeight="600">Now</text>
      </g>}
      {temp && metric === 'feelslike_f' && path(measured, 'tmpf', '#94a3b8')}
      {[average, ...(normals ?? [])].map((v, i) => v != null && <g key={i}>
        <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={ink} strokeDasharray="2 4" />
        <text x={left + 2} y={y(v) - 5} textAnchor="start">{i ? 'Normal' : 'Avg'} {degrees(v)}</text>
      </g>)}
      {!rain && path(measured, metric, color)}
      {future.length > 0 && path(rain ? future : futureLine, field, rain ? chance : color, true)}
      {wind && <>
        {measured.map(({ time, row }) => row.max_gust_mph != null && row.max_gust_mph > 0 &&
          <rect key={time} x="-3" y="-3" width="6" height="6" fill={gust} transform={'translate(' + x(time) + ' ' + y(row.max_gust_mph) + ') rotate(45)'} />)}
        {peakGust > 0 && <text x={x(measured.find(p => p.row.max_gust_mph === peakGust)!.time)} y={y(peakGust) - 9} fill={gust}>{Math.round(peakGust)}</text>}
        {path(future, 'max_gust_mph', gust, true)}
      </>}
      {rain && <>
        {measured.map(({ time }, i) => amounts.traces[i] ? <text key={time} x={x(time)} y={bottom - 4}>T</text> :
          !!amounts.values[i] && <rect key={time} x={x(time) - step * .32} y={y(amounts.values[i]!)} width={step * .64} height={bottom - y(amounts.values[i]!)} fill={color} rx="2" />)}
        {cumulative && path(measured.map((p, i) => ({ ...p, row: { ...p.row, precip_in: amounts.cumulative[i] } })), 'precip_in', gust)}
        {blocks.map(b => b.amount > 0 && <rect key={b.from} x={x(b.from) + 1} width={Math.max(1, x(Math.min(end, b.to)) - x(b.from) - 2)}
          y={y(b.amount)} height={bottom - y(b.amount)} fill="none" stroke={color} strokeWidth="1.6" rx="2" />)}
      </>}
      {temp && marks.map(v => {
        const time = v === last?.row[metric] ? last.time : measured.find(p => p.row[metric] === v)!.time;
        return <g key={v} transform={'translate(' + clamp(x(time), 19) + ' ' + (y(v) + (v === low ? 15 : -15)) + ')'}>
          <rect x="-17" y="-10" width="34" height="20" rx="5" fill={v === high ? '#bd3649' : v === low ? '#2575b8' : '#64748b'} />
          <text y="4" fill="white" fontWeight="600">{degrees(v)}</text>
        </g>;
      })}
      {labels.map(l => <g key={l.kind} transform={'translate(' + clamp(x(l.time), 59) + ' ' + (y(l.value) + (l.kind === 'high' ? -16 : 16)) + ')'}>
        <rect x="-57" y="-10" width="114" height="20" rx="5" fill={dark ? '#172337' : 'white'} stroke={color} />
        <text y="4" fill={color} fontWeight="600">Forecast {l.kind} {degrees(l.value)}</text>
      </g>)}
      {selection != null && <line x1={x(selection)} x2={x(selection)} y1={top} y2={bottom} stroke={ink} opacity=".6" strokeDasharray="2 3" />}
    </svg>
    <div className="tp-readout" aria-live="polite">{readout}</div>
    {rain && amounts.traces.some(Boolean) && <small>T = Trace</small>}
    {blocks.length > 0 && <div className="tp-periods">
      {blocks.filter(b => blocks.length <= 5 || b.amount > 0).map(b => <span key={b.from}>{clock(b.from)}–{clock(b.to)}{b.to > end ? ' tomorrow' : ''} · <b>{b.amount.toFixed(2)}"</b></span>)}
      {blocks.some(b => b.to > end && (blocks.length <= 5 || b.amount > 0)) && <small>Overnight amounts cover the full period and are excluded from today’s subtotal.</small>}
    </div>}
  </div>;
}
