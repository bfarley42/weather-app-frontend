// One "now" for Today. The hero, the scrubber's Now hour, the sky layer and the snowfall card all
// read this one result, built from one observation (same report, same time), so none of them can
// contradict another. Pure functions; tested in tests/nowConditions.test.mjs.

import { isUsableLiveObservation } from './currentEstimate.ts';
import { metarSkySensorLimited, withAllLevelSky } from './allLevelSky.ts';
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
  /** What radar contributed (for the observation modal); the hero never names it. */
  radar: RadarUse;
  /** The sky came from the NWS grid (all levels), not the station's ceilometer (see allLevelSky.ts). */
  skyAnalysis: boolean;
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
    if (token.startsWith('FZ') && /RA|DZ/.test(token)) flags.freezing = true;
    if (token.includes('RA')) { flags.rain = true; hit = true; }
    if (token.includes('DZ')) { flags.drizzle = true; hit = true; }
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

const TEXT_PRECIP = /\b(snow|rain|drizzle|sleet|ice pellets|thunder|showers?|hail|precipitation)\b/i;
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
  if (/\bfreezing\s+rain\b/i.test(t)) code = 'FZRA';
  else if (/\bfreezing\s+drizzle\b/i.test(t)) code = 'FZDZ';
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
  const fog = /(?:^|\s)[+-]?FZFG(?:\s|$)/i.test(codes ?? '');
  const label = p.any ? labelFromCodes(effective) : fog ? 'Freezing fog' : (text?.trim() || null);
  return {
    skyCode: skyCode ?? null, wxCode: effective, label, precip,
    snowing: p.any && p.flags.snow,
  };
}

export interface LiveReport {
  observed_at: string; sky_code: string | null; wx_code: string | null; condition: string | null;
  sky_sensor_limited?: boolean | null;
  temp_f?: number | null; dewpoint_f?: number | null; humidity_pct?: number | null;
}
export interface StationReport {
  observed_at: string | null; metar_raw?: string | null; sky_code: string | null; wx_code: string | null;
  condition: string | null;
  temp_f?: number | null; dewpoint_f?: number | null; humidity_pct?: number | null;
}

const SKY_ORDER = ['CLR', 'FEW', 'SCT', 'BKN', 'OVC'];
const SKY_LABEL: Record<string, string> = {
  CLR: 'Clear', SKC: 'Clear', NCD: 'Clear', NSC: 'Clear', FEW: 'Mostly clear', SCT: 'Partly cloudy',
  BKN: 'Mostly cloudy', OVC: 'Cloudy', VV: 'Cloudy',
};
export const skyLabel = (sky: string | null | undefined) => SKY_LABEL[(sky ?? '').toUpperCase()] ?? null;

const METAR_WX = /^(\+|-|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)*(DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)+$|^(\+|-|VC)?TS$|^VC(SH|FG|PO|SS|DS|FC|BL[A-Z]{2})$/;
const METAR_SKY = /^(CLR|SKC|NCD|NSC|FEW|SCT|BKN|OVC|VV)(\d{3})?/;

/** Present weather and the most opaque sky cover from a METAR's own text (the report body, before RMK).
 *  Our hourly row's wx_code/sky_code are combined over the hour (an earlier special's snow, the first
 *  cloud layer), so they can describe a different moment than the row's latest METAR. */
export function metarCodes(metar: string | null | undefined): { wxCode: string | null; skyCode: string | null } | null {
  const tokens = String(metar ?? '').trim().split(/\s+/);
  if (tokens.length < 3 || !tokens.some(t => /^\d{6}Z$/.test(t))) return null;
  const body = tokens.slice(1, tokens.includes('RMK') ? tokens.indexOf('RMK') : undefined);
  const wx = body.filter(t => METAR_WX.test(t));
  let sky: string | null = null;
  for (const t of body) {
    const m = t.match(METAR_SKY);
    if (!m) continue;
    const code = m[1] === 'VV' ? 'OVC' : ['SKC', 'NCD', 'NSC'].includes(m[1]) ? 'CLR' : m[1];
    if (sky == null || SKY_ORDER.indexOf(code) > SKY_ORDER.indexOf(sky)) sky = code;
  }
  return { wxCode: wx.length ? wx.join(' ') : null, skyCode: sky };
}

/** Our own latest report as one observation: codes, label and time all from its METAR when we have it. */
export function stationReport(db: StationReport, now: number) {
  const fromMetar = metarCodes(db.metar_raw);
  const d = fromMetar
    ? describeReport(fromMetar.skyCode, fromMetar.wxCode, null)
    : describeReport(db.sky_code, db.wx_code, db.condition);
  return { ...d, label: d.label ?? skyLabel(d.skyCode), observedAt: stationReportTime(db, now) };
}

/** An instant as the station's local clock, "YYYY-MM-DDTHH:MM:00" (the form the observation modal shows). */
export function stationLocalIso(ms: number, timezone: string | null | undefined): string {
  const parts = (opts: Intl.DateTimeFormatOptions) => {
    try { return new Intl.DateTimeFormat('en-CA', { ...opts, timeZone: timezone || undefined }).formatToParts(ms); }
    catch { return new Intl.DateTimeFormat('en-CA', opts).formatToParts(ms); }
  };
  const p = Object.fromEntries(parts({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`;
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

// ---------------------------------------------------------------------------
// Radar (GET /api/stations/{id}/radar-now: NOAA MRMS at the station's 1 km cell)
// ---------------------------------------------------------------------------
export interface RadarNow {
  status: 'ok' | 'stale' | 'no_coverage' | 'unavailable';
  valid_at: string | null;
  precip_flag: number | null;
  precip_type: 'none' | 'rain' | 'snow' | 'hail' | 'unknown' | null;
  rate_mm_h: number | null;
}

const RADAR_STATUSES = new Set(['ok', 'stale', 'no_coverage', 'unavailable']);
const RADAR_TYPES = new Set(['none', 'rain', 'snow', 'hail', 'unknown']);

export function parseRadarNow(json: unknown): RadarNow {
  const r = (json ?? {}) as Record<string, unknown>;
  if (typeof r.status !== 'string' || !RADAR_STATUSES.has(r.status)) throw new Error('Unexpected radar-now response');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    status: r.status as RadarNow['status'],
    valid_at: typeof r.valid_at === 'string' ? r.valid_at : null,
    precip_flag: num(r.precip_flag),
    precip_type: typeof r.precip_type === 'string' && RADAR_TYPES.has(r.precip_type) ? r.precip_type as RadarNow['precip_type'] : null,
    rate_mm_h: num(r.rate_mm_h),
  };
}

export const RADAR_FRESH_MIN = 6;          // radar older than this is not used
export const RADAR_MIN_RATE_MM_H = 0.1;    // below this radar counts as nothing falling
export const VIRGA_REPORT_MAX_MIN = 20;    // a dry report this recent can veto a radar echo (virga)
// A report of precipitation this recent beats "no echo": radar misses much light precipitation (2026-12-18,
// 984 stations: 22 of 40 reports of precipitation had no echo at the same minute), and routine reports
// are hourly, so radar clears a report only once the next one is overdue.
export const SURFACE_PRECIP_KEEP_MIN = 75;
export const SURFACE_TYPE_KEEP_MIN = 60;   // a report's precipitation type this recent beats radar's
const COOL_STRATIFORM = 10;                // MRMS "cool stratiform rain": often wet snow near freezing

/** What the radar contributed: shown in the observation modal, never in the hero. */
export type RadarEffect = 'confirmed' | 'added' | 'removed' | 'intensity' | 'virga' | 'surface-kept' | 'not-used';
export interface RadarUse { effect: RadarEffect; validAt: number | null; text: string }

/** Liquid rate -> METAR intensity sign. Snow is heavier for the same liquid rate. */
export function intensitySign(rateMmH: number, snow: boolean): '-' | '' | '+' {
  const [light, moderate] = snow ? [1.0, 2.5] : [2.5, 7.6];
  return rateMmH < light ? '-' : rateMmH < moderate ? '' : '+';
}

/** Radar's type, checked against the surface temperature (MRMS can't see freezing level details). */
export function radarKind(radar: RadarNow, tempF: number | null | undefined): 'snow' | 'rain' | 'mixed' | 'hail' | 'unknown' {
  const t = tempF ?? null;
  const type = radar.precip_type;
  if (type === 'hail') return 'hail';
  if (type === 'snow') return t != null && t >= 38 ? 'rain' : 'snow';
  if (type === 'rain') {
    if (t == null) return 'rain';
    if (radar.precip_flag === COOL_STRATIFORM) return t <= 34 ? 'snow' : t <= 37 ? 'mixed' : 'rain';
    return t <= 30 ? 'snow' : t <= 33 ? 'mixed' : 'rain';
  }
  return 'unknown';
}

/** Codes for what radar says is falling. */
export function radarCodes(radar: RadarNow, tempF: number | null | undefined): string {
  const kind = radarKind(radar, tempF);
  const rate = radar.rate_mm_h ?? 0;
  if (kind === 'unknown') return 'UP';
  const sign = intensitySign(rate, kind === 'snow' || kind === 'mixed');
  return kind === 'snow' ? `${sign}SN` : kind === 'mixed' ? `${sign}RASN` : kind === 'hail' ? `${sign}RA GR` : `${sign}RA`;
}

const PRECIP_TOKEN = /^[+-]?(?!VC|BL|DR)[A-Z]*(DZ|RA|SN|SG|PL|GR|GS|UP)/;

/** The report's codes with precipitation removed (mist, fog, haze stay). */
export function withoutPrecip(codes: string | null): string | null {
  const kept = String(codes ?? '').split(/\s+/).filter(t => t && !PRECIP_TOKEN.test(t.toUpperCase()));
  return kept.length ? kept.join(' ') : null;
}

/** The report's precipitation codes with radar's intensity (radar is fresher). */
export function withIntensity(codes: string | null, sign: '-' | '' | '+'): string | null {
  return String(codes ?? '').split(/\s+/).filter(Boolean)
    .map(t => (PRECIP_TOKEN.test(t.toUpperCase()) && !t.toUpperCase().startsWith('TS') ? sign + t.replace(/^[+-]/, '') : t))
    .join(' ') || null;
}


function dryAir(r: LiveReport | StationReport): boolean {
  const t = r.temp_f ?? null, td = r.dewpoint_f ?? null, rh = r.humidity_pct ?? null;
  if (t != null && td != null) return t - td > 5;
  return rh != null && rh < 70;
}

type Described = ReturnType<typeof describeReport>;

function describeRadar(radar: RadarNow, validAt: number, tempF: number | null | undefined, clock: (ms: number) => string): string {
  const rate = radar.rate_mm_h ?? 0;
  const falling = radar.precip_type && radar.precip_type !== 'none' && rate >= RADAR_MIN_RATE_MM_H;
  if (!falling) return `Radar ${clock(validAt)}: nothing falling`;
  const label = labelFromCodes(radarCodes(radar, tempF)) ?? 'Precipitation';
  return `Radar ${clock(validAt)}: ${label.toLowerCase()} (${(rate / 25.4).toFixed(2)} in/h)`;
}

/** Combine the chosen surface report with radar. Radar only counts when it is fresh and newer than
 *  the report. Then: radar decides whether something is falling, except that a very recent dry report
 *  in dry air vetoes an echo (virga) and a recent report of precipitation beats "no echo" (shallow
 *  snow under the beam). When both see precipitation, a recent report keeps its type (radar's
 *  rain/snow split near freezing is unreliable) and radar sets the intensity. */
export function applyRadar(base: Described, report: LiveReport | StationReport, reportAt: number | null,
                           radar: RadarNow | null | undefined, now: number,
                           clock: (ms: number) => string = ms => new Date(ms).toISOString().slice(11, 16) + 'Z'): Described & { radar: RadarUse } {
  const validAt = radar?.valid_at ? Date.parse(radar.valid_at) : NaN;
  const unavailable = (text: string) => ({ ...base, radar: { effect: 'not-used' as const, validAt: Number.isFinite(validAt) ? validAt : null, text } });
  if (!radar || radar.status === 'unavailable') return unavailable('Radar unavailable');
  if (radar.status === 'no_coverage') return unavailable('No radar coverage here');
  if (radar.status !== 'ok' || !Number.isFinite(validAt) || now - validAt > RADAR_FRESH_MIN * 60000) return unavailable('Radar data is out of date');
  const text = describeRadar(radar, validAt, report.temp_f, clock);
  if (reportAt != null && validAt <= reportAt) return { ...base, radar: { effect: 'not-used', validAt, text } };

  const reportAge = reportAt == null ? Infinity : (now - reportAt) / 60000;
  const rate = radar.rate_mm_h ?? 0;
  const radarFalling = !!radar.precip_type && radar.precip_type !== 'none' && rate >= RADAR_MIN_RATE_MM_H;
  const surfaceFalling = base.precip != null;
  const radarUse = (effect: RadarEffect) => ({ effect, validAt, text });
  const rebuild = (codes: string | null, effect: RadarEffect, labelWhenDry: string | null) => {
    const p = precipFromCodes(codes);
    return {
      skyCode: base.skyCode, wxCode: codes,
      label: p.any ? labelFromCodes(codes) : labelWhenDry,
      precip: p.any ? kindOf(p.flags) : null, snowing: p.any && p.flags.snow,
      radar: radarUse(effect),
    };
  };

  if (radarFalling && !surfaceFalling) {
    if (reportAge <= VIRGA_REPORT_MAX_MIN && dryAir(report)) return { ...base, radar: radarUse('virga') };
    const codes = [radarCodes(radar, report.temp_f), base.wxCode].filter(Boolean).join(' ');
    return rebuild(codes, 'added', null);
  }
  if (!radarFalling && surfaceFalling) {
    if (reportAge <= SURFACE_PRECIP_KEEP_MIN) return { ...base, radar: radarUse('surface-kept') };
    const codes = withoutPrecip(base.wxCode);
    const dryLabel = /FG/.test(codes ?? '') ? 'Fog' : skyLabel(base.skyCode);
    return rebuild(codes, 'removed', dryLabel);
  }
  if (radarFalling && surfaceFalling) {
    if (reportAge <= SURFACE_TYPE_KEEP_MIN) {
      const codes = withIntensity(base.wxCode, intensitySign(rate, base.snowing));
      return codes === base.wxCode ? { ...base, radar: radarUse('confirmed') } : rebuild(codes, 'intensity', base.label);
    }
    const codes = [radarCodes(radar, report.temp_f), withoutPrecip(base.wxCode)].filter(Boolean).join(' ');
    return rebuild(codes, 'intensity', base.label);
  }
  return { ...base, radar: radarUse('confirmed') };
}

/** The one "now" for Today: one surface report (see preferLiveReport; ours is read from its METAR),
 *  its sky raised to the NWS grid's all-level cover when an automated sensor could not see it
 *  (`gridSkyPct`: the current hour's grid sky cover, see allLevelSky.ts), combined with radar. */
export function nowConditions(live: LiveReport | null | undefined, db: StationReport, now: number,
                              radar?: RadarNow | null, clock?: (ms: number) => string,
                              gridSkyPct?: number | null): NowConditions {
  if (live && preferLiveReport(live, db, now)) {
    const observedAt = Date.parse(live.observed_at);
    const { skyAnalysis, ...base } = withAllLevelSky(describeReport(live.sky_code, live.wx_code, live.condition),
                                                     live.sky_sensor_limited, gridSkyPct, skyLabel);
    return { source: 'nws', observedAt, skyAnalysis, ...applyRadar(base, live, observedAt, radar, now, clock) };
  }
  const { observedAt, ...own } = stationReport(db, now);
  const { skyAnalysis, ...base } = withAllLevelSky(own, metarSkySensorLimited(db.metar_raw), gridSkyPct, skyLabel);
  return { source: 'station', observedAt, skyAnalysis, ...applyRadar(base, db, observedAt, radar, now, clock) };
}
