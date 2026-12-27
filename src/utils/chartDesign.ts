// Shared tokens for the original modal charts. ECharts accepts these gradient
// objects directly, so drawing, tooltip and emphasis styles use the same colors.
export { chartDuration } from './chartMotion.ts';

export function gradient(from: string, to: string, horizontal = false) {
  return { type: 'linear' as const, x: 0, y: 0, x2: horizontal ? 1 : 0, y2: horizontal ? 0 : 1,
    colorStops: [{ offset: 0, color: from }, { offset: 1, color: to }] };
}

export function chartDesign(dark: boolean) {
  const fade = (rgb: string, top = dark ? .3 : .2, bottom = dark ? .05 : .02) =>
    gradient('rgba(' + rgb + ', ' + top + ')', 'rgba(' + rgb + ', ' + bottom + ')');
  return {
    panel: dark ? '#1e293b' : '#ffffff',
    temperaturePanel: dark ? '#1a1a2e' : '#ffffff',
    text: dark ? '#cbd5e1' : '#475569',
    grid: dark ? 'rgba(71, 85, 105, 0.4)' : 'rgba(203, 213, 225, 0.6)',
    axis: dark ? '#475569' : '#cbd5e1',
    shadow: dark ? '0 2px 8px rgba(0, 0, 0, 0.3)' : '0 2px 8px rgba(0, 0, 0, 0.08)',
    temperature: dark ? gradient('#0fc076c2', '#119675ff', true) : gradient('#a52b06f1', '#910404b6', true),
    comparison: dark ? gradient('#b6bdbae0', '#848f8cff', true) : gradient('#aca6a4f1', '#867777b6', true),
    feels: dark ? '#e74b0eff' : '#e25614ff',
    wind: dark ? '#22d3ee' : '#0891b2',
    gust: dark ? '#f97316' : '#ea580c',
    cumulative: dark ? '#14ae82e0' : '#14AE82',
    chance: dark ? '#a5b4fc' : '#6366f1',
    fades: {
      temperature: fade(dark ? '15, 192, 118' : '165, 43, 6'),
      feels: fade(dark ? '231, 75, 14' : '226, 86, 20'),
      wind: fade(dark ? '34, 211, 238' : '8, 145, 178'),
      cumulative: fade('20, 174, 130', dark ? .3 : .25),
      chance: fade(dark ? '165, 180, 252' : '99, 102, 241'),
    },
    measuredSnow: gradient(dark ? 'rgba(186, 230, 253, 0.95)' : '#38bdf8',
      dark ? 'rgba(56, 189, 248, 0.55)' : 'rgba(14, 165, 233, 0.45)'),
    measuredRain: gradient(dark ? 'rgba(90, 200, 255, 0.95)' : '#1440aed8',
      dark ? 'rgba(0, 70, 130, 0.90)' : 'rgba(0,111,190,0.45)'),
    rainHover: gradient(dark ? 'rgba(120, 220, 255, 1)' : '#2563eb',
      dark ? 'rgba(30, 100, 160, 1)' : 'rgba(0,130,210,0.7)'),
    snow: gradient(dark ? 'rgba(186, 230, 253, 0.95)' : '#38bdf8',
      dark ? 'rgba(56, 189, 248, 0.5)' : 'rgba(14, 165, 233, 0.4)'),
    rain: gradient(dark ? 'rgba(96, 165, 250, 0.95)' : '#3b82f6',
      dark ? 'rgba(37, 99, 235, 0.5)' : 'rgba(59, 130, 246, 0.35)'),
  };
}

export function lineArea(kind: keyof ReturnType<typeof chartDesign>['fades'], dark: boolean, forecast = false) {
  // ECharts' default area opacity is .7. Preserve it for observations.
  return { color: chartDesign(dark).fades[kind], opacity: forecast ? .35 : .7 };
}

export function cumulativeStyle(dark: boolean) {
  const color = chartDesign(dark).cumulative;
  return { smooth: true, symbol: 'none', lineStyle: { color, width: 2.5 },
    itemStyle: { color }, areaStyle: lineArea('cumulative', dark) };
}

export function nowRule(xAxis: number, dark: boolean) {
  const color = chartDesign(dark).text;
  return { animation: false, silent: true, symbol: 'none', lineStyle: { type: 'solid' as const, width: 1, color },
    label: { formatter: 'Now', fontSize: 10, textBorderWidth: 0, color }, data: [{ xAxis }] };
}

export function totalBadge(value: number | null, index: number, mobile: boolean, dark: boolean) {
  return { data: value == null || value < .01 ? [] : [{
    name: 'Total', coord: [index, value], value, symbolSize: 0,
    label: { show: true, formatter: value.toFixed(2) + '"', position: 'top' as const,
      distance: 8, fontSize: mobile ? 11 : 13, fontWeight: 700, color: '#ffffff',
      backgroundColor: chartDesign(dark).cumulative, padding: [3, 7], borderRadius: 3 },
  }] };
}

// Overlay only zero-valued trace slots. A series-wide minimum would inflate
// small measured amounts. The underlying series owns the tooltip and totals.
export function traceBars(name: string, traces: boolean[], width: string, color: string, border?: string) {
  if (!traces.some(Boolean)) return [];
  return [{
    name, type: 'bar' as const, barWidth: width, barGap: '-100%', barMinHeight: 4,
    silent: true, tooltip: { show: false, trigger: 'none' as const }, emphasis: { disabled: true },
    data: traces.map((trace, i) => !trace ? null : border && i === traces.length - 1
      ? { value: 0, itemStyle: { borderColor: border, borderWidth: 1 } } : 0),
    itemStyle: { color, borderRadius: [2, 2, 0, 0] }, z: 3,
  }];
}

export function sunshineColor(factor: number) {
  return factor >= .8 ? '#f59e0b' : factor >= .5 ? '#fbbf24' : factor >= .25 ? '#fcd34d' : '#ffeb99';
}
