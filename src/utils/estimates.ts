export type Metric = 'high' | 'low' | 'rain' | 'snow';
export type Estimate = {
  text: string;
  from_station: string | null;
  from_name: string | null;
  method: 'neighbor' | 'open_meteo' | 'visual_crossing' | 'low_gauge' | 'unknown';
};
export type Estimated = Partial<Record<Metric, Estimate>>;
export type Labelled = { estimated?: Estimated | null };

export function reportedTotal(values: (number | null | undefined)[]) {
  const known = values.filter((n): n is number => Number.isFinite(n));
  return known.length ? known.reduce((a,b) => a+b, 0) : null;
}

export function rainSources(rows: {precip_from?: string | null}[], fallback?: string) {
  return [...new Set(rows.map(h => h.precip_from).filter(Boolean))].join(' · ') || fallback;
}

export function sources(rows: Labelled[], key: Metric) {
  return [...new Set(rows.map(r => r.estimated?.[key]?.text).filter(Boolean))].join(' · ');
}

export function comparisonValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function rankValue(value: unknown, station: {estimated_total?: number | null; estimated_text?: string | null}) {
  return station.estimated_total != null || station.estimated_text ? null : comparisonValue(value);
}

// Some older endpoints return a boolean flag instead of per-field metadata.
export function official(value: unknown, estimated: unknown, metric: string) {
  if (!Number.isFinite(value) || estimated === true) return false;
  if (!estimated || typeof estimated !== 'object') return true;
  const key = ({hot_days:'high', cold_days:'low', rainy_days:'rain', hottest:'high', coldest:'low', precipitation:'rain', snowfall:'snow'} as Record<string,string>)[metric] ?? metric;
  return !(estimated as Record<string,unknown>)[key];
}

// ECharts uses HTML for its popups. Keep backend text literal.
export function estimateTip(text?: string) {
  return text ? '<br><small>' + text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') + '</small>' : '';
}

export type HistoryNotes = Partial<Record<Metric, { text: string; years?: number; needed?: number }>>;

export function historyNote(notes: HistoryNotes | undefined, metric: string) {
  const key = ({hot_days:'high', cold_days:'low', rainy_days:'rain', hottest:'high', coldest:'low', precipitation:'rain', snowfall:'snow'} as Record<string,Metric>)[metric];
  return notes?.[key]?.text;
}

type Snow = { date: string; snowfall_in: number | null; trace: boolean };
export function snowGaps(days: Snow[], history: (Labelled & { date: string; snow_in: number | null })[], start: string, end: string) {
  const covered = new Set(days.filter(d => d.trace || d.snowfall_in != null).map(d => d.date));
  return history.filter(d => d.date >= start && d.date <= end && d.estimated?.snow && d.snow_in != null && !covered.has(d.date));
}

export function measuredPoint(values: (number | null)[], days: Labelled[], field: 'high' | 'low' | 'avg', direction: 'min' | 'max') {
  let best: { index: number; value: number } | undefined;
  values.forEach((value, index) => {
    const estimate = days[index]?.estimated;
    if (value == null || !Number.isFinite(value) || (field === 'avg' ? estimate?.high || estimate?.low : estimate?.[field])) return;
    if (!best || (direction === 'max' ? value > best.value : value < best.value)) best = { index, value };
  });
  return best;
}
