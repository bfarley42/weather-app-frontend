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
  return !!day && (day.trace || (day.snowfall_in ?? 0) >= 0.1);
}

/** Past-day view: show the tile for snowfall, a trace, or snow on the ground. */
export function hasSnowToShow(day: SnowfallDay | null | undefined): day is SnowfallDay {
  if (!day) return false;
  return day.trace || (day.snowfall_in ?? 0) >= 0.1 || (day.snow_depth_in ?? 0) >= 1;
}

export function inches(value: number | null | undefined, digits = 1): string {
  return value == null ? '--' : `${value.toFixed(digits)}"`;
}

export function snowAmount(day: SnowfallDay): string {
  if (day.snowfall_in == null) return '--';
  if (day.snowfall_in < 0.1) return day.trace ? 'Trace' : '0.0"';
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
  if (day.snow_depth_in < 0.5) return hideZero ? null : 'No snow on the ground this morning';
  return `${inches(day.snow_depth_in, 0)} on the ground this morning`;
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
  hourly_precip: "Each observer's 24-hour report is split across days by when this station's hourly precipitation fell as snow.",
  nohrsc_6h: "Each observer's 24-hour report is split across days using NOAA's 6-hour snowfall timing.",
  morning_rule: 'Morning reports are counted for the previous day.',
  mixed: "Observers' 24-hour reports are split across days by precipitation timing.",
  nohrsc_grid: "Value from NOAA's National Snowfall Analysis for this location.",
};
