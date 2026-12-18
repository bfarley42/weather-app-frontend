import { useEffect, useMemo, useRef } from 'react';
import * as echarts from '../utils/echarts';
import { soFarBars, type SnowSoFar } from '../utils/snowSoFar';

interface Props {
  estimate: SnowSoFar;
  title: string;
  darkMode: boolean;
  isMobile: boolean;
}

const SOURCE_TEXT = { nohrsc: 'NOAA analysis', asos: 'station estimate' } as const;

/** Hour-by-hour accumulation for one local day: running total (line) over each hour's snow (bars). */
export default function SnowSoFarChart({ estimate, title, darkMode, isMobile }: Props) {
  const bars = useMemo(() => soFarBars(estimate), [estimate]);
  const option = useMemo<echarts.EChartsOption>(() => {
    const maxCum = Math.max(0, ...bars.map(b => b.cum));
    const text = darkMode ? '#e2e8f0' : '#1e293b';
    const muted = darkMode ? '#94a3b8' : '#64748b';
    return {
      backgroundColor: 'transparent',
      title: { text: title, left: 'center', top: 4, textStyle: { fontSize: isMobile ? 13 : 15, fontWeight: 600, color: text } },
      grid: { top: 40, right: 12, bottom: 34, left: 40, containLabel: false },
      tooltip: {
        trigger: 'axis',
        backgroundColor: darkMode ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.98)',
        borderColor: darkMode ? '#475569' : '#e2e8f0',
        textStyle: { color: text, fontSize: 13 },
        formatter: (params: unknown) => {
          const p = (Array.isArray(params) ? params[0] : params) as { dataIndex: number } | undefined;
          const bar = p ? bars[p.dataIndex] : null;
          if (!bar) return '';
          return `<div style="font-weight:600">${bar.label}</div><div>This hour ≈${bar.snow.toFixed(2)}″</div>`
            + `<div>Total ≈${bar.cum.toFixed(1)}″</div><div style="color:${muted}">${SOURCE_TEXT[bar.source]}</div>`;
        },
      },
      xAxis: {
        type: 'category',
        data: bars.map(b => b.label),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
        axisLabel: { interval: isMobile ? 5 : 2, fontSize: isMobile ? 9 : 11, color: muted },
      },
      yAxis: {
        type: 'value', min: 0, max: maxCum > 1 ? undefined : 1,
        axisLine: { show: true, lineStyle: { color: darkMode ? '#475569' : '#cbd5e1' } },
        splitLine: { lineStyle: { color: darkMode ? 'rgba(71, 85, 105, 0.4)' : 'rgba(203, 213, 225, 0.6)', type: 'dashed' } },
        axisLabel: { formatter: (v: number) => (v === 0 ? '0' : `${v}″`), fontSize: isMobile ? 9 : 11, color: darkMode ? '#64748b' : '#94a3b8' },
      },
      series: [
        {
          name: 'This hour', type: 'bar', barWidth: '60%',
          data: bars.map(b => ({
            value: b.snow,
            itemStyle: { color: b.source === 'nohrsc'
              ? (darkMode ? 'rgba(186, 230, 253, 0.55)' : 'rgba(56, 189, 248, 0.45)')
              : (darkMode ? 'rgba(148, 163, 184, 0.5)' : 'rgba(100, 116, 139, 0.35)') },
          })),
          itemStyle: { borderRadius: [2, 2, 0, 0] },
        },
        {
          name: 'Total', type: 'line', data: bars.map(b => b.cum), symbol: 'none', smooth: false, step: 'end',
          lineStyle: { width: 2.5, color: darkMode ? '#e0f2fe' : '#0369a1' },
          areaStyle: { color: darkMode ? 'rgba(56, 189, 248, 0.15)' : 'rgba(14, 165, 233, 0.12)' },
        },
      ],
      animationDuration: 600,
    };
  }, [bars, title, darkMode, isMobile]);

  // ECharts directly, as in SnowfallModal (the wrapper warns when a quickly closed modal disposes it).
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const instance = echarts.init(node, undefined, { renderer: 'canvas' });
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(node);
    return () => { observer.disconnect(); instance.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption(option, true); }, [option]);

  return <div ref={el} style={{ height: '100%', width: '100%' }} role="img"
    aria-label={`${title}: about ${estimate.total_in.toFixed(1)} inches so far`} />;
}
