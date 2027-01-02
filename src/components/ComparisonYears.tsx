import { useCallback, useEffect, useState } from 'react';
import { snowMessage } from '../utils/cityRecords';
import { Pause, Play } from 'lucide-react';
import { chartDesign, chartDuration, gradient } from '../utils/chartDesign';
import { climateText, climateValue, type Comparison } from '../utils/cityComparison';
import { scoreTitle, sides, yearLabel, type Pair, type Season, type Side } from '../utils/cityYears';
import { amount } from '../utils/thenNow';
import ModalChart from './ModalChart';

const captions = {
  winter: 'Average temperature, December to February',
  summer: 'Average temperature, June to August',
  snow: 'Snowfall in inches per season',
  rain: 'Rain and melted snow in inches per year',
};

type Props = {
  rare: Partial<Record<Side,boolean>>;
  metric: Season; pair: Pair; years: number[]; data?: Comparison;
  historyView?: {
    title: string; estimated: Set<number>; trend: (number | null)[];
    periods: { start: number; end: number; value: number; color: string }[];
    toggle: React.ReactNode;
  };
  names: Record<Side,string>; colors: Record<Side,string>; dark: boolean;
};

export default function ComparisonYears({ rare, metric, pair, years, data, historyView, names, colors, dark }: Props) {
  const last = years.length - 1;
  const [index, setIndex] = useState(last);
  const [playing, setPlaying] = useState(false);
  const choose = useCallback((i: number) => {
    setPlaying(false);
    setIndex(i);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (index >= last - 1) setPlaying(false);
      setIndex(Math.min(index + 1, last));
    }, 700);
    return () => clearTimeout(timer);
  }, [playing, index, last]);

  const missing = historyView || data?.legacyLink ? 'Not enough data' : 'Not available yet.';
  const item = data?.elements.find(e => e.element === metric);
  const temp = metric === 'winter' || metric === 'summer';
  const theme = chartDesign(dark);
  const available = sides.filter(s => pair[s].some(n => n != null));
  const year = years[index];
  const ticks = new Set([0, Math.round(last / 3), Math.round(2 * last / 3), last]);
  if (historyView && last >= 100) {
    const step = Math.round(last / 40) * 10;
    ticks.clear();
    for (let i = 0; i <= last; i += step) ticks.add(i);
  }
  const axisText = historyView && dark ? '#b6c2d3' : theme.text;
  const caption = historyView && metric === 'rain' ? 'Rain and melted snow, January to December'
    : historyView && metric === 'snow' ? 'Total snowfall for the season' : captions[metric];
  // Keep the dashboard's rounded ticks while expanding for larger local extremes.
  const step = temp ? 5 : metric === 'rain' ? 10 : 25;
  const readings = historyView ? pair.a.filter((v): v is number => v !== null) : [];
  const spread = Math.max(...readings) - Math.min(...readings);
  const historyAxis = historyView && spread > 0 && spread <= step * 6 ? {
    interval: step,
    min: ({ min }: { min: number }) => Math.floor(min / step) * step,
    max: ({ max }: { max: number }) => Math.ceil(max / step) * step,
  } : {};
  const yearChart = <ModalChart key={metric} height={historyView ? 322 : 224} label={caption} onHour={choose}
    inputs={[pair, dark, index]} option={{
      grid: historyView ? { left: 38, top: 7, bottom: 25, right: 8 } : { left: 39, top: 14, bottom: 27, right: 20 },
      tooltip: { trigger: 'axis', triggerOn: 'click', showContent: false, axisPointer: { type: 'none' } },
      xAxis: { type: 'category', data: years.map(String), boundaryGap: false,
        axisLabel: { color: axisText, fontFamily: historyView ? "Inter, system-ui" : undefined, interval: i => ticks.has(i), fontSize: 12 },
        axisLine: { onZero: false, lineStyle: { color: theme.axis } }, axisTick: { show: false } },
      yAxis: { type: 'value', ...historyAxis, scale: temp || !!historyView, splitNumber: 4, minInterval: 1,
        splitLine: { lineStyle: { type: 'dashed', color: historyView && dark ? '#475569' : theme.axis, opacity: .65 } },
        axisLabel: { color: axisText, fontFamily: historyView ? "Inter, system-ui" : undefined, fontSize: 12, formatter: '{value}' + (temp ? '°' : '″') } },
      series: [...available.map((s, i) => {
        const value = pair[s][index];
        const color = colors[s];
        // A lone year between two gaps has no line segment to draw.
        const markers = historyView ? pair[s].flatMap((n, j) => {
          if (n != null && historyView.estimated.has(years[j])) {
            return [{ name: String(years[j]), coord: [j, n], symbol: "diamond", symbolSize: j === index ? 16 : 10,
              itemStyle: { color: dark ? "#5eead4" : "#007568", borderWidth: 1 } }];
          }
          return n != null && j !== index && pair[s][j-1] == null && pair[s][j+1] == null
            ? [{ name: String(years[j]), coord: [j, n], symbolSize: 5, itemStyle: { borderWidth: 0 } }] : [];
        }) : [];
        return {
          name: names[s], type: 'line' as const, data: pair[s], smooth: !historyView, connectNulls: false,
          showSymbol: false, itemStyle: { color }, lineStyle: { color, width: historyView ? 1.5 : 2.4 },
          emphasis: { lineStyle: { width: 3, shadowColor: color, shadowBlur: 8 } },
          areaStyle: historyView ? undefined : { color: gradient(color + '55', color + '02') },
          markArea: historyView && {
            silent: true,
            data: historyView.periods.map(p => [
              { xAxis: p.start, itemStyle: { color: p.color + '24' } }, { xAxis: p.end },
            ] as [{ xAxis: number; itemStyle: { color: string } }, { xAxis: number }]),
          },
          markLine: i === 0 ? { silent: true, symbol: 'none', label: { show: false },
            lineStyle: { type: 'solid' as const, color: historyView && dark ? "#f1f5f9" : theme.text, width: 1, opacity: .8 },
            data: [{ xAxis: index }] } : undefined,
          markPoint: { silent: true, symbol: 'circle', symbolSize: historyView ? 14 : 11,
            itemStyle: { color: historyView && dark ? '#fff' : color, borderColor: theme.panel, borderWidth: 2 }, label: { show: false },
            data: value == null || historyView?.estimated.has(year) ? markers : [...markers, { name: names[s], coord: [index, value] }] },
        };
      }), ...(historyView?.periods ?? []).map(p => ({
        type: 'line' as const, silent: true, showSymbol: false,
        data: years.map((_, i) => i >= p.start && i <= p.end ? p.value : null),
        lineStyle: { width: 4, color: p.color },
      })), ...(historyView?.trend.length ? [{
        type: 'line' as const, silent: true, showSymbol: false, data: historyView.trend,
        lineStyle: { type: 'dashed' as const, width: 1.5, color: dark ? '#fff' : theme.text },
      }] : [])],
      animationDuration: chartDuration.temperature,
    }} />;
  return <>
    <div className="cc-detail-head">
      <div><h2>{historyView?.title ?? (data?.elements.find(e => e.element === metric)?.difference === null ? 'Too few shared years to compare' : scoreTitle(metric, pair, names))}</h2><small>{caption}</small></div>
      {historyView?.toggle}
      {!historyView && available.length > 0 && last > 0 && <button aria-label={playing ? 'Pause years' : 'Play years'} onClick={() => {
        if (index === last) setIndex(0);
        setPlaying(!playing);
      }}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>}
    </div>
    {available.length ? <>
      {yearChart}
      <input className="cc-slider" type="range" aria-label="Choose a year" min={0} max={last} value={index}
        aria-valuetext={yearLabel(year, metric) + (historyView?.estimated.has(year) ? ' (estimated)' : '')} onChange={e => choose(Number(e.target.value))} />
      <div className="cc-year"><b>{yearLabel(year, metric)}</b>
        {(historyView ? available : sides).map(s => {
          const v = pair[s][index];
          return <span key={s} style={{ color: colors[s] }}>{names[s]} {v == null ? (metric === 'snow' && rare[s] ? snowMessage : historyView ? missing : 'Not available yet.') : historyView ? amount(metric, v) : climateText(metric, v)}
            {v != null && historyView?.estimated.has(year) && ' (estimated)'}</span>;
        })}
      </div>
    </> : sides.map(s => <p key={s}>{names[s]} · {metric === 'snow' && rare[s] ? snowMessage : missing}</p>)}
    {data && temp && <div className="cc-extremes"><small>Average daily highs and lows · {data.years}</small>
      {sides.map(s => {
        const value = item?.[s];
        return <div key={s}><strong style={{ color: colors[s] }}>{names[s]}</strong>
          {climateValue(value) == null || value?.high == null || value.low == null ? missing :
            <span>High {value.high.toFixed(1)}°F · Low {value.low.toFixed(1)}°F</span>}</div>;
      })}
    </div>}
    {data && <small className="cc-coverage">Years in each average · {sides.map(s => {
      const row = item?.[s];
      return names[s] + ' · ' + (row?.years_used != null && row.years_expected != null
        ? row.years_used + ' of ' + row.years_expected + ' years' : missing);
    }).join('   /   ')}</small>}
  </>;
}
