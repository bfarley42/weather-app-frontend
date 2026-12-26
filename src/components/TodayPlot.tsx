import { useChartReveal } from './useChartReveal';
import { chartDuration } from '../utils/chartMotion';
import { formatDayLabel } from '../utils/dayTiles';
import ForecastIssued from './ForecastIssued';
import './Snowfall.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HOUR, hourFormatter, temperatureReadout, temperatureScale, todayPlot, type Metric, type Reading, type TodayScope } from '../utils/todayForecast';
import './TodayPlot.css';

interface Props {
  scope: TodayScope;
  rows: Reading[];
  metric: Exclude<Metric, 'precip_in'>;
  dark: boolean;
  title?: string;
  average?: number | null;
  normals?: (number | null)[];
}

type Point = { time: number; row: Reading };
const degrees = (n: number) => Math.round(n) + '°';

export default function TodayPlot({ scope, rows, metric, dark, title, average, normals }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(340);
  const [selection, select] = useState<number>();
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(Math.round(entry.contentRect.width)));
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  const { now, timezone } = scope;
  const { start, end, measured, future, hasForecast, last, high, low, marks, labels } = useMemo(
    () => todayPlot(scope, rows, metric), [scope, rows, metric]);
  const wind = metric === 'avg_wspd_mph';
  useChartReveal(root, scope.date + metric, wind ? chartDuration.wind : chartDuration.temperature);
  const fraction = (time: number) => (time - start) / (end - start);
  const temp = !wind;
  const feels = metric === 'feelslike_f';
  const gray = dark ? '#b5c1d1' : '#8493a8';
  const clock = useMemo(() => hourFormatter(timezone).format, [timezone]);
  const compact = width < 500;
  const height = compact ? 242 : 300;
  const left = 34, right = width - 23;
  const top = 34, bottom = height - 30;
  const x = (t: number) => left + (right - left) * (t - start) / (end - start);
  const clamp = (pos: number, pad: number) => Math.max(pad, Math.min(width - pad, pos));
  const ink = dark ? '#cbd5e1' : '#475569';
  const grid = dark ? '#364356' : '#e2e8f0';
  const color = wind ? (dark ? '#22d3ee' : '#07849c')
    : metric === 'feelslike_f' ? (dark ? '#ff955c' : '#db521d') : (dark ? '#34d399' : '#ae3434');
  const gust = dark ? '#fba45b' : '#c35508';
  const combined = [...measured, ...future];
  const axisValues = [...combined.flatMap(p => [p.row[metric], wind ? p.row.max_gust_mph : p.row.tmpf]), ...(normals ?? []), average];
  const values = axisValues.filter((v): v is number => v != null);
  const { floor, interval, count } = wind
    ? { floor: 0, interval: Math.ceil(Math.max(4, ...values) / 4), count: 4 }
    : temperatureScale(values);
  const y = (v: number) => bottom - (bottom - top) * (v - floor) / (count * interval);
  const path = (points: Point[], key: keyof Omit<Reading, 'ts_local' | 'ts_utc'>, stroke: string, dashed = false) => {
    const valid = points.filter(p => p.row[key] != null);
    // Cubic segments pass through the samples. Keep gaps and all hit tests on the raw data.
    const joined = (i: number) => i > 0 && i < valid.length &&
      (valid[i].time - valid[i - 1].time <= HOUR || (dashed && i === 1 && measured.includes(valid[0])));
    const coords = valid.map(p => ({ x: x(p.time), y: y(p.row[key]!) }));
    // The final forecast bucket extends to midnight, without adding a tappable sample.
    if (temp && dashed && valid.at(-1)?.time === end - HOUR) coords.push({ x: right, y: coords.at(-1)!.y });
    const d = coords.map((p, i) => {
      if (i === valid.length) return 'L' + p.x + ' ' + p.y;
      if (!joined(i)) return 'M' + p.x + ' ' + p.y;
      if (temp && dashed && i === 1 && measured.includes(valid[0])) return 'L' + p.x + ' ' + p.y;
      const prev = coords[i - 1], dx = (p.x - prev.x) / 3;
      const slope = (j: number) => {
        const a = joined(j) ? coords[j].y - coords[j - 1].y : 0;
        const b = joined(j + 1) ? coords[j + 1].y - coords[j].y : 0;
        return a * b > 0 ? Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)) / 3 : 0;
      };
      return 'C' + [prev.x + dx, prev.y + slope(i - 1), p.x - dx, p.y - slope(i), p.x, p.y].join(' ');
    }).join(' ');
    return <g fill={stroke}>
      <path d={d} fill="none" stroke={stroke} strokeWidth={stroke === gray ? 1.7 : 2.3} strokeDasharray={dashed ? '5 4' : undefined} />
      {coords.map((p, i) => i < valid.length && !joined(i) && !joined(i + 1) &&
        <line key={i} x1={p.x - 3} x2={p.x + 3} y1={p.y} y2={p.y} stroke={stroke} strokeWidth="2" />)}
    </g>;
  };
  const ticks = Array.from({ length: Math.round((end - start) / HOUR) + 1 }, (_, i) => start + i * HOUR)
    .filter(t => t === start || t === end || (t - start >= 3 * HOUR && end - t >= 3 * HOUR &&
      Number(clock(t).split(' ')[0]) % (compact ? 6 : 3) === 0));
  const activeTime = (combined.some(p => p.time === selection) ? selection : undefined) ?? last?.time ?? future[0]?.time;
  const active = combined.find(p => p.time === activeTime);
  const predicted = !!active && future.includes(active);
  const readout = !active ? 'No readings yet' : temp
    ? temperatureReadout(clock(active.time), active.row, feels, predicted)
    : [clock(active.time), predicted ? 'Forecast' : 'Measured',
      active.row.avg_wspd_mph != null && Math.round(active.row.avg_wspd_mph) + ' mph',
      active.row.max_gust_mph != null && 'Gust ' + Math.round(active.row.max_gust_mph) + ' mph',
    ].filter(Boolean).join(' · ');
  const choices = [...new Set(combined.map(p => p.time))].sort((a, b) => a - b);
  function pick(px: number) {
    if (choices.length) select(choices.reduce((a, b) => Math.abs(x(a) - px) < Math.abs(x(b) - px) ? a : b));
  }
  const peakGust = Math.max(...measured.map(p => p.row.max_gust_mph ?? 0));
  const lastActual = measured.filter(p => p.row.tmpf != null).at(-1);
  const actualLine = lastActual ? [lastActual, ...future] : future;
  const futureLine = last && future.length ? [last, ...future] : future;
  return <div ref={root} className={'today-plot' + (dark ? ' dark' : '')} style={{ color: ink }}>
    {title && <div className="snowfall-modal-header">
      <h2 className="snowfall-modal-title">{title}</h2>
      <div className="snowfall-modal-station">Temperature · {formatDayLabel(scope.date)}</div>
    </div>}
    {!wind && hasForecast && <ForecastIssued issuedAt={scope.detail?.issuedAt ?? null} timezone={timezone} />}
    <div className={'snowfall-chart-card tp-chart' + (dark ? ' dark' : '')}>
    <div className="tp-key">
      {temp && <span><i style={{ borderColor: color }} />{feels ? 'Feels like' : 'Temperature'}</span>}
      {feels && <span><i style={{ borderColor: gray }} />Temperature</span>}
      {wind && <span><i style={{ borderColor: color }} />Measured</span>}
      {hasForecast && <span><i className="tp-dashed" style={{ color: wind ? color : ink }} />Forecast</span>}
      {wind && combined.some(p => p.row.max_gust_mph != null) && <span style={{ color: gust }}>◆ Gusts</span>}
    </div>
    <svg viewBox={'0 0 ' + width + ' ' + height} role="slider" tabIndex={0} aria-label="Hourly weather"
      aria-valuemin={0} aria-valuemax={Math.max(0, choices.length - 1)} aria-valuenow={Math.max(0, choices.indexOf(activeTime!))} aria-valuetext={readout}
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); select(choices[Math.min(choices.length - 1, Math.max(0, choices.indexOf(activeTime!) + (e.key === 'ArrowRight' ? 1 : -1)))]); } }}
      onPointerDown={e => pick(e.clientX - e.currentTarget.getBoundingClientRect().left)}
      onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) pick(e.clientX - e.currentTarget.getBoundingClientRect().left); }}>
      {hasForecast && <rect x={x(now)} y={top} width={right - x(now)} height={bottom - top} fill={color} opacity=".045" />}
      {Array.from({ length: count + 1 }, (_, i) => i).map(i => {
        const v = floor + i * interval;
        return <g key={i}>
          <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={grid} strokeDasharray="4 4" opacity=".6" />
          <text x={left - 6} y={y(v) + 4} textAnchor="end">{wind ? v : degrees(v)}</text>
        </g>;
      })}
      {ticks.map(t => <text key={t} x={x(t)} y={bottom + 20}>{clock(t)}</text>)}
      {wind && <text x={left - 6} y={17} textAnchor="end">mph</text>}
      {hasForecast && <g data-reveal={fraction(now)}>
        <line x1={x(now)} x2={x(now)} y1={top - 6} y2={bottom} stroke={ink} strokeWidth="1" />
        <text x={x(now)} y={18} fontWeight="600">Now</text>
      </g>}
      <g data-sweep="">
      {feels && path(measured, 'tmpf', gray)}
      {feels && future.length > 0 && path(actualLine, 'tmpf', gray, true)}
      {[average, ...(normals ?? [])].map((v, i) => v != null && <g key={i}>
        <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={ink} strokeDasharray="2 4" />
        <text data-reveal="0" x={left + 2} y={y(v) - 5} textAnchor="start">{i ? 'Normal' : 'Avg'} {degrees(v)}</text>
      </g>)}
      {path(measured, metric, color)}
      {wind && <>
        {measured.map(({ time, row }) => row.max_gust_mph != null && row.max_gust_mph > 0 &&
          <rect key={time} x="-3" y="-3" width="6" height="6" fill={gust} transform={'translate(' + x(time) + ' ' + y(row.max_gust_mph) + ') rotate(45)'} />)}
        {peakGust > 0 && <text data-reveal={fraction(measured.find(p => p.row.max_gust_mph === peakGust)!.time)} x={x(measured.find(p => p.row.max_gust_mph === peakGust)!.time)} y={y(peakGust) - 9} fill={gust}>{Math.round(peakGust)}</text>}
        {path(future, 'max_gust_mph', gust, true)}
      </>}
      {future.length > 0 && path(futureLine, metric, color, true)}
      </g>
      {selection != null && <line x1={x(selection)} x2={x(selection)} y1={top} y2={bottom} stroke={ink} opacity=".45" strokeDasharray="2 3" />}
      {temp && marks.map(v => {
        const time = v === last?.row[metric] ? last.time : measured.find(p => p.row[metric] === v)!.time;
        return <g key={v} data-reveal={fraction(time)} transform={'translate(' + clamp(x(time), 19) + ' ' + (y(v) + (v === low ? 15 : -15)) + ')'}>
          <rect x="-17" y="-10" width="34" height="20" rx="5" fill={v === high ? '#bd3649' : v === low ? '#2575b8' : '#64748b'} />
          <text y="4" fill="white" fontWeight="600">{degrees(v)}</text>
        </g>;
      })}
      {labels.map(l => {
        const cx = clamp(x(l.time), 65);
        const highLabel = l.kind === 'high';
        // Reserve room above both curves so a feels-like badge cannot hide the join.
        const cy = feels && highLabel
          ? Math.min(y(l.value), ...combined.flatMap(p => p.row.tmpf != null && Math.abs(x(p.time) - cx) < 78 ? [y(p.row.tmpf)] : [])) - 16
          : y(l.value) + (highLabel ? -16 : 16);
        return <g key={l.kind} data-reveal={fraction(l.time)}>
          {feels && <line x1={x(l.time)} x2={x(l.time)} y1={cy} y2={y(l.value)} stroke={color} strokeDasharray="2 3" />}
          <rect x={cx - 63} y={cy - 10} width="126" height="20" rx="5" fill={dark ? '#172337' : 'white'} stroke={color} />
          <text x={cx} y={cy + 4} fill={color} fontWeight="600">{feels ? 'Feels-like' : 'Forecast'} {l.kind} {degrees(l.value)}</text>
        </g>;
      })}
    </svg>
    <div className="tp-readout" aria-live="polite">{readout}</div>
    </div>
  </div>;
}
