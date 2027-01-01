// Snow so far today (GET /api/stations/{id}/snowfall/so-far): an estimate computed on read from NOAA's
// 6-hour snowfall analysis and the station's hourly observations. Types and pure display helpers.

import { addDays, hasSnowToShow, missingSnow, hasSnowfall, obsHourLabel, type SnowfallDay } from './snowfall.ts';

export interface SnowSoFarHour {
  start: string;              // UTC ISO; hour i of the list is local standard hour i
  snow_in: number;
  cum_in: number;
  source: 'nohrsc' | 'asos';
  precip_in: number | null;
  temp_f: number | null;
  snow_coded: boolean;
}

export interface SnowSoFarBlock { end: string; status: string; inches: number | null; used: boolean }

export interface SnowSoFar {
  station_id: string;
  date: string;
  timezone: string;
  as_of: string;
  day_complete: boolean;
  total_in: number;
  nohrsc_in: number;
  asos_in: number;
  snowing_now: boolean;
  show: boolean;
  measured_final: boolean;
  hours: SnowSoFarHour[];
  blocks: SnowSoFarBlock[];
  note: string;
}

export function parseSnowSoFar(json: unknown): SnowSoFar {
  const r = json as SnowSoFar;
  if (!r || typeof r.total_in !== 'number' || !Array.isArray(r.hours)) throw new Error('Unexpected snow-so-far response');
  return { ...r, blocks: r.blocks ?? [] };
}

/** A small estimate is not a reported trace. */
export function estimateAmount(total: number): string {
  return total === 0 ? missingSnow(true) : total < 0.05 ? '<0.05\u2033' : `${total.toFixed(1)}″`;
}

/** Yesterday, before the measured value is in: show the estimate in its place. Once the worker has
 *  computed the day (measured_final) the stored day, or its absence, is the answer. */
export function yesterdayEstimate(stored: SnowfallDay | null | undefined, e: SnowSoFar | null | undefined): SnowSoFar | null {
  if (stored || !e || !e.day_complete || e.measured_final) return null;
  return e.total_in >= 0.05 ? e : null;
}

export function snowSoFarToday(e: SnowSoFar | null | undefined): e is SnowSoFar {
  return !!e && !e.day_complete && e.total_in > 0;
}

/** The snowfall card: a title, the amount, and at most one small tag. */
export interface SnowCard {
  day: 'today' | 'yesterday' | 'past';
  title: string;
  amount: string;
  tag: string | null;
  /** The stored (measured) day behind it, for the modal; null for an estimate. */
  stored: SnowfallDay | null;
  /** The estimate behind it (today so far, or yesterday before it is measured). */
  estimate: SnowSoFar | null;
}

/** Measured amount: "Trace", "0.0″", "2.1″". */
export function storedAmount(day: SnowfallDay): string {
  if (day.trace) return 'Trace';
  if (day.snowfall_in == null) return missingSnow(false);
  if (day.snowfall_in > 0 && day.snowfall_in < 0.1) return day.snowfall_in.toFixed(2) + '\u2033';
  return `${day.snowfall_in.toFixed(1)}″`;
}

/** Prefer a positive live estimate, then yesterday's report. */
export function todaySnowCard(stored: SnowfallDay | null | undefined, yesterday: SnowSoFar | null | undefined,
                              today: SnowSoFar | null | undefined): SnowCard | null {
  if (snowSoFarToday(today)) {
    return { day: 'today', title: "Today's snowfall", amount: estimateAmount(today.total_in), tag: 'est.',
             stored: null, estimate: today };
  }
  if (stored && hasSnowfall(stored)) {
    return { day: 'yesterday', title: "Yesterday's snowfall", amount: storedAmount(stored), tag: stored.trace || stored.source === 'station' ? null : 'est.', stored, estimate: null };
  }
  const estimate = yesterdayEstimate(stored, yesterday);
  if (estimate) {
    return { day: 'yesterday', title: "Yesterday's snowfall", amount: estimateAmount(estimate.total_in), tag: 'est.',
             stored: null, estimate };
  }
  return null;
}

/** A past day's card: the measured amount; when there was none, the snow on the ground is the tag. */
export function pastSnowCard(stored: SnowfallDay | null | undefined): SnowCard | null {
  if (!stored) return null;
  const fell = hasSnowfall(stored);
  const depth = stored.snow_depth_in ?? 0;
  if (!fell && depth <= 0) return null;
  return { day: 'past', title: 'Snowfall', amount: storedAmount(stored),
           tag: fell ? (stored.trace || stored.source === 'station' ? null : 'est.') : `${depth < 1 ? depth : Math.round(depth)}″ on ground`, stored, estimate: null };
}

/** Where the estimate comes from, for the tile and the modal. */
export function estimateSource(e: SnowSoFar): string {
  const noaa = e.nohrsc_in > 0 || e.blocks.some(b => b.used);
  return noaa ? 'NOAA snowfall analysis + station observations' : 'Station observations';
}

export interface SoFarBar { label: string; snow: number; cum: number; source: 'nohrsc' | 'asos' }

/** One bar per local-standard hour of the day so far, with the running total. */
export function soFarBars(e: SnowSoFar): SoFarBar[] {
  return e.hours.map((h, i) => ({ label: obsHourLabel(i), snow: h.snow_in, cum: h.cum_in, source: h.source }));
}

/** Station reports, nearby measurements and depth can open the 14-day window. NOAA alone qualifies only on its own date. */
export function recentSnowCard(end: string, days: SnowfallDay[], historical: boolean,
  current: SnowCard | null): SnowCard | null {
  const start = addDays(end, -13);
  const reports = new Map(days.filter(d => d.source === 'station' && (d.trace || d.snowfall_in != null))
    .map(d => [d.date, d]));
  const report = reports.get(end);
  const stored = report ?? days.find(d => d.date === end);
  const liveAnalysis = !historical && !report && current?.day === 'today' &&
    current.estimate?.date === end && current.estimate.nohrsc_in >= 0.1;
  if (!liveAnalysis && !hasSnowToShow(stored, end) &&
      !days.some(d => d.date >= start && d.date < end && hasSnowToShow(reports.get(d.date) ?? d))) return null;
  if (hasSnowfall(stored)) return pastSnowCard(stored);
  if (!historical && current && !report) return current;
  const depth = stored?.snow_depth_in;
  return { day: historical ? 'past' : 'today', title: 'Snowfall',
    amount: stored?.snowfall_in != null ? storedAmount(stored) : missingSnow(!historical),
    tag: depth && depth > 0 ? depth + '\u2033 on ground' : null, stored: stored ?? null, estimate: null };
}
