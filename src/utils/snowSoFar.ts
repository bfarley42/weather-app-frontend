// Snow so far today (GET /api/stations/{id}/snowfall/so-far): an estimate computed on read from NOAA's
// 6-hour snowfall analysis and the station's hourly observations. Types and pure display helpers.

import { hasSnowfall, obsHourLabel, type SnowfallDay } from './snowfall.ts';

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

/** "≈0.6″", or "Trace" below 0.05″ (shown only while it is snowing). */
export function estimateAmount(total: number): string {
  return total < 0.05 ? 'Trace' : `≈${total.toFixed(1)}″`;
}

/** Today: shown only while the day is running and snow has been reported or is falling. */
export function showSoFar(e: SnowSoFar | null | undefined): e is SnowSoFar {
  return !!e && e.show && !e.day_complete;
}

/** "≈0.6″ so far today · estimated" */
export function soFarLabel(e: SnowSoFar): string {
  return `${e.total_in < 0.05 ? 'Trace' : estimateAmount(e.total_in)} so far today · estimated`;
}

/** Yesterday, before the measured value is in: show the estimate in its place. Once the worker has
 *  computed the day (measured_final) the stored day, or its absence, is the answer. */
export function yesterdayEstimate(stored: SnowfallDay | null | undefined, e: SnowSoFar | null | undefined): SnowSoFar | null {
  if (stored || !e || !e.day_complete || e.measured_final) return null;
  return e.total_in >= 0.05 ? e : null;
}

/** The tile on Today: yesterday's measured day, else yesterday's estimate; plus today so far. */
export function todayTileState(stored: SnowfallDay | null | undefined, yesterday: SnowSoFar | null | undefined,
                               today: SnowSoFar | null | undefined) {
  const day = hasSnowfall(stored) ? stored : null;
  const estimate = yesterdayEstimate(stored, yesterday);
  const soFar = showSoFar(today) ? today : null;
  return { day, estimate, soFar, visible: !!(day || estimate || soFar) };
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
