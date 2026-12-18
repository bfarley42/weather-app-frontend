// One "now" for Today. The hero, the scrubber's Now hour, the sky layer and the snowfall card all
// read this one result, built from one observation (same report, same time), so none of them can
// contradict another. Pure functions; tested in tests/nowConditions.test.mjs.

import { isUsableLiveObservation } from './currentEstimate.ts';
import { metarObservedAt } from './metarTime.ts';

/** What is falling now; null when nothing is. */
export type PrecipKind = 'snow' | 'mixed' | 'freezing' | 'ice' | 'rain' | 'drizzle' | 'hail' | 'thunder' | 'unknown';

export interface NowConditions {
  source: 'nws' | 'station';
  /** The report's own time (ms), when known. */
  observedAt: number | null;
  skyCode: string | null;
  /** Present-weather codes. When the report's text names precipitation but it carried no codes,
   *  codes are derived from the text, so the icon and the sky agree with the label. */
  wxCode: string | null;
  label: string | null;
  precip: PrecipKind | null;
  /** Snow is part of what is falling (snow, or rain and snow). */
  snowing: boolean;
}

interface Flags {
  snow: boolean; rain: boolean; drizzle: boolean; freezing: boolean; ice: boolean;
  hail: boolean; thunder: boolean; unknown: boolean; showers: boolean; grains: boolean; sn: boolean;
}

const RANK: Record<string, number> = { light: 1, moderate: 2, heavy: 3 };

/** METAR present-weather codes -> what is falling. Vicinity (VC…), blowing and drifting snow
 *  (BLSN, DRSN) and obscurations (BR, FG, HZ…) are not precipitation. */
export function precipFromCodes(codes: string | null | undefined): { flags: Flags; intensity: string | null; any: boolean } {
  const flags: Flags = { snow: false, rain: false, drizzle: false, freezing: false, ice: false, hail: false, thunder: false, unknown: false, showers: false, grains: false, sn: false };
  let intensity: string | null = null;
  let any = false;
  for (const raw of String(codes ?? '').toUpperCase().split(/\s+/)) {
    if (!raw || raw.startsWith('VC')) continue;
    const level = raw.startsWith('+') ? 'heavy' : raw.startsWith('-') ? 'light' : 'moderate';
    const token = raw.replace(/^[+-]/, '');
    if (/^(BL|DR)/.test(token)) continue;
    let hit = false;
    if (token.includes('TS')) { flags.thunder = true; hit = true; }
    if (token.includes('SH')) flags.showers = true;
    if (token.startsWith('FZ') && /RA|DZ/.test(token)) { flags.freezing = true; hit = true; }
    else {
      if (token.includes('RA')) { flags.rain = true; hit = true; }
      if (token.includes('DZ')) { flags.drizzle = true; hit = true; }
    }
    if (token.includes('SN')) { flags.snow = true; flags.sn = true; hit = true; }
    if (token.includes('SG')) { flags.snow = true; flags.grains = true; hit = true; }
    if (token.includes('PL')) { flags.ice = true; hit = true; }
    if (/GR|GS/.test(token)) { flags.hail = true; hit = true; }
    if (token.includes('UP')) { flags.unknown = true; hit = true; }
    if (!hit) continue;
    any = true;
    if (/RA|DZ|SN|SG|PL|GR|GS|UP/.test(token) && (!intensity || RANK[level] > RANK[intensity])) intensity = level;
  }
  return { flags, intensity, any };
}

function kindOf(f: Flags): PrecipKind {
  if (f.snow && (f.rain || f.drizzle || f.freezing || f.ice)) return 'mixed';
  if (f.freezing) return 'freezing';
  if (f.ice) return 'ice';
  if (f.snow) return 'snow';
  if (f.rain) return 'rain';
  if (f.drizzle) return 'drizzle';
  if (f.hail) return 'hail';
  if (f.thunder) return 'thunder';
  return 'unknown';
}

/** "Light snow", "Heavy rain", "Rain and snow", "Freezing rain", "Thunderstorm"… from codes. */
export function labelFromCodes(codes: string | null | undefined): string | null {
  const { flags: f, intensity, any } = precipFromCodes(codes);
  if (!any) return null;
  const kind = kindOf(f);
  let base: string;
  if (f.thunder) base = f.snow ? 'Thunder snow' : 'Thunderstorm';
  else if (kind === 'mixed') base = f.ice && !f.rain && !f.drizzle && !f.freezing ? 'Snow and sleet' : 'Rain and snow';
  else if (kind === 'freezing') base = f.drizzle && !f.rain ? 'Freezing drizzle' : 'Freezing rain';
  else if (kind === 'ice') base = 'Sleet';
  else if (kind === 'snow') base = f.grains && !f.sn ? 'Snow grains' : f.showers ? 'Snow showers' : 'Snow';
  else if (kind === 'rain') base = f.showers ? 'Rain showers' : 'Rain';
  else if (kind === 'drizzle') base = 'Drizzle';
  else if (kind === 'hail') base = 'Hail';
  else base = 'Precipitation';
  if (f.thunder || intensity === 'moderate' || !intensity) return base;
  return `${intensity === 'light' ? 'Light' : 'Heavy'} ${base.toLowerCase()}`;
}

const TEXT_PRECIP = /\b(snow|rain|drizzle|sleet|ice pellets|freezing|thunder|showers?|hail|precipitation)\b/i;
// Parts of a text that are not falling at the station ("Showers in Vicinity", "Blowing Snow").
const TEXT_NOT_FALLING = /\b(blowing|drifting)\b|\bvicinity\b|\bnearby\b/i;

/** The precipitation a report's text names (NWS textDescription, our condition string), as codes;
 *  null when the text names none. "Light Snow and Fog" -> "-SN". */
export function codesFromText(text: string | null | undefined): string | null {
  const t = String(text ?? '').split(/,|\band\b|\bwith\b|\//i).filter(part => !TEXT_NOT_FALLING.test(part)).join(' and ');
  if (!TEXT_PRECIP.test(t)) return null;
  const sign = /\blight\b/i.test(t) ? '-' : /\bheavy\b/i.test(t) ? '+' : '';
  const snow = /\bsnow\b/i.test(t);
  const showers = /\bshowers?\b/i.test(t);
  const rain = /\brain\b/i.test(t) || (showers && !snow);
  let code: string;
  if (/\bfreezing\b/i.test(t)) code = /\bdrizzle\b/i.test(t) ? 'FZDZ' : 'FZRA';
  else if (/\bsleet\b|\bice pellets\b/i.test(t)) code = snow ? 'SNPL' : 'PL';
  else if (snow && rain) code = 'RASN';
  else if (snow) code = showers ? 'SHSN' : 'SN';
  else if (rain) code = showers ? 'SHRA' : 'RA';
  else if (/\bdrizzle\b/i.test(t)) code = 'DZ';
  else if (/\bhail\b/i.test(t)) code = 'GR';
  else if (/\bthunder/i.test(t)) code = 'TS';
  else code = 'UP';
  if (/\bthunder/i.test(t) && code !== 'TS') code = `TS${code.replace(/^SH/, '')}`;
  return `${sign}${code}`;
}

/** One report -> codes, label and precipitation, consistent with each other. Codes win; the text
 *  counts when it names precipitation the codes lack (so if anything says it is falling, all do). */
export function describeReport(skyCode: string | null | undefined, wxCode: string | null | undefined,
                               text: string | null | undefined) {
  const codes = (wxCode ?? '').trim() || null;
  const fromCodes = precipFromCodes(codes);
  const textCodes = fromCodes.any ? null : codesFromText(text);
  const effective = fromCodes.any ? codes : textCodes ? [textCodes, codes].filter(Boolean).join(' ') : codes;
  const p = precipFromCodes(effective);
  const precip = p.any ? kindOf(p.flags) : null;
  const label = p.any ? labelFromCodes(effective) : (text?.trim() || null);
  return {
    skyCode: skyCode ?? null, wxCode: effective, label, precip,
    snowing: p.any && p.flags.snow,
  };
}

export interface LiveReport {
  observed_at: string; sky_code: string | null; wx_code: string | null; condition: string | null;
}
export interface StationReport {
  observed_at: string | null; metar_raw?: string | null; sky_code: string | null; wx_code: string | null;
  condition: string | null;
}

/** The report time of our own latest row: its METAR's DDHHMMZ, else the row's hour. */
export function stationReportTime(db: StationReport, now: number): number | null {
  const fromMetar = metarObservedAt(db.metar_raw, now);
  if (fromMetar != null) return fromMetar;
  const t = db.observed_at ? Date.parse(db.observed_at) : NaN;
  return Number.isFinite(t) ? t : null;
}

/** Which report is "now": the live NWS one when it is usable and not older than our own latest
 *  report; otherwise our own. Returns true for the live one. */
export function preferLiveReport(live: LiveReport | null | undefined, db: StationReport, now: number): boolean {
  if (!live || !isUsableLiveObservation(live.observed_at, now)) return false;
  const dbAt = stationReportTime(db, now);
  return dbAt == null || Date.parse(live.observed_at) >= dbAt;
}

/** The one "now" for Today. */
export function nowConditions(live: LiveReport | null | undefined, db: StationReport, now: number): NowConditions {
  if (live && preferLiveReport(live, db, now)) {
    return { source: 'nws', observedAt: Date.parse(live.observed_at), ...describeReport(live.sky_code, live.wx_code, live.condition) };
  }
  return { source: 'station', observedAt: stationReportTime(db, now), ...describeReport(db.sky_code, db.wx_code, db.condition) };
}
