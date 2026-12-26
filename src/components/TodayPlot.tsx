import { formatDayLabel } from '../utils/dayTiles';
import { forecastInches } from '../utils/forecastRows';
import ForecastIssued from './ForecastIssued';
import './Snowfall.css';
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
  const top = rain && compact ? 40 : 34, bottom = height - 30;
  const x = (t: number) => left + (right - left) * (t - start) / (end - start);
  const clamp = (pos: number, pad: number) => Math.max(pad, Math.min(width - pad, pos));
  const step = x(start + HOUR) - left;
  const ink = dark ? '#cbd5e1' : '#475569';
  const grid = dark ? '#364356' : '#e2e8f0';
  const color = wind ? (dark ? '#22d3ee' : '#07849c') : rain ? (dark ? '#3b82f6' : '#2563eb')
    : metric === 'feelslike_f' ? (dark ? '#ff955c' : '#db521d') : (dark ? '#34d399' : '#ae3434');
  const gust = dark ? '#fba45b' : '#c35508';
  const chance = dark ? '#a5b4fc' : '#6366f1';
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
    // Cubic segments pass through the samples. Keep gaps and all hit tests on the raw data.
    const joined = (i: number) => i > 0 && i < valid.length &&
      (valid[i].time - valid[i - 1].time <= HOUR || (dashed && i === 1 && valid[0] === last));
    const coords = valid.map(p => ({ x: x(p.time), y: scale(p.row[key]!) }));
    const d = coords.map((p, i) => {
      if (!joined(i)) return 'M' + p.x + ' ' + p.y;
      const prev = coords[i - 1], dx = (p.x - prev.x) / 3;
      const slope = (j: number) => {
        const a = joined(j) ? coords[j].y - coords[j - 1].y : 0;
        const b = joined(j + 1) ? coords[j + 1].y - coords[j].y : 0;
        return a * b > 0 ? Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)) / 3 : 0;
      };
      return 'C' + [prev.x + dx, prev.y + slope(i - 1), p.x - dx, p.y - slope(i), p.x, p.y].join(' ');
    }).join(' ');
    return <g fill={stroke}>
      {key === 'pop_pct' && <path d={d} fill="none" stroke={dark ? '#222c54' : '#fff'} strokeWidth={3.6} strokeDasharray="5 4" />}
      <path d={d} fill="none" stroke={stroke} strokeWidth={2.3} strokeDasharray={dashed ? '5 4' : undefined} />
      {coords.map((p, i) => !joined(i) && !joined(i + 1) &&
        <line key={i} x1={p.x - 3} x2={p.x + 3} y1={p.y} y2={p.y} stroke={stroke} strokeWidth="2" />)}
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
  rain ? predicted ? active?.row.pop_pct != null && active.row.pop_pct + '% chance'
    : active && precipLabel(active.row.precip_in)
    : active && active.row[metric] != null && (wind ? Math.round(active.row[metric]!) + ' mph' : degrees(active.row[metric]!)),
  rain && cumulative && selectedIndex >= 0 &&
  amounts.cumulative[selectedIndex] != null && 'Cumulative ' + precipLabel(amounts.cumulative[selectedIndex]),
  wind && active?.row.max_gust_mph != null && 'Gust ' + Math.round(active.row.max_gust_mph) + ' mph',
  activeBlock && clock(activeBlock.from) + '–' + clock(activeBlock.to) + ': ' + forecastInches(activeBlock.original) + ' expected',
  ].filter(Boolean).join(' · ');
  const choices = [...new Set([...combined.map(p => p.time), ...blocks.map(b => b.from)])].sort((a, b) => a - b);
  function pick(px: number) {
    const period = blocks.find(b => x(b.from) <= px && px < x(b.to));
    if (period) {
      const hour = future.find(p => x(p.time) <= px && px < x(p.time) + step && p.time >= period.from);
      select(hour?.time ?? period.from);
      return;
    }
    if (choices.length) select(choices.reduce((a, b) => Math.abs(x(a) - px) < Math.abs(x(b) - px) ? a : b));
  }
  // Stack only adjacent amount labels that would otherwise overlap.
  const rainLabels: { x: number; y: number }[] = [];
  if (rain) measured.forEach(({ time }, i) => {
    const amount = amounts.values[i];
    if (!amount) return;
    const cx = x(time);
    let cy = Math.min(bottom - 4, y(amount)) - 6;
    while (rainLabels.some(p => Math.abs(cx - p.x) < 34 && Math.abs(cy - p.y) < 13)) cy -= 13;
    rainLabels[i] = { x: cx, y: cy };
  });
  const peakChance = rain ? [...future].sort((a, b) => b.row.pop_pct! - a.row.pop_pct!)[0] : undefined;
  const wettest = [...blocks].sort((a, b) => b.amount - a.amount)[0];
  const stat = (value: string, label: string) => <div className={'snowfall-modal-stat' + (dark ? ' dark' : '')}>
    <span className="snowfall-modal-stat-value">{value}</span>
    <span className="snowfall-modal-stat-label">{label}</span>
  </div>;
  const peakGust = Math.max(...measured.map(p => p.row.max_gust_mph ?? 0));
  const futureLine = last && future.length ? [last, ...future] : future;
  return <div ref={root} className={'today-plot' + (dark ? ' dark' : '')} style={{ color: ink }}>
    {title && <div className="snowfall-modal-header">
      <h2 className="snowfall-modal-title">{title}</h2>
      <div className="snowfall-modal-station">{rain ? 'Precipitation' : 'Temperature'} · {formatDayLabel(scope.date)}</div>
    </div>}
    {!wind && hasForecast && <ForecastIssued issuedAt={scope.detail?.issuedAt ?? null} timezone={timezone} />}
    {rain && <div className="snowfall-modal-stats">
      {stat(precipLabel(amounts.total, amounts.traces.some(Boolean)), 'So far today')}
      {hasForecast && stat(expected == null ? 'Unavailable' : forecastInches(expected), 'Expected later today')}
    </div>}
    <div className={'snowfall-chart-card tp-chart' + (dark ? ' dark' : '')}>
    <div className="tp-key">
      <span><i style={rain ? { background: color, height: 9, border: 0 } : { borderColor: color }} />Measured</span>
      {hasForecast && <span><i style={{ borderColor: rain ? chance : color, borderTopStyle: 'dashed' }} />Forecast{rain && future.length ? ' chance' : ''}</span>}
      {wind && combined.some(p => p.row.max_gust_mph != null) && <span style={{ color: gust }}>◆ Gusts</span>}
      {rain && cumulative && <span style={{ color: gust }}><i style={{ borderColor: gust }} />Cumulative</span>}
      {rain && blocks.length > 0 && <span><i style={{ background: '#93c5fd', height: 9, border: 0 }} />Forecast amount</span>}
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
          <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={grid} strokeDasharray="4 4" opacity=".6" />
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
      {wind && <>
        {measured.map(({ time, row }) => row.max_gust_mph != null && row.max_gust_mph > 0 &&
          <rect key={time} x="-3" y="-3" width="6" height="6" fill={gust} transform={'translate(' + x(time) + ' ' + y(row.max_gust_mph) + ') rotate(45)'} />)}
        {peakGust > 0 && <text x={x(measured.find(p => p.row.max_gust_mph === peakGust)!.time)} y={y(peakGust) - 9} fill={gust}>{Math.round(peakGust)}</text>}
        {path(future, 'max_gust_mph', gust, true)}
      </>}
      {!rain && future.length > 0 && path(futureLine, field, color, true)}
      {rain && <>
        {measured.map(({ time }, i) => {
          const amount = amounts.values[i];
          if (!amount && !amounts.traces[i]) return null;
          const h = amount ? Math.max(4, bottom - y(amount)) : 4;
          return <g key={time}>
            <rect x={x(time) - step * .34} y={bottom - h} width={step * .68} height={h} fill={color} rx="1" />
            {!!amount && <text x={x(time)} y={rainLabels[i].y}>{precipLabel(amount)}</text>}
          </g>;
        })}
        {blocks.map(b => b.amount > 0 && <g key={b.from}>
          <rect x={x(b.from) + 1} width={Math.max(1, x(Math.min(end, b.to)) - x(b.from) - 2)}
            y={y(b.amount)} height={bottom - y(b.amount)} fill={dark ? '#93c5fd' : '#60a5fa'} opacity=".8" rx="2" />
        </g>)}
        {future.length > 0 && path(future, 'pop_pct', chance, true)}
        {blocks.map(b => b.amount > 0 && <g key={b.from + '-label'}>
          <text stroke={dark ? '#1e293b' : 'white'} strokeWidth="3" paintOrder="stroke" x={Math.min(right - 18, x((b.from + Math.min(end, b.to)) / 2))} y={y(b.amount) - 6}>{forecastInches(b.amount)}</text>
        </g>)}
        {cumulative && path(measured.map((p, i) => ({ ...p, row: { ...p.row, precip_in: amounts.cumulative[i] } })), 'precip_in', gust)}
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
    {(!rain || selection != null) && <div className="tp-readout" aria-live="polite">{readout}</div>}
    </div>
    {rain && hasForecast && <div className="snowfall-modal-stats">
      {peakChance && stat(peakChance.row.pop_pct + '%', 'Highest chance\n(' + clock(peakChance.time) + ')')}
      {wettest && stat(forecastInches(wettest.amount), wettest.amount ? 'Most in one period\n(' + clock(wettest.from) + '–' + clock(Math.min(end, wettest.to)) + ')' : 'Most in one period')}
    </div>}
  </div>;
}
