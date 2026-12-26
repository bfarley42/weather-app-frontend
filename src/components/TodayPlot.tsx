import { useState, type KeyboardEvent } from 'react';
import ModalChart from './ModalChart';
import { chartDesign, lineArea, nowRule } from '../utils/chartDesign';
import { HOUR, hourFormatter, temperatureReadout, temperatureScale, todayPlot,
  type Metric, type Reading, type TodayScope } from '../utils/todayForecast';
import type { EChartsOption } from '../utils/echarts';
import './TodayPlot.css';

// The original WindChart and HourlyChartSimple own the options, styling,
// measured series and statistics. Only extend the plotted time domain here.
interface Props {
  option: EChartsOption;
  scope: TodayScope;
  rows: Reading[];
  metric: Exclude<Metric, 'precip_in'>;
  dark: boolean;
  mobile: boolean;
  inputs: unknown[];
}

// ECharts' union of all chart types does not expose line, scatter and mark
// fields together. Limit the mutable view to the local, freshly built option.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ChartPart = Record<string, any>;

function extendToday({ option, scope, rows, metric, mobile, dark }: Props) {
  const base = option as ChartPart;
  const chart: ChartPart = { ...base, legend: { ...base.legend }, yAxis: { ...base.yAxis }, tooltip: { ...base.tooltip } };
  const { start, end, measured, future, last, labels, marks, high, low, hasForecast } = todayPlot(scope, rows, metric);
  const wind = metric === 'avg_wspd_mph', feels = metric === 'feelslike_f';
  const theme = chartDesign(dark);
  const clock = hourFormatter(scope.timezone).format;
  const samples = [...measured, ...future];
  const readout = (time: number) => {
    const p = samples.find(p => p.time === (time === end ? end - HOUR : time));
    if (!p) return '';
    const forecast = future.includes(p);
    if (!wind) return temperatureReadout(clock(time), p.row, feels, forecast);
    return [clock(time), forecast ? 'Forecast' : 'Measured',
      p.row.avg_wspd_mph != null && Math.round(p.row.avg_wspd_mph) + ' mph',
      p.row.max_gust_mph != null && 'Gust ' + Math.round(p.row.max_gust_mph) + ' mph'].filter(Boolean).join(' · ');
  };
  const series: ChartPart[] = chart.series.filter((s: ChartPart) => s.name).map((s: ChartPart) => ({
    ...s, markPoint: s.markPoint && { ...s.markPoint, data: s.markPoint.data.map((b: ChartPart) => ({
      ...b, coord: b.coord && [...b.coord],
    })) },
  }));
  const measuredLines = series.slice();
  const scaleValues: (number | null | undefined)[] = samples.flatMap(p =>
    wind ? [p.row.avg_wspd_mph, p.row.max_gust_mph] : [p.row.tmpf, feels ? p.row.feelslike_f : null]);

  for (const line of measuredLines) {
    const key = line.name === 'Temperature' ? 'tmpf' : line.name === 'Feels Like' ? 'feelslike_f'
      : line.name === 'Wind Speed' ? 'avg_wspd_mph' : line.name === 'Gusts' ? 'max_gust_mph' : null;
    if (!key) {
      // Average and normals span the day but use only the original summary.
      const value = line.data.find((v: number | null) => v != null);
      if (value != null) {
        scaleValues.push(value);
        line.data = [[start, value], [end, value]];
        for (const badge of line.markPoint?.data ?? []) badge.coord[0] = start;
      }
      continue;
    }
    const gust = key === 'max_gust_mph';
    const twin = line.id?.endsWith(':est');
    const points = line.data;
    if (gust) {
      line.data = points.map(([i, v]: number[]) => [measured[i]?.time, v]).filter(([t]: number[]) => t != null);
      for (const badge of line.markPoint?.data ?? []) badge.coord[0] = measured[badge.coord[0]]?.time;
    } else {
      line.data = measured.map((p, i) => [p.time, points[i] == null ? null : p.row[key] ?? null]);
      line.connectNulls = false;
      if (key === metric) line.areaStyle = lineArea(wind ? 'wind' : feels ? 'feels' : 'temperature', dark);
      else delete line.areaStyle;
    }
    if (twin) continue;
    if (key === metric) {
      if (hasForecast) line.markLine = nowRule(scope.now, dark);
      if (!wind) {
        const original = line.markPoint?.data ?? [];
        const badges: ChartPart[] = marks.map(v => {
          const at = last?.row.tmpf === v ? last : measured.find(p => p.row.tmpf === v);
          const source = original[v === high ? 0 : v === low ? 1 : 2];
          return { coord: [at?.time, v], value: v, symbolSize: 0,
            label: { ...source?.label, formatter: Math.round(v) + '°' } };
        });
        for (const l of labels) {
          const upper = l.kind === 'high';
          const nearby = samples.filter(p => Math.abs(p.time - l.time) < (mobile ? 6 : 4) * HOUR);
          const anchor = feels && upper ? Math.max(l.value, ...nearby.map(p => p.row.tmpf ?? -Infinity)) : l.value;
          const color = feels ? (dark ? '#ff955c' : theme.feels) : (dark ? '#34d399' : '#a52b06');
          const edge = (l.time - start) / (end - start);
          badges.push({ coord: [l.time, anchor], value: l.value, symbolSize: 0, label: {
            show: true, position: upper ? 'top' : 'bottom', color, borderColor: color, borderWidth: 1,
            backgroundColor: theme.temperaturePanel, borderRadius: 5, padding: [3, 6],
            fontWeight: 600, fontSize: mobile ? 10 : 12, distance: upper && feels ? 10 : 6,
            offset: [edge > .9 ? -18 : edge < .1 ? 18 : 0, 0],
            formatter: (feels ? 'Feels-like ' : 'Forecast ') + l.kind + ' ' + Math.round(l.value) + '°',
          } });
        }
        line.markPoint = { data: badges };
      }
    }
    const forecast = future.filter(p => p.row[key] != null);
    if (!forecast.length) continue;
    const anchor = measured.filter(p => p.row[key] != null).at(-1);
    const values: [number, number | null][] = [];
    if (!gust && anchor) values.push([anchor.time, anchor.row[key]!]);
    forecast.forEach((p, i) => {
      if (i && p.time - forecast[i - 1].time > HOUR) values.push([p.time - HOUR, null]);
      values.push([p.time, p.row[key]!]);
    });
    const final = values.at(-1)!;
    if (!wind && final[0] === end - HOUR) values.push([end, final[1]]);
    series.push({
      name: line.name, id: line.name + ':forecast', type: 'line', data: values,
      symbol: 'none', smooth: true, smoothMonotone: 'x', connectNulls: false, z: line.z,
      lineStyle: { ...(gust ? { width: 2, color: theme.gust } : line.lineStyle), type: 'dashed' },
      itemStyle: line.itemStyle, emphasis: line.emphasis,
      ...(key === metric ? { areaStyle: lineArea(wind ? 'wind' : feels ? 'feels' : 'temperature', dark, true) } : {}),
    });
  }

  const numbers = scaleValues.filter((v): v is number => v != null);
  if (wind) {
    chart.yAxis.max = Math.ceil(Math.max(0, ...numbers) / 10) * 10 + 5;
  } else {
    const { floor, count, interval } = temperatureScale(numbers);
    Object.assign(chart.yAxis, { min: floor, max: floor + count * interval, interval });
    const keys = chart.legend.data.filter((name: string) => name !== 'Feels Like');
    if (feels) keys.unshift('Feels Like');
    if (hasForecast) {
      keys.push({ name: 'Forecast', icon: 'path://M0 0h5v2H0z M9 0h5v2H9z M18 0h5v2H18z' });
      series.push({ name: 'Forecast', type: 'line', data: [], silent: true, itemStyle: { color: theme.text } });
    }
    chart.legend.data = keys;
    chart.legend.formatter = (name: string) => name === 'Feels Like' ? 'Feels like' : name;
  }
  chart.series = series;
  chart.xAxis = {
    type: 'value', min: start, max: end, interval: HOUR, splitLine: { show: false },
    axisLine: { lineStyle: { color: theme.axis } }, axisTick: { show: false },
    axisLabel: { color: dark ? '#94a3b8' : '#64748b', fontSize: mobile ? 10 : 11,
      showMinLabel: true, showMaxLabel: true, hideOverlap: true,
      formatter: (value: number) => value === start || value === end ||
        (value - start >= 3 * HOUR && end - value >= 3 * HOUR &&
          Number(clock(value).split(' ')[0]) % (mobile ? 6 : 3) === 0) ? clock(value) : '' },
    axisPointer: { snap: true, label: { formatter: ({ value }: { value: number }) => clock(value) } },
  };
  chart.tooltip.confine = true;
  chart.tooltip.formatter = (params: { axisValue: number }[]) => {
    const time = Number(params[0]?.axisValue);
    const point = samples.find(p => p.time === time);
    return readout(time).split(' · ').join('<br/>') + (point && 'estimated' in point.row && point.row.estimated ? ' (est.)' : '');
  };
  if (wind) delete chart.legend;
  return { chart, readout, times: samples.map(p => p.time), last: last?.time, end };
}

// Keyboard and touch use the same station-local sample as the ECharts tooltip.
export default function TodayPlot(props: Props) {
  const { chart, readout, times, last, end } = extendToday(props);
  const [selected, select] = useState<number>();
  const time = selected != null && readout(selected) ? selected : last ?? times[0];
  const index = selected === end ? times.length - 1 : Math.max(0, times.indexOf(time));
  function keydown(e: KeyboardEvent<HTMLDivElement>) {
    if (!times.length || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    select(times[Math.min(times.length - 1, Math.max(0, index + (e.key === 'ArrowLeft' ? -1 : 1)))]);
  }
  return <div className={'today-plot' + (props.dark ? ' dark' : '')} tabIndex={0} role="slider" aria-label="Hourly weather"
    aria-valuemin={0} aria-valuemax={Math.max(0, times.length - 1)} aria-valuenow={index}
    aria-valuetext={readout(time)} onKeyDown={keydown}>
    <ModalChart option={chart} inputs={props.inputs} onHour={select} />
    <div className="tp-readout" aria-live="polite">{readout(time)}</div>
  </div>;
}
