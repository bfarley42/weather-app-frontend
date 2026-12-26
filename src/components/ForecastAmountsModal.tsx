import { HOUR, todayRain, type TodayScope, type Reading } from '../utils/todayForecast';
import { precipLabel } from '../utils/historicalPrecipitation';
// Forecast-day precipitation or snowfall: NWS amounts in their native periods as wide
// bars, the hourly chance of precipitation as a line. Same shell as the precipitation modal.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Droplets, Snowflake } from 'lucide-react';
import * as echarts from '../utils/echarts';
import { formatDayLabel } from '../utils/dayTiles';
import { blockHours, forecastDay, forecastInches as inches, periodLabel, type ForecastDetail } from '../utils/forecastRows';
import { formatStationClock } from '../utils/metarTime';
import ForecastIssued from './ForecastIssued';
import './HourlyPrecipModal.css';
import './Snowfall.css';

const hourLabel = (tsLocal: string) => {
  const h = Number(tsLocal.slice(11, 13));
  return (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
};

export default function ForecastAmountsModal({ kind, detail, stationName, source, darkMode = false, onClose }: {
  kind: 'precip' | 'snow';
  detail: ForecastDetail;
  stationName: string;
  source?: string | null;
  darkMode?: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; };
  }, [onClose]);

  return createPortal(
    <div className={`precip-modal-overlay snowfall-modal-overlay ${darkMode ? 'dark' : ''}`} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="precip-modal snowfall-modal" role="dialog" aria-modal="true" aria-labelledby="forecast-amounts-title">
        <button type="button" className="precip-modal-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="precip-modal-handle" />
        <div className="precip-modal-content">
          <AmountsChart detail={detail} date={detail.date} timezone={detail.timezone} snow={kind === 'snow'}
            stationName={stationName} source={source} darkMode={darkMode} />
        </div>
      </div>
    </div>, document.body,
  );
}

export function TodayAmounts({ scope, readings, stationName, darkMode, cumulative }: {
  scope: TodayScope; readings: Reading[]; stationName: string; darkMode: boolean; cumulative: boolean;
}) {
  const today = useMemo(() => todayRain(scope, readings), [scope, readings]);
  return <AmountsChart detail={today.grid} date={scope.date} timezone={scope.timezone} today={today}
    stationName={stationName} darkMode={darkMode} cumulative={cumulative} />;
}

function AmountsChart({ detail, date, timezone, today, stationName, source, darkMode, snow = false, cumulative }: {
  detail: ForecastDetail | null; date: string; timezone: string; today?: ReturnType<typeof todayRain>;
  stationName: string; source?: string | null; darkMode: boolean; snow?: boolean; cumulative?: boolean;
}) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const resize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const height = isMobile ? 220 : 260;
  const { option, amounts, day, maxPop, maxPopRow, wettest, clock } = useMemo(() => {
    const rows = today?.rows ?? detail?.rows ?? [];
    const blocks = (snow ? detail?.snowBlocks : detail?.qpfBlocks) ?? [];
    const day = today ? {
      total: today.expected, items: today.blocks.map(b => ({
        start: new Date(b.from).toISOString(), end: new Date(Math.min(today.end, b.to)).toISOString(),
        share: b.amount, amount_in: b.original,
      })),
    } : forecastDay(blocks, date, timezone);
    const perHour = blockHours(rows, day.items.map(b => ({ ...b, amount_in: b.share })));
    const amounts = detail?.amountsShown !== false && day.items.length > 0;
    const periods = periodLabel(blocks);
    const pops = today ? today.rows.map(r => r.forecast ? today.groups[r.group].chance : null) : rows.map(r => r.pop_pct);
    const raw = rows.map(r => r.pop_pct);
    const maxPop = Math.max(-1, ...pops.map(p => p ?? -1));
    const maxPopRow = maxPop >= 0 ? rows[raw.indexOf(maxPop)] : null;
    const wettest = day.items.reduce<typeof day.items[number] | null>((best, b) => (!best || b.share > best.share ? b : best), null);
    const clock = (iso: string) => formatStationClock(Date.parse(iso), timezone);

    const barTop = snow ? (darkMode ? 'rgba(186, 230, 253, 0.95)' : '#38bdf8') : (darkMode ? 'rgba(96, 165, 250, 0.95)' : '#3b82f6');
    const barBottom = snow ? (darkMode ? 'rgba(56, 189, 248, 0.5)' : 'rgba(14, 165, 233, 0.4)') : (darkMode ? 'rgba(37, 99, 235, 0.5)' : 'rgba(59, 130, 246, 0.35)');
    const lineColor = darkMode ? '#a5b4fc' : '#6366f1';
    const maxAmount = Math.max(0, ...day.items.map(b => b.share), ...(today?.groups.map(g => g.amount ?? 0) ?? []),
      cumulative ? today?.total ?? 0 : 0);
    const ceiling = Math.max(snow ? 1 : .25, Math.ceil(maxAmount * 4) / 4);
    const forecastColor = new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: barTop }, { offset: 1, color: barBottom }]);
    const measuredColor = darkMode ? '#3b82f6' : '#2563eb';

    const label = (value: number, index: number) => {
      if (value + Number.EPSILON < .01) return '';
      const near = pops.slice(Math.max(0, index - 1), index + 2).filter((v): v is number => v != null);
      const labelY = value / ceiling * 100 + 11 / (height - 66) * 100;
      if (near.length && Math.min(...near) - 6 < labelY && Math.max(...near) + 6 > labelY) return '';
      return inches(value, snow ? 1 : 2);
    };
    const labelStyle = { show: true, textBorderColor: darkMode ? '#1e293b' : '#fff', textBorderWidth: 2, position: 'top' as const, fontSize: 11, color: darkMode ? '#e2e8f0' : '#1e293b' };
    const option: echarts.EChartsOption = {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 40, bottom: 30, left: 44 },
      legend: { top: 0, textStyle: { color: darkMode ? '#cbd5e1' : '#475569', fontSize: 11 }, itemWidth: 14, itemHeight: 8 },
      tooltip: {
        confine: true, axisPointer: { type: 'none' },
        trigger: 'axis',
        backgroundColor: darkMode ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.98)',
        borderColor: darkMode ? '#475569' : '#e2e8f0',
        textStyle: { color: darkMode ? '#e2e8f0' : '#1e293b', fontSize: 13 },
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number } | undefined;
          if (!p) return '';
          if (today) {
            const group = today.groups[today.rows[p.dataIndex].group];
            const details = group.hours.map(h => hourLabel(h.ts_local) + ' · ' + (h.forecast
              ? 'Forecast ' + (h.pop_pct == null ? 'unavailable' : h.pop_pct + '%')
              : h.measured == null ? 'No report' : precipLabel(h.measured)));
            const periods = today.blocks.filter(b => group.hours.some(h => Date.parse(h.ts_utc) >= b.from && Date.parse(h.ts_utc) < b.to));
            for (const b of periods) details.push(clock(new Date(b.sourceStart).toISOString()) + '–' +
              clock(new Date(b.to).toISOString()) + ': ' + inches(b.original) + ' expected');
            return details.join('<br/>');
          }
          const row = rows[p.dataIndex], block = perHour[p.dataIndex];
          const period = block.start && block.end ? `${clock(block.start)} – ${clock(block.end)}` : null;
          return `<div style="font-weight:600;margin-bottom:4px">${clock(row.ts_utc)}</div>`
            + `<div>Chance: ${row.pop_pct != null ? `${row.pop_pct}%` : '--'}</div>`
            + (amounts && period ? `<div>${snow ? 'Snow' : 'Precip'} ${period}: ${inches(day.items.find(b => b.start === block.start)!.amount_in, snow ? 1 : 2)} expected</div>` : '');
        },
      },
      xAxis: {
        type: 'category', data: rows.map(r => r.ts_local), axisTick: { show: false },
        axisLine: { lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
        axisLabel: { interval: 0, fontSize: isMobile ? 9 : 11, color: darkMode ? '#94a3b8' : '#64748b',
          formatter: (v: string, i: number) => (i % 6 === 0 ? hourLabel(v) : '') },
      },
      yAxis: [
        { type: 'value', min: 0, max: ceiling, show: !!today || amounts,
          axisLine: { show: true, lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
          splitLine: { lineStyle: { color: darkMode ? 'rgba(71, 85, 105, 0.4)' : 'rgba(203, 213, 225, 0.6)', type: 'dashed' } },
          axisLabel: { formatter: (v: number) => (v === 0 ? '0' : `${v}"`), fontSize: isMobile ? 9 : 11, color: darkMode ? '#64748b' : '#94a3b8' } },
        { type: 'value', min: 0, max: 100, show: maxPop >= 0, splitLine: { show: false },
          axisLabel: { formatter: '{value}%', fontSize: isMobile ? 9 : 11, color: darkMode ? '#64748b' : '#94a3b8' } },
      ],
      series: [
        ...(today ? [{
          type: 'bar' as const, name: 'Measured', barCategoryGap: '0%', barGap: '-100%', barMinHeight: 4, barWidth: '110%', emphasis: { disabled: true },
          data: today.rows.map(h => {
            const g = today.groups[h.group];
            return h.forecast ? null : g.amount || (g.trace ? 0 : null);
          }),
          itemStyle: { color: measuredColor },
          labelLayout: { hideOverlap: true },
          label: { ...labelStyle, formatter: (p: { dataIndex: number }) => {
            const h = today.rows[p.dataIndex], g = today.groups[h.group];
            return h === g.observed[Math.floor((g.observed.length - 1) / 2)] ? label(g.amount ?? 0, p.dataIndex) : '';
          } },
        }] : []),
        ...(amounts ? [{
          name: today ? 'Forecast' : (snow ? 'Snow' : 'Precip') + ' (' + periods + ')', type: 'bar' as const, barCategoryGap: '0%', barGap: '-100%', yAxisIndex: 0,
          barWidth: today ? '110%' : '100%', emphasis: { disabled: true },
          data: perHour.map(h => h.amount || null),
          itemStyle: { color: today ? (darkMode ? '#80adde' : '#60a5fa') : forecastColor, opacity: today ? 1 : 0.85 },
          labelLayout: { hideOverlap: true },
          label: { ...labelStyle,
            formatter: (p: { dataIndex: number }) => {
              const h = perHour[p.dataIndex];
              return h.center && h.amount ? label(h.amount, p.dataIndex) : '';
            } },
        }] : []),
        ...(today && cumulative ? [{ name: 'Cumulative', type: 'line' as const, data: today.rows.map(r => r.cumulative),
          showSymbol: false, lineStyle: { color: '#fba45b' } }] : []),
        ...(maxPop >= 0 || amounts ? [{
          name: maxPop >= 0 ? 'Chance' : '', type: 'line' as const, yAxisIndex: 1, data: pops, smooth: true, showSymbol: false, emphasis: { disabled: true },
          lineStyle: { width: 2, color: lineColor, type: today ? 'dashed' as const : 'solid' as const }, itemStyle: { color: lineColor },
          markLine: today ? { silent: true, symbol: 'none', lineStyle: { type: 'solid' as const, width: 1, color: darkMode ? '#cbd5e1' : '#475569' },
            label: { formatter: 'Now', fontSize: 10, textBorderWidth: 0, color: darkMode ? '#cbd5e1' : '#475569' }, data: [{ xAxis: Math.min(rows.length - 1, (today.boundary - today.start) / HOUR) }] } : undefined,
        }] : []),
      ],
      animationDuration: 500,
    };
    return { option, amounts, day, maxPop, maxPopRow, wettest, clock };
  }, [today, detail, date, timezone, snow, darkMode, isMobile, cumulative, height]);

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
  return <>
          <div className="snowfall-modal-header">
            <h2 id="forecast-amounts-title" className="snowfall-modal-title">{stationName}</h2>
            <div className="snowfall-modal-station">{snow ? 'Snowfall' : 'Precipitation'} · {formatDayLabel(date)}{source && <div>Forecast for {source}</div>}</div>
            {detail && <ForecastIssued issuedAt={detail.issuedAt} timezone={timezone} />}
          </div>
          {today ? <div className="snowfall-modal-stats">
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{precipLabel(today.total, today.trace)}</span>
              <span className="snowfall-modal-stat-label">So far today</span>
            </div>
            {today.hasForecast && <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{today.expected == null ? 'Unavailable' : inches(today.expected)}</span>
              <span className="snowfall-modal-stat-label">Expected later today</span>
            </div>}
          </div> : <div className={`precip-summary-header ${darkMode ? 'dark' : ''}`}>
            <div className="precip-total">
              <Icon size={20} className={snow ? 'snowfall-modal-flake' : 'precip-icon'} aria-hidden="true" />
              <span className="precip-total-value">{amounts ? inches(day.total ?? 0, snow ? 1 : 2) : maxPop >= 0 ? `${Math.round(maxPop)}%` : '--'}</span>
              <span className="precip-total-label">{amounts ? 'expected' : 'highest chance'}</span>
            </div>
          </div>}
          <div className={`snowfall-chart-card ${darkMode ? 'dark' : ''}`} style={{ height: 'auto' }}>
            <div ref={chartEl} style={{ height, width: '100%' }} />
          </div>
          {(!today || today.hasForecast) && <div className="snowfall-modal-stats">
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{maxPop >= 0 ? `${Math.round(maxPop)}%` : '--'}</span>
              <span className="snowfall-modal-stat-label">Highest chance{maxPopRow ? ` (${clock(maxPopRow.ts_utc)})` : ''}</span>
            </div>
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{amounts && wettest && wettest.share > 0 ? inches(wettest.share, snow ? 1 : 2) : '--'}</span>
              <span className="snowfall-modal-stat-label">{amounts && wettest && wettest.share > 0 ? `Most in one period (${clock(wettest.start)} – ${clock(wettest.end)})` : 'Most in one period'}</span>
            </div>
          </div>}
          {!today && !amounts && <p className="snowfall-modal-note">Only the chance of precipitation is available.</p>}
  </>;
}
