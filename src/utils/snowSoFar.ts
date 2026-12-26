// Snow so far today (GET /api/stations/{id}/snowfall/so-far): an estimate computed on read from NOAA's
// 6-hour snowfall analysis and the station's hourly observations. Types and pure display helpers.

import { addDays, hasSnowToShow, snowSeen, flurriesSeen, hasSnowfall, obsHourLabel, type SnowfallDay } from './snowfall.ts';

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
  return total === 0 ? '--' : total < 0.05 ? '<0.05\u2033' : `${total.toFixed(1)}″`;
}

/** Yesterday, before the measured value is in: show the estimate in its place. Once the worker has
 *  computed the day (measured_final) the stored day, or its absence, is the answer. */
export function yesterdayEstimate(stored: SnowfallDay | null | undefined, e: SnowSoFar | null | undefined): SnowSoFar | null {
  if (stored || !e || !e.day_complete || e.measured_final) return null;
  return e.total_in >= 0.05 ? e : null;
}

/** Today has snow so far: snow reported in an hour of today, or an amount estimated. */
export function snowSoFarToday(e: SnowSoFar | null | undefined): e is SnowSoFar {
  return !!e && !e.day_complete && (e.total_in >= 0.05 || e.hours.some(h => h.snow_coded));
}

/** The snowfall card: a title, the amount, and at most one small tag. */
export interface SnowCard {
  day: 'today' | 'yesterday' | 'past';
  seen?: string;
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
  if (day.snowfall_in == null) return '--';
  if (day.snowfall_in > 0 && day.snowfall_in < 0.1) return day.snowfall_in.toFixed(2) + '\u2033';
  return `${day.snowfall_in.toFixed(1)}″`;
}

/** Today's card. "Today's snowfall" while snow is falling now (`snowingNow`, from the one shared
 *  current observation) or today has snow so far; otherwise "Yesterday's snowfall", measured or,
 *  until it is, estimated. Null when there is nothing to show. */
export function todaySnowCard(stored: SnowfallDay | null | undefined, yesterday: SnowSoFar | null | undefined,
                              today: SnowSoFar | null | undefined, snowingNow: boolean): SnowCard | null {
  const todayLive = today && !today.day_complete ? today : null;
  if (snowingNow || snowSoFarToday(todayLive)) {
    if (!todayLive?.total_in) return seenCard('today');
    return { day: 'today', title: "Today's snowfall", amount: estimateAmount(todayLive?.total_in ?? 0), tag: 'est.',
             stored: null, estimate: todayLive };
  }
  if (hasSnowfall(stored)) {
    return { day: 'yesterday', title: "Yesterday's snowfall", amount: storedAmount(stored), tag: stored.source === 'station' ? null : 'est.', stored, estimate: null };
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
           tag: fell ? (stored.source === 'station' ? null : 'est.') : `${depth < 1 ? depth : Math.round(depth)}″ on ground`, stored, estimate: null };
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

function seenCard(day: 'today' | 'past', flurries = false): SnowCard {
  const seen = flurries ? flurriesSeen : snowSeen;
  return { day, title: day === 'today' ? "Today's snowfall" : 'Snowfall',
    amount: seen, seen, tag: null, stored: null, estimate: null };
}

export function recentSnowCard(end: string, days: SnowfallDay[], seen: Set<string>, historical: boolean,
  current: SnowCard | null, flurries = false): SnowCard | null {
  const stored = days.find(d => d.date === end);
  if (hasSnowfall(stored)) return pastSnowCard(stored);
  if (current?.day === 'today' && current.estimate) return current;
  if (seen.has(end) || current?.seen) return { ...seenCard(historical ? 'past' : 'today', flurries), stored: stored ?? null };
  if (stored && hasSnowToShow(stored)) return pastSnowCard(stored);
  if (current) return current;
  if (!historical && seen.has(addDays(end, -1))) {
    return { ...seenCard('past'), day: 'yesterday', title: "Yesterday's snowfall" };
  }
  const start = addDays(end, -13);
  const recent = (date: string) => date >= start && date <= end;
  if (!days.some(d => recent(d.date) && hasSnowToShow(d)) && ![...seen].some(recent)) return null;
  return { day: historical ? 'past' : 'today', title: 'Snowfall', amount: 'Recent snow',
    tag: 'Past 14 days', stored: stored ?? null, estimate: null };
}
