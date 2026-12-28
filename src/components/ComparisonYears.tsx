import { useCallback, useEffect, useState } from 'react';
import { snowMessage } from '../utils/cityRecords';
import { Pause, Play } from 'lucide-react';
import { chartDesign, chartDuration, gradient } from '../utils/chartDesign';
import { climateText, climateValue, type Comparison } from '../utils/cityComparison';
import { scoreTitle, sides, yearLabel, type Pair, type Season, type Side } from '../utils/cityYears';
import ModalChart from './ModalChart';

const captions = {
  winter: 'Average temperature, December to February',
  summer: 'Average temperature, June to August',
  snow: 'Snowfall in inches per season',
  rain: 'Rain and melted snow in inches per year',
};

type Props = {
  rare: Partial<Record<Side,boolean>>;
  metric: Season; pair: Pair; years: number[]; data: Comparison;
  names: Record<Side,string>; colors: Record<Side,string>; dark: boolean;
};

export default function ComparisonYears({ rare, metric, pair, years, data, names, colors, dark }: Props) {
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

  const item = data.elements.find(e => e.element === metric);
  const temp = metric === 'winter' || metric === 'summer';
  const theme = chartDesign(dark);
  const available = sides.filter(s => pair[s].some(n => n != null));
  const year = years[index];
  const ticks = new Set([0, Math.round(last / 3), Math.round(2 * last / 3), last]);
  const yearChart = <ModalChart key={metric} height={224} label={captions[metric]} onHour={choose}
    inputs={[pair, dark, index]} option={{
      grid: { left: 39, top: 14, bottom: 27, right: 20 },
      tooltip: { trigger: 'axis', triggerOn: 'click', showContent: false, axisPointer: { type: 'none' } },
      xAxis: { type: 'category', data: years.map(String), boundaryGap: false,
        axisLabel: { color: theme.text, interval: i => ticks.has(i), fontSize: 12 },
        axisLine: { onZero: false, lineStyle: { color: theme.axis } }, axisTick: { show: false } },
      yAxis: { type: 'value', scale: temp, splitNumber: 4, minInterval: 1,
        splitLine: { lineStyle: { type: 'dashed', color: theme.axis, opacity: .65 } },
        axisLabel: { color: theme.text, fontSize: 12, formatter: '{value}' + (temp ? '°' : '″') } },
      series: available.map((s, i) => {
        const value = pair[s][index];
        const color = colors[s];
        return {
          name: names[s], type: 'line' as const, data: pair[s], smooth: true, connectNulls: false,
          showSymbol: false, itemStyle: { color }, lineStyle: { color, width: 2.4 },
          emphasis: { lineStyle: { width: 3, shadowColor: color, shadowBlur: 8 } },
          areaStyle: { color: gradient(color + '55', color + '02') },
          markLine: i === 0 ? { silent: true, symbol: 'none', label: { show: false },
            lineStyle: { type: 'solid' as const, color: theme.text, width: 1, opacity: .8 },
            data: [{ xAxis: index }] } : undefined,
          markPoint: { silent: true, symbol: 'circle', symbolSize: 11,
            itemStyle: { color, borderColor: theme.panel, borderWidth: 2 }, label: { show: false },
            data: value == null ? [] : [{ name: names[s], coord: [index, value] }] },
        };
      }),
      animationDuration: chartDuration.temperature,
    }} />;
  return <>
    <div className="cc-detail-head">
      <div><h2>{scoreTitle(metric, pair, names)}</h2><small>{captions[metric]}</small></div>
      {available.length > 0 && last > 0 && <button aria-label={playing ? 'Pause years' : 'Play years'} onClick={() => {
        if (index === last) setIndex(0);
        setPlaying(!playing);
      }}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>}
    </div>
    {available.length ? <>
      {yearChart}
      <input className="cc-slider" type="range" aria-label="Choose a year" min={0} max={last} value={index}
        aria-valuetext={yearLabel(year, metric)} onChange={e => choose(Number(e.target.value))} />
      <div className="cc-year"><b>{yearLabel(year, metric)}</b>
        {sides.map(s => {
          const v = pair[s][index];
          return <span key={s} style={{ color: colors[s] }}>{names[s]} {v == null ? (metric === 'snow' && rare[s] ? snowMessage : 'Not enough data') : climateText(metric, v)}</span>;
        })}
      </div>
    </> : sides.map(s => <p key={s}>{names[s]} · {metric === 'snow' && rare[s] ? snowMessage : 'Not enough data'}</p>)}
    {temp && <div className="cc-extremes"><small>Average daily highs and lows · {data.years}</small>
      {sides.map(s => {
        const value = item?.[s];
        return <div key={s}><strong style={{ color: colors[s] }}>{names[s]}</strong>
          {climateValue(value) == null || value?.high == null || value.low == null ? 'Not enough data' :
            <span>High {value.high.toFixed(1)}°F · Low {value.low.toFixed(1)}°F</span>}</div>;
      })}
    </div>}
    <small className="cc-coverage">{sides.map(s => {
      const row = item?.[s];
      return names[s] + ' · ' + (row?.years_used != null && row.years_expected != null
        ? row.years_used + ' of ' + row.years_expected + ' years' : 'Not enough data');
    }).join('   /   ')}</small>
  </>;
}
