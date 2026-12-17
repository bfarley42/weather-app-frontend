// Hours the backend filled by interpolating its neighbours (row.estimated) are drawn dashed:
// the solid line breaks at such an hour and a dashed line spans it from neighbour to neighbour.

export function estimatedSplit<T>(values: (T | null)[], estimated: boolean[]) {
  const solid = values.map((v, i) => (estimated[i] ? null : v));
  const dashed = values.map((v, i) =>
    estimated[i] || estimated[i - 1] || estimated[i + 1] ? v : null);
  return { solid, dashed, any: estimated.some(Boolean) };
}

export const EST_SUFFIX = ':est';

/** Apply to a finished ECharts option: every line series named in `names` (data aligned with
 *  `estimated`) gets a dashed twin for its estimated hours. Twins have id `<name>:est`, no marks,
 *  and are left out of tooltips by isEstimatedTwin. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withEstimatedDashes(option: any, estimated: boolean[], names: string[]) {
  if (!estimated.some(Boolean) || !Array.isArray(option?.series)) return option;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const twins: any[] = [];
  for (const series of option.series) {
    if (!names.includes(series?.name) || !Array.isArray(series.data)) continue;
    const { solid, dashed } = estimatedSplit(series.data, estimated);
    series.data = solid;
    series.connectNulls = false;
    twins.push({
      id: `${series.name}${EST_SUFFIX}`, name: series.name, type: 'line', data: dashed,
      smooth: series.smooth, yAxisIndex: series.yAxisIndex, xAxisIndex: series.xAxisIndex, z: series.z,
      showSymbol: false, symbol: 'none', connectNulls: false, silent: true,
      itemStyle: series.itemStyle, lineStyle: { ...(series.lineStyle ?? {}), type: 'dashed' },
    });
  }
  option.series.push(...twins);
  return option;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const isEstimatedTwin = (param: any) => typeof param?.seriesId === 'string' && param.seriesId.endsWith(EST_SUFFIX);

/** "30°" -> "30° est." for an estimated hour. */
export const estLabel = (text: string, estimated: boolean | undefined) => (estimated ? `${text} est.` : text);
