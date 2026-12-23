// Forecast-day precipitation or snowfall: NWS amounts in their native (6-hour) periods as wide
// bars, the hourly chance of precipitation as a line. Same shell as the precipitation modal.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Droplets, Snowflake } from 'lucide-react';
import * as echarts from '../utils/echarts';
import { formatDayLabel } from '../utils/dayTiles';
import { blockHours, blocksForDay, type ForecastDetail } from '../utils/forecastRows';
import { formatStationClock } from '../utils/metarTime';
import ForecastIssued from './ForecastIssued';
import './HourlyPrecipModal.css';
import './Snowfall.css';

const hourLabel = (tsLocal: string) => {
  const h = Number(tsLocal.slice(11, 13));
  return h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`;
};
const inches = (v: number, digits = 2) => `${v.toFixed(digits)}"`;

export default function ForecastAmountsModal({ kind, detail, stationName, source, darkMode = false, onClose }: {
  kind: 'precip' | 'snow';
  detail: ForecastDetail;
  stationName: string;
  source?: string | null;
  darkMode?: boolean;
  onClose: () => void;
}) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const resize = () => setIsMobile(window.innerWidth < 768);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('resize', resize);
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('resize', resize); document.removeEventListener('keydown', key); document.body.style.overflow = overflow; };
  }, [onClose]);

  const snow = kind === 'snow';
  const rows = detail.rows;
  const blocks = snow ? detail.snowBlocks : detail.qpfBlocks;
  const perHour = useMemo(() => blockHours(rows, blocks), [rows, blocks]);
  const dayStart = rows[0]?.ts_utc, dayEnd = rows.length ? new Date(Date.parse(rows[rows.length - 1].ts_utc) + 3600000).toISOString() : undefined;
  const day = dayStart && dayEnd ? blocksForDay(blocks, dayStart, dayEnd) : { items: [], total: 0 };
  const amounts = detail.amountsShown !== false && blocks.length > 0;
  const pops = rows.map(r => r.pop_pct);
  const maxPop = Math.max(-1, ...pops.map(p => p ?? -1));
  const maxPopRow = maxPop >= 0 ? rows[pops.indexOf(maxPop)] : null;
  const wettest = day.items.reduce<typeof day.items[number] | null>((best, b) => (!best || b.amount_in > best.amount_in ? b : best), null);
  const clock = (iso: string) => formatStationClock(Date.parse(iso), detail.timezone);

  const barTop = snow ? (darkMode ? 'rgba(186, 230, 253, 0.95)' : '#38bdf8') : (darkMode ? 'rgba(96, 165, 250, 0.95)' : '#3b82f6');
  const barBottom = snow ? (darkMode ? 'rgba(56, 189, 248, 0.5)' : 'rgba(14, 165, 233, 0.4)') : (darkMode ? 'rgba(37, 99, 235, 0.5)' : 'rgba(59, 130, 246, 0.35)');
  const lineColor = darkMode ? '#a5b4fc' : '#6366f1';
  const maxAmount = Math.max(0, ...blocks.map(b => b.amount_in));
  const option = useMemo<echarts.EChartsOption>(() => ({
    backgroundColor: 'transparent',
    grid: { top: 36, right: 40, bottom: 30, left: 44 },
    legend: { top: 0, textStyle: { color: darkMode ? '#cbd5e1' : '#475569', fontSize: 11 }, itemWidth: 14, itemHeight: 8 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: darkMode ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.98)',
      borderColor: darkMode ? '#475569' : '#e2e8f0',
      textStyle: { color: darkMode ? '#e2e8f0' : '#1e293b', fontSize: 13 },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number } | undefined;
        if (!p) return '';
        const row = rows[p.dataIndex], block = perHour[p.dataIndex];
        const period = block.start && block.end ? `${clock(block.start)} – ${clock(block.end)}` : null;
        return `<div style="font-weight:600;margin-bottom:4px">${formatStationClock(Date.parse(row.ts_utc), detail.timezone)}</div>`
          + `<div>Chance: ${row.pop_pct != null ? `${Math.round(row.pop_pct)}%` : '--'}</div>`
          + (amounts && period ? `<div>${snow ? 'Snow' : 'Precip'} ${period}: ${inches(block.amount ?? 0, snow ? 1 : 2)}</div>` : '');
      },
    },
    xAxis: {
      type: 'category', data: rows.map(r => r.ts_local), axisTick: { show: false },
      axisLine: { lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
      axisLabel: { interval: 0, fontSize: isMobile ? 9 : 11, color: darkMode ? '#94a3b8' : '#64748b',
        formatter: (v: string, i: number) => (i % 6 === 0 ? hourLabel(v) : '') },
    },
    yAxis: [
      { type: 'value', min: 0, max: maxAmount > (snow ? 1 : 0.25) ? undefined : snow ? 1 : 0.25, show: amounts,
        axisLine: { show: true, lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
        splitLine: { lineStyle: { color: darkMode ? 'rgba(71, 85, 105, 0.4)' : 'rgba(203, 213, 225, 0.6)', type: 'dashed' } },
        axisLabel: { formatter: (v: number) => (v === 0 ? '0' : `${v}"`), fontSize: isMobile ? 9 : 11, color: darkMode ? '#64748b' : '#94a3b8' } },
      { type: 'value', min: 0, max: 100, splitLine: { show: false },
        axisLabel: { formatter: '{value}%', fontSize: isMobile ? 9 : 11, color: darkMode ? '#64748b' : '#94a3b8' } },
    ],
    series: [
      ...(amounts ? [{
        name: snow ? 'Snow (6-hour periods)' : 'Precip (6-hour periods)', type: 'bar' as const, barCategoryGap: '0%', yAxisIndex: 0,
        data: perHour.map(h => h.amount ?? 0),
        itemStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: barTop }, { offset: 1, color: barBottom }]), opacity: 0.85 },
        label: { show: true, position: 'top' as const, fontSize: 11, color: darkMode ? '#e2e8f0' : '#1e293b',
          formatter: (p: { dataIndex: number }) => {
            const h = perHour[p.dataIndex];
            return h.center && h.amount ? inches(h.amount, snow ? 1 : 2) : '';
          } },
      }] : []),
      { name: 'Chance', type: 'line' as const, yAxisIndex: 1, data: pops, smooth: true, showSymbol: false,
        lineStyle: { width: 2, color: lineColor }, itemStyle: { color: lineColor } },
    ],
    animationDuration: 500,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, perHour, amounts, snow, darkMode, isMobile, maxAmount, barTop, barBottom, lineColor, detail.timezone]);

  // ECharts directly, as in the snowfall modal (no dispose warning when closed quickly).
  const chartEl = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    const el = chartEl.current;
    if (!el) return;
    const instance = echarts.init(el, undefined, { renderer: 'canvas' });
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(el);
    return () => { observer.disconnect(); instance.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption(option, true); }, [option]);

  const Icon = snow ? Snowflake : Droplets;
  return createPortal(
    <div className={`precip-modal-overlay snowfall-modal-overlay ${darkMode ? 'dark' : ''}`} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="precip-modal snowfall-modal" role="dialog" aria-modal="true" aria-labelledby="forecast-amounts-title">
        <button type="button" className="precip-modal-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="precip-modal-handle" />
        <div className="precip-modal-content">
          <div className="snowfall-modal-header">
            <h2 id="forecast-amounts-title" className="snowfall-modal-title">{stationName}</h2>
            <div className="snowfall-modal-station">{snow ? 'Snowfall' : 'Precipitation'} · {formatDayLabel(detail.date)}{source && <div>Forecast for {source}</div>}</div>
            <ForecastIssued issuedAt={detail.issuedAt} timezone={detail.timezone} />
          </div>
          <div className={`precip-summary-header ${darkMode ? 'dark' : ''}`}>
            <div className="precip-total">
              <Icon size={20} className={snow ? 'snowfall-modal-flake' : 'precip-icon'} aria-hidden="true" />
              <span className="precip-total-value">{amounts ? inches(day.total, snow ? 1 : 2) : maxPop >= 0 ? `${Math.round(maxPop)}%` : '--'}</span>
              <span className="precip-total-label">{amounts ? 'expected' : 'highest chance'}</span>
            </div>
          </div>
          <div className={`snowfall-chart-card ${darkMode ? 'dark' : ''}`}>
            <div ref={chartEl} style={{ height: isMobile ? 220 : 260, width: '100%' }} />
          </div>
          <div className="snowfall-modal-stats">
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{maxPop >= 0 ? `${Math.round(maxPop)}%` : '--'}</span>
              <span className="snowfall-modal-stat-label">Highest chance{maxPopRow ? ` (${clock(maxPopRow.ts_utc)})` : ''}</span>
            </div>
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{amounts && wettest && wettest.amount_in > 0 ? inches(wettest.amount_in, snow ? 1 : 2) : '--'}</span>
              <span className="snowfall-modal-stat-label">{amounts && wettest && wettest.amount_in > 0 ? `Most in one period (${clock(wettest.start)} – ${clock(wettest.end)})` : 'Most in one period'}</span>
            </div>
          </div>
          <p className="snowfall-modal-note">
            {amounts
              ? 'NWS forecasts amounts for 6-hour periods; a period that crosses midnight counts toward each day by its hours.'
              : 'Amounts are not forecast this far ahead yet; the chance of precipitation is shown.'}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
