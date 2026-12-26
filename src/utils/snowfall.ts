// Snowfall by local day (GET /api/stations/{id}/snowfall): types and pure display helpers.

export type SnowConfidence = 'high' | 'medium' | 'low';
export type SnowSource = 'station' | 'observers' | 'nohrsc' | 'none';

export interface SnowReport {
  report_date: string;
  obs_hour_lst: number | null;
  window_start: string | null;
  window_end: string | null;
  reported_in: number | null;
  trace: boolean;
  assigned_in: number | null;
  method: string | null;
}

export interface SnowObserver {
  id: string;
  network: string;
  name: string;
  distance_mi: number | null;
  bearing: string | null;
  elev_diff_ft: number | null;
  status: string;
  assigned_in: number | null;
  reports: SnowReport[];
}

export interface SnowfallDay {
  date: string;
  snowfall_in: number | null;
  trace: boolean;
  low_in: number | null;
  high_in: number | null;
  snow_depth_in: number | null;
  depth_source: string | null;
  source: SnowSource;
  method: string;
  confidence: SnowConfidence;
  nohrsc_in: number | null;
  nohrsc_complete: boolean;
  observers_considered: number;
  observers: SnowObserver[];
  computed_at: string | null;
}

export interface SnowCredit { key: string; name: string; detail: string; license: string | null; url: string }

export interface SnowfallResponse {
  station_id: string;
  start: string;
  end: string;
  days: SnowfallDay[];
  credits: SnowCredit[];
  note: string;
}

/** Smallest spread worth showing as a range (inches). */
export const RANGE_MIN_SPREAD = 0.3;

export function hasSnowfall(day: SnowfallDay | null | undefined): day is SnowfallDay {
  return !!day && (day.trace || (day.snowfall_in ?? 0) > 0);
}

/** Past-day view: show the tile for snowfall, a trace, or snow on the ground. */
export function hasSnowToShow(day: SnowfallDay | null | undefined): day is SnowfallDay {
  if (!day) return false;
  return day.trace || (day.snowfall_in ?? 0) > 0 || (day.snow_depth_in ?? 0) > 0;
}

export function inches(value: number | null | undefined, digits = 1): string {
  return value == null ? '--' : `${value.toFixed(digits)}"`;
}

export function snowAmount(day: SnowfallDay): string {
  if (day.trace) return 'Trace';
  if (day.snowfall_in == null) return '--';
  if (day.snowfall_in > 0 && day.snowfall_in < 0.1) return inches(day.snowfall_in, 2);
  return inches(day.snowfall_in);
}

/** "3.1–4.0"" when the sources spread enough to matter; null otherwise (and for station measurements). */
export function snowRange(day: SnowfallDay): string | null {
  if (day.source === 'station' || day.low_in == null || day.high_in == null) return null;
  if (day.high_in - day.low_in < RANGE_MIN_SPREAD) return null;
  return `${day.low_in.toFixed(1)}–${day.high_in.toFixed(1)}"`;
}

export function confidenceLabel(c: SnowConfidence): string {
  return c === 'high' ? 'High confidence' : c === 'medium' ? 'Medium confidence' : 'Low confidence';
}

export function sourceLabel(day: SnowfallDay): string {
  if (day.source === 'station') return 'Measured at the station';
  const used = day.observers.filter(o => o.status === 'used').length;
  if (day.source === 'observers') return used === 1 ? 'From 1 nearby observer' : `From ${used} nearby observers`;
  if (day.source === 'nohrsc') {
    const reporting = day.observers.filter(o => o.assigned_in != null).length;
    if (reporting >= 2) return 'NOAA snowfall analysis (nearby observers disagreed)';
    return reporting === 1 ? 'NOAA snowfall analysis (1 nearby observer)' : 'NOAA snowfall analysis (no nearby observers)';
  }
  return 'No snowfall data';
}

/** Morning snow depth. The tile passes hideZero (0" next to new snowfall reads as an error). */
export function depthLabel(day: SnowfallDay, hideZero = false): string | null {
  if (day.snow_depth_in == null) return null;
  if (day.snow_depth_in <= 0) return hideZero ? null : 'No snow on the ground this morning';
  return `${inches(day.snow_depth_in, day.snow_depth_in < 1 ? 1 : 0)} on the ground this morning`;
}

export const STATUS_LABEL: Record<string, string> = {
  used: 'Used',
  outlier: 'Outlier, not used',
  partial: 'Reports incomplete for this day',
  suspect_zero: 'Reported 0" with cold precipitation, not used',
  disagree: 'Disagreed, analysis used',
  single: 'Only observer, analysis used',
  not_used: 'Station measured its own',
};

export const NETWORK_LABEL: Record<string, string> = { cocorahs: 'CoCoRaHS', coop: 'NWS COOP' };

/** "7 AM" style label for an observation hour in local standard time (24 = midnight). */
export function obsHourLabel(hour: number | null): string {
  if (hour == null) return 'time unknown';
  const h = hour % 24;
  if (h === 0) return 'midnight';
  if (h === 12) return 'noon';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

/** Calendar date (YYYY-MM-DD) in a time zone, and date arithmetic on such strings. */
export function localDate(timezone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function parseSnowfall(json: unknown): SnowfallResponse {
  const r = json as SnowfallResponse;
  if (!r || !Array.isArray(r.days)) throw new Error('Unexpected snowfall response');
  return { ...r, days: r.days.map(d => ({ ...d, observers: d.observers ?? [] })), credits: r.credits ?? [] };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-14T07:00" -> "Dec 14, 7 AM" (local standard time, as stored). */
export function windowPointLabel(value: string | null): string {
  if (!value) return '?';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})/.exec(value);
  if (!m) return value;
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${obsHourLabel(Number(m[4]))}`;
}

export function reportLine(r: SnowReport): string {
  const amount = r.trace ? 'a trace' : r.reported_in == null ? 'no amount' : inches(r.reported_in);
  return `Reported ${amount} for ${windowPointLabel(r.window_start)} – ${windowPointLabel(r.window_end)}`;
}

export const METHOD_TEXT: Record<string, string> = {
  native: 'Measured at the station.',
  station_split: "Measured at the station; its 24-hour reports are split across days by when the snow fell.",
  hourly_precip: "Each observer's 24-hour report is split across days by when this station's hourly precipitation fell as snow.",
  nohrsc_6h: "Each observer's 24-hour report is split across days using NOAA's 6-hour snowfall timing.",
  morning_rule: 'Morning reports are counted for the previous day.',
  mixed: "Observers' 24-hour reports are split across days by precipitation timing.",
  nohrsc_grid: "Value from NOAA's National Snowfall Analysis for this location.",
};

/** First day of the snow season containing `date` (July 1). */
export function seasonStart(date: string): string {
  const year = Number(date.slice(0, 4));
  return `${Number(date.slice(5, 7)) >= 7 ? year : year - 1}-07-01`;
}

export interface SnowBar { date: string; inches: number | null; trace: boolean }

/** The `count` days ending at `end`, oldest first. Only days with something to show are stored,
 *  so a day with no row had no snowfall recorded (0); a stored day without a value stays null. */
export function snowBars(days: SnowfallDay[], end: string, count = 14): SnowBar[] {
  const byDate = new Map(days.map(d => [d.date, d]));
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(end, i - count + 1);
    const day = byDate.get(date);
    return { date, inches: day?.trace ? 0 : day ? day.snowfall_in : 0, trace: !!day?.trace };
  });
}

/** Season-to-date snowfall through `end` from the days with a value; null when there are none. */
export function seasonTotal(days: SnowfallDay[], start: string, end: string): number | null {
  const known = days.filter(d => d.date >= start && d.date <= end && (d.trace || d.snowfall_in != null));
  if (!known.length) return null;
  return Math.round(known.reduce((sum, d) => sum + (d.trace ? 0 : d.snowfall_in ?? 0), 0) * 10) / 10;
}
export const snowSeen = 'Snow seen, amount not measured';
export const flurriesSeen = 'Flurries seen, amount not measured';

export function snowPlot(bar: SnowBar, seen: boolean, flurries = false) {
  const amount = bar.trace ? 0 : bar.inches;
  const unmeasured = seen && !bar.trace && !amount;
  const label = bar.trace ? 'Trace' : unmeasured ? (flurries ? flurriesSeen : snowSeen)
    : amount == null ? 'No data' : inches(amount, amount > 0 && amount < 0.1 ? 2 : 1);
  // A null value keeps ECharts' barMinHeight from drawing dry days.
  const value = bar.trace || unmeasured ? 0.01 : amount || null;
  const itemStyle = bar.trace ? { color: '#bce9ff', borderColor: '#67bde6', borderWidth: 1 }
    : unmeasured ? { color: 'transparent', borderColor: '#359acb', borderWidth: 1.5 } : undefined;
  return { value, itemStyle, labelText: label, unmeasured };
}

export function snowTotalText(days: SnowfallDay[], start: string, end: string) {
  const total = seasonTotal(days, start, end);
  if (total === 0 && days.some(d => d.trace && d.date >= start && d.date <= end)) return 'Trace';
  return inches(total);
}

/** Daily chart rows may encode a reported trace as zero. Preserve positive daily measurements. */
export function dailySnowPlots(rows: { obs_date: string; snow_in: number | null }[],
  evidence?: { snowfall?: SnowfallResponse; seen: Set<string> }) {
  const stored = new Map(evidence?.snowfall?.days.map(d => [d.date, d]));
  return rows.map(row => {
    const date = row.obs_date;
    const day = stored.get(date);
    const trace = !!day?.trace && !(row.snow_in && row.snow_in >= 0.1);
    const amount = trace ? 0 : row.snow_in || day?.snowfall_in || row.snow_in;
    const plot = snowPlot({ date, inches: amount, trace }, !!evidence?.seen.has(date));
    const estimated = !row.snow_in && amount && day?.source !== 'station';
    return { ...plot, trace, amount, labelText: plot.labelText + (estimated ? ' estimated' : '') };
  });
}

export function cumulativeSnowText(total: number, bars: { trace: boolean; unmeasured: boolean }[]) {
  if (total === 0 && bars.some(b => b.trace)) return 'Trace';
  if (total === 0 && bars.some(b => b.unmeasured)) return 'Amount not measured';
  return inches(total, 2);
}
