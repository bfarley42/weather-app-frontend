import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Snowflake } from 'lucide-react';
import * as echarts from '../utils/echarts';
import { fetchSnowfall } from '../api/snowfall';
import {
  confidenceLabel, inches, NETWORK_LABEL, reportLine, seasonStart, snowPlot, snowTotalText, snowAmount, snowBars, snowRange, sourceLabel,
  STATUS_LABEL, type SnowCredit, type SnowfallDay,
} from '../utils/snowfall';
import { estimateAmount, estimateSource, type SnowSoFar } from '../utils/snowSoFar';
import SnowSoFarChart from './SnowSoFarChart';
import './HourlyPrecipModal.css';
import './Snowfall.css';

interface Props {
  recentDays?: SnowfallDay[];
  seen: Set<string>;
  seenText?: string;
  headlineDate: string;
  stationId: string;
  /** The stored (measured) day; null when only an estimate is available. */
  day: SnowfallDay | null;
  /** The day shown (YYYY-MM-DD): the 14-day chart and the season total end here. */
  date: string;
  /** Yesterday before its measured value is in. */
  estimate?: SnowSoFar | null;
  /** Today so far (estimated), with its hour-by-hour chart. */
  soFar?: SnowSoFar | null;
  /** Snow is falling now, from the one current observation the hero and the card use. */
  snowingNow?: boolean;
  credits: SnowCredit[];
  note: string;
  source?: string | null;
  stationName: string;
  dateLabel: string;
  darkMode: boolean;
  onClose: () => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;

/** Snowfall for one day, styled like the precipitation modal: the last 14 days, the
 *  season so far, snow depth, then who measured it and the credits. */
export default function SnowfallModal({ source, stationId, day, date, recentDays, seen, seenText, headlineDate, estimate = null, soFar = null, snowingNow = false, credits, note, stationName, dateLabel,
  darkMode, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const start = seasonStart(date);
  const [season, setSeason] = useState<{ key: string; days: SnowfallDay[] | null } | null>(null);
  const seasonKey = `${stationId}|${start}|${date}`;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onResize = () => setIsMobile(window.innerWidth < 768);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.body.style.overflow = '';
      opener?.focus?.();
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    fetchSnowfall(stationId, start, date)
      .then(r => { if (active) setSeason({ key: seasonKey, days: r.days }); })
      .catch(() => { if (active) setSeason({ key: seasonKey, days: null }); });
    return () => { active = false; };
  }, [stationId, start, date, seasonKey]);

  const seasonDays = season?.key === seasonKey ? season.days : undefined;   // undefined: loading; null: failed
  const bars = useMemo(() => snowBars(recentDays ?? seasonDays ?? (day ? [day] : []), date).map(b => {
    const estimated = b.date === headlineDate ? estimate ?? soFar : null;
    const plotted = estimated?.total_in ? { ...b, inches: estimated.total_in } : b;
    const source = recentDays?.find(d => d.date === b.date)?.source;
    const plot = snowPlot(plotted, seen.has(b.date), b.date === headlineDate && !!seenText?.startsWith('Flurries'));
    return { ...plotted, ...plot, labelText: estimated?.total_in ? estimateAmount(estimated.total_in) + ' estimated'
      : b.inches && source && source !== 'station' ? plot.labelText + ' estimated' : plot.labelText };
  }), [recentDays, seasonDays, day, date, estimate, soFar, seen, seenText, headlineDate]);
  const seasonLabel = seasonDays ? snowTotalText(seasonDays, start, date) : '--';
  const total = seasonLabel === '0.0"' && bars.some(b => b.unmeasured) ? '--' : seasonLabel;
  const range = day ? snowRange(day) : null;
  const shown = day?.observers.length ?? 0;
  const headline = estimate ?? (day ? null : soFar);     // no measured day: the estimate is the headline

  const barTop = darkMode ? 'rgba(186, 230, 253, 0.95)' : '#38bdf8';
  const barBottom = darkMode ? 'rgba(56, 189, 248, 0.55)' : 'rgba(14, 165, 233, 0.45)';
  const maxValue = Math.max(0, ...bars.map(b => b.inches ?? 0));
  const option = useMemo<echarts.EChartsOption>(() => ({
    backgroundColor: 'transparent',
    title: {
      text: 'Last 14 days', left: 'center', top: 4,
      textStyle: { fontSize: isMobile ? 13 : 15, fontWeight: 600, color: darkMode ? '#e2e8f0' : '#1e293b' },
    },
    grid: { top: 40, right: 12, bottom: 34, left: 40, containLabel: false },
    tooltip: {
      trigger: 'axis',
      backgroundColor: darkMode ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.98)',
      borderColor: darkMode ? '#475569' : '#e2e8f0',
      textStyle: { color: darkMode ? '#e2e8f0' : '#1e293b', fontSize: 13 },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number } | undefined;
        const bar = p ? bars[p.dataIndex] : null;
        if (!bar) return '';
        const value = bar.labelText;
        return `<div style="font-weight:600">${shortDate(bar.date)}</div><div>${value}</div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: bars.map(b => b.date),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
      axisLabel: {
        interval: 0, fontSize: isMobile ? 9 : 11, color: darkMode ? '#94a3b8' : '#64748b',
        formatter: (value: string, index: number) => (index % 2 === 1 || index === bars.length - 1 ? shortDate(value) : ''),
      },
    },
    yAxis: {
      type: 'value', min: 0, max: maxValue > 2 ? undefined : 2,
      axisLine: { show: true, lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
      splitLine: { lineStyle: { color: darkMode ? 'rgba(71, 85, 105, 0.4)' : 'rgba(203, 213, 225, 0.6)', type: 'dashed' } },
      axisLabel: { formatter: (v: number) => (v === 0 ? '0' : `${v}"`), fontSize: isMobile ? 9 : 11, color: darkMode ? '#64748b' : '#94a3b8' },
    },
    series: [{
      name: 'Snowfall', type: 'bar', barWidth: '60%', barMinHeight: 6,
      data: bars.map((b, i) => ({
        value: b.value,
        itemStyle: b.itemStyle ?? (b.value && i === bars.length - 1 ? { borderColor: darkMode ? '#e0f2fe' : '#0369a1', borderWidth: 1.5 } : undefined),
      })),
      itemStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: barTop }, { offset: 1, color: barBottom }]),
        borderRadius: [3, 3, 0, 0],
      },
    }],
    animationDuration: 600,
  }), [bars, barTop, barBottom, maxValue, darkMode, isMobile]);

  // ECharts directly (not echarts-for-react): that wrapper warns when a chart is disposed
  // before its first render finishes, which a quickly closed modal does.
  const chartEl = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const loaded = !!recentDays || seasonDays !== undefined;
  useEffect(() => {
    const el = chartEl.current;
    if (!loaded || !el) return;
    const instance = echarts.init(el, undefined, { renderer: 'canvas' });
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(el);
    return () => { observer.disconnect(); instance.dispose(); chart.current = null; };
  }, [loaded]);
  useEffect(() => { chart.current?.setOption(option, true); }, [option, loaded]);

  return createPortal(
    <div className={`precip-modal-overlay snowfall-modal-overlay ${darkMode ? 'dark' : ''}`}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="precip-modal snowfall-modal" role="dialog" aria-modal="true" aria-labelledby="snowfall-modal-title">
        <button ref={closeRef} type="button" className="precip-modal-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <div className="precip-modal-handle" />
        <div className="precip-modal-content">
          <div className="snowfall-modal-header">
            <h2 id="snowfall-modal-title" className="snowfall-modal-title">{stationName}</h2>
            {source && <div className="snowfall-modal-station">Snowfall near {source}</div>}
            <div className="snowfall-modal-station">Snowfall · {dateLabel}</div>
          </div>

          <div className={`precip-summary-header ${darkMode ? 'dark' : ''}`}>
            <div className="precip-total">
              <Snowflake size={20} className="snowfall-modal-flake" aria-hidden="true" />
              {seenText ? <span className="snowfall-seen">{seenText}</span> : <>
              <span className="precip-total-value">{day ? snowAmount(day) : headline ? estimateAmount(headline.total_in) : '--'}</span>
              <span className="precip-total-label">{day ? (range ? `estimated range ${range}` : day.source === 'station' ? 'snowfall' : 'estimated') : headline ? 'estimated' : 'snowfall'}</span></>}
            </div>
          </div>

          {estimate && <>
            <p className="snowfall-sofar-summary">
              Estimated until the measured value comes in this morning: {estimateSource(estimate)}.
            </p>
            <div className={`snowfall-chart-card snowfall-sofar-chart ${darkMode ? 'dark' : ''}`}>
              <SnowSoFarChart estimate={estimate} title="Hour by hour (estimated)" darkMode={darkMode} isMobile={isMobile} />
            </div>
          </>}

          {soFar && <>
            <h3 className="snowfall-modal-heading">Snow so far today</h3>
            <p className="snowfall-sofar-summary">
              {estimateAmount(soFar.total_in)} so far today · estimated{snowingNow ? ' · snowing now' : ''}.
              {' '}{estimateSource(soFar)}; the measured value replaces it tomorrow morning.
            </p>
            <div className={`snowfall-chart-card snowfall-sofar-chart ${darkMode ? 'dark' : ''}`}>
              <SnowSoFarChart estimate={soFar} title="Today, hour by hour" darkMode={darkMode} isMobile={isMobile} />
            </div>
            {!day && !estimate && <h3 className="snowfall-modal-heading">Recent days</h3>}
          </>}

          <div className={`snowfall-chart-card ${darkMode ? 'dark' : ''}`}>
            {loaded
              ? <div ref={chartEl} style={{ height: '100%', width: '100%' }} role="img" aria-label="Daily snowfall for the last 14 days" />
              : <div className="precip-modal-loading"><div className="loading-spinner" /></div>}
          </div>

          <div className="snowfall-key">
            {bars.some(b => b.trace) && <><span className="trace" />Trace </>}
            {bars.some(b => b.unmeasured) && <><span />Snow seen, amount not measured</>}
          </div>
          <div className="snowfall-modal-stats">
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{total}</span>
              <span className="snowfall-modal-stat-label">Season to date</span>
            </div>
            <div className={`snowfall-modal-stat ${darkMode ? 'dark' : ''}`}>
              <span className="snowfall-modal-stat-value">{day?.snow_depth_in != null ? inches(day.snow_depth_in, day.snow_depth_in > 0 && day.snow_depth_in < 1 ? 1 : 0) : '--'}</span>
              <span className="snowfall-modal-stat-label">Snow on the ground (morning)</span>
            </div>
          </div>

          {day && !seenText && <div className="snowfall-modal-facts">
            <span><span className={`snowfall-dot ${day.confidence}`} aria-hidden="true" />{confidenceLabel(day.confidence)}</span>
            <span>{sourceLabel(day)}</span>
          </div>}

          {day && shown > 0 && <>
            <h3 className="snowfall-modal-heading">Nearby observers</h3>
            <ul className="snowfall-observers">
              {day.observers.map(o => (
                <li key={o.id} className={`snowfall-observer status-${o.status}`}>
                  <div className="snowfall-observer-head">
                    <span className="snowfall-observer-name">{o.name}</span>
                    <span className="snowfall-observer-network">{NETWORK_LABEL[o.network] ?? o.network}</span>
                  </div>
                  <div className="snowfall-observer-where">
                    {o.distance_mi != null && `${o.distance_mi.toFixed(1)} mi ${o.bearing ?? ''}`}
                    {o.elev_diff_ft != null && Math.abs(o.elev_diff_ft) >= 50 &&
                      ` · ${Math.abs(o.elev_diff_ft)} ft ${o.elev_diff_ft > 0 ? 'higher' : 'lower'}`}
                  </div>
                  {o.reports.map(r => <div key={r.report_date + r.method} className="snowfall-observer-report">{reportLine(r)}</div>)}
                  <div className="snowfall-observer-result">
                    {o.assigned_in != null && <span>{inches(o.assigned_in)} on this day</span>}
                    <span className="snowfall-observer-status">{STATUS_LABEL[o.status] ?? o.status}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>}
          <p className="snowfall-modal-note">{note}</p>

          {credits.length > 0 && <>
            <h3 className="snowfall-modal-heading">Sources</h3>
            <ul className="snowfall-credits">
              {credits.map(c => (
                <li key={c.key}>
                  <a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}<ExternalLink size={11} aria-hidden="true" /></a>
                  {c.license && <span className="snowfall-license">{c.license}</span>}
                  <div className="snowfall-credit-detail">{c.detail}</div>
                </li>
              ))}
            </ul>
          </>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
