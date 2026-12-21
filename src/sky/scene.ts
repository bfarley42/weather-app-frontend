// Pure scene logic for the animated sky: time of day, hourly weather -> scene,
// interpolation between hours, the default replay hour, colors and contrast.
// No DOM here, so it is unit-tested directly (tests/skyScene.test.mjs).

import { comfortLevel } from '../utils/comfort.ts';
import { hourPrecipText, rateStrength } from '../utils/forecastPrecip.ts';
import { anchoredTemp, anchorOffset } from '../utils/todayRange.ts';
import { feelsLikeF } from '../utils/feelsLike.ts';

export type SkyStyle = 'soft' | 'papercut';

// Weather part of a scene; every field interpolates linearly between hours.
export interface SkyWeather {
  cloudCover: number;   // 0-100, total cover
  rain: number;         // 0-1 intensity (drizzle, rain, freezing rain)
  snow: number;         // 0-1 intensity
  fog: number;          // 0-1
  thunder: number;      // 0-1
  windMph: number;
  tempF: number | null;
}

export interface SkyScene extends SkyWeather {
  minutes: number;            // station-local clock, minutes after midnight
  sunrise: number | null;     // minutes; both null with polar set = polar day/night
  sunset: number | null;
  polar?: 'day' | 'night' | null;
  moon?: MoonState | null;    // null/absent: not up, or no data (then no moon is drawn)
}

export interface MoonState {
  fraction: number;           // illuminated fraction 0-1
  waxing: boolean;
  angle: number;              // phase angle, degrees: 0 full ... 180 new
  elevation: number;          // degrees above the horizon
  azimuth: number;            // degrees from north
}

export const WINDOW_START = 8 * 60;
export const WINDOW_END = 18 * 60;
const TWILIGHT = 40;          // minutes either side of sunrise/sunset
const DEFAULT_SUN = [6 * 60, 18 * 60];

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => { const x = clamp(v); return x * x * (3 - 2 * x); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// "7:55 AM", "17:02", or ISO "2026-12-07T07:50:26-05:00" (the station's own clock) -> minutes.
export function parseClock(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const iso = value.match(/T(\d{2}):(\d{2})/);
  if (iso) return Number(iso[1]) * 60 + Number(iso[2]);
  const clock = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!clock) return null;
  let hour = Number(clock[1]);
  const period = clock[3]?.toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour * 60 + Number(clock[2]);
}

export interface Daylight {
  phase: 'night' | 'dawn' | 'day' | 'dusk';
  light: number;        // 0 night .. 1 full day
  twilight: number;     // 0..1 strength of sunrise/sunset colors
  sun: number | null;   // 0..1 position from sunrise to sunset; null when below the horizon
}

export function daylight(minutes: number, sunrise: number | null, sunset: number | null, polar?: 'day' | 'night' | null): Daylight {
  if (sunrise == null || sunset == null) {
    if (polar === 'day') return { phase: 'day', light: 1, twilight: 0, sun: 0.5 };
    if (polar === 'night') return { phase: 'night', light: 0, twilight: 0, sun: null };
    [sunrise, sunset] = DEFAULT_SUN;
  }
  const light = Math.min(smooth((minutes - (sunrise - TWILIGHT)) / (2 * TWILIGHT)),
    smooth(((sunset + TWILIGHT) - minutes) / (2 * TWILIGHT)));
  const near = (edge: number) => clamp(1 - Math.abs(minutes - edge) / TWILIGHT);
  const twilight = Math.max(near(sunrise), near(sunset));
  const up = minutes >= sunrise && minutes <= sunset && sunset > sunrise;
  const phase = twilight > 0 ? (minutes < (sunrise + sunset) / 2 ? 'dawn' : 'dusk') : light > 0.5 ? 'day' : 'night';
  return { phase, light, twilight, sun: up ? (minutes - sunrise) / (sunset - sunrise) : null };
}

// ---------------------------------------------------------------------------
// Hourly observations / forecast hours -> weather
// ---------------------------------------------------------------------------

export interface WxFlags { thunder?: boolean; freezing?: boolean; snow?: boolean; rain?: boolean; drizzle?: boolean; fog?: boolean }

export interface SkyHour {
  minutes: number;                  // bucket centre, station-local
  cloud_cover_pct?: number | null;
  precip_in?: number | null;
  wx_flags?: WxFlags | null;
  wx_intensity?: string | null;     // light | moderate | heavy
  wxcodes?: string | null;          // raw METAR codes (observed only), for mist
  wind_mph?: number | null;
  temp_f?: number | null;
}

const INTENSITY: Record<string, number> = { light: 0.35, moderate: 0.65, heavy: 1 };

// Weather for one hour; null fields mean "unknown" and are filled from neighbours.
export function hourWeather(hour: SkyHour): { [K in keyof SkyWeather]: number | null } {
  const flags = hour.wx_flags ?? {};
  const amount = hour.precip_in != null && hour.precip_in >= 0.01 ? hour.precip_in : 0;
  const coded = !!(flags.rain || flags.drizzle || flags.freezing || flags.snow);
  let level = 0;
  if (coded || amount) {
    const byAmount = amount >= 0.3 ? 1 : amount >= 0.1 ? 0.65 : amount ? 0.35 : 0;
    const byCode = INTENSITY[hour.wx_intensity ?? ''] ?? (coded ? (flags.drizzle && !flags.rain && !flags.snow ? 0.2 : 0.35) : 0);
    level = Math.max(byAmount, byCode);
  }
  const wet = !!(flags.rain || flags.drizzle || flags.freezing);
  let rain = 0, snow = 0;
  if (level) {
    if (flags.snow && wet) { rain = level * 0.75; snow = level * 0.75; }
    else if (flags.snow) snow = level;
    else if (wet) rain = level;
    else if (hour.temp_f != null && hour.temp_f <= 32) snow = level;   // an amount with no code
    else rain = level;
  }
  const mist = /(^|\s)[+-]?BR(\s|$)/i.test(hour.wxcodes ?? '');
  const cover = hour.cloud_cover_pct ?? (level || flags.thunder ? 90 : null);
  return {
    cloudCover: cover,
    rain, snow,
    fog: flags.fog ? 1 : mist ? 0.4 : 0,
    thunder: flags.thunder ? 1 : 0,
    windMph: hour.wind_mph ?? null,
    tempF: hour.temp_f ?? null,
  };
}

export interface Keyframe { minutes: number; weather: SkyWeather }

const FIELDS: (keyof SkyWeather)[] = ['cloudCover', 'rain', 'snow', 'fog', 'thunder', 'windMph', 'tempF'];
const FALLBACK: SkyWeather = { cloudCover: 0, rain: 0, snow: 0, fog: 0, thunder: 0, windMph: 0, tempF: null };

// Sorted keyframes; an unknown value is interpolated from the nearest known
// values either side (or copied from the one side that has one).
export function buildTimeline(hours: SkyHour[]): Keyframe[] {
  const seen = new Set<number>();
  const rows = hours.filter(h => Number.isFinite(h.minutes)).sort((a, b) => a.minutes - b.minutes)
    .filter(h => !seen.has(h.minutes) && !!seen.add(h.minutes));   // one keyframe per bucket
  const raw = rows.map(hourWeather);
  return rows.map((row, i) => {
    const weather = { ...FALLBACK };
    for (const field of FIELDS) {
      const own = raw[i][field];
      if (own != null) { weather[field] = own as never; continue; }
      let before = i - 1, after = i + 1;
      while (before >= 0 && raw[before][field] == null) before--;
      while (after < rows.length && raw[after][field] == null) after++;
      const a = before >= 0 ? raw[before][field] : null;
      const b = after < rows.length ? raw[after][field] : null;
      const value = a != null && b != null
        ? lerp(a, b, (row.minutes - rows[before].minutes) / (rows[after].minutes - rows[before].minutes))
        : a ?? b ?? FALLBACK[field];
      weather[field] = value as never;
    }
    return { minutes: row.minutes, weather };
  });
}

export function interpolateWeather(a: SkyWeather, b: SkyWeather, t: number): SkyWeather {
  const out = { ...a };
  for (const field of FIELDS) {
    const x = a[field], y = b[field];
    out[field] = (x == null || y == null ? (t < 0.5 ? x : y) : lerp(x, y, t)) as never;
  }
  return out;
}

// Weather at a clock time: linear between keyframes, held at either end.
export function weatherAt(frames: Keyframe[], minutes: number): SkyWeather {
  if (!frames.length) return { ...FALLBACK };
  if (minutes <= frames[0].minutes) return { ...frames[0].weather };
  const last = frames[frames.length - 1];
  if (minutes >= last.minutes) return { ...last.weather };
  let i = 1;
  while (frames[i].minutes < minutes) i++;
  const a = frames[i - 1], b = frames[i];
  return interpolateWeather(a.weather, b.weather, (minutes - a.minutes) / (b.minutes - a.minutes));
}

// Replay start: the hour that best shows the day's classified condition, else noon.
const SKY_TARGET: [RegExp, number][] = [[/^sunny/i, 0], [/^mostly sunny/i, 18], [/^partly/i, 50], [/^mostly cloudy/i, 82], [/^cloudy/i, 100]];
export function defaultMinutes(frames: Keyframe[], condition?: string | null): number {
  const inWindow = frames.filter(f => f.minutes >= WINDOW_START && f.minutes <= WINDOW_END);
  const label = condition ?? '';
  const noonish = (f: Keyframe) => Math.abs(f.minutes - 12 * 60);
  const best = (score: (f: Keyframe) => number) => {
    let pick: Keyframe | null = null, top = 0;
    for (const f of inWindow) {
      const s = score(f);
      if (s > top || (s === top && s > 0 && pick && noonish(f) < noonish(pick))) { pick = f; top = s; }
    }
    return pick?.minutes ?? null;
  };
  let found: number | null = null;
  if (/thunder|storm/i.test(label)) found = best(f => f.weather.thunder);
  else if (/snow|flurr/i.test(label)) found = best(f => f.weather.snow);
  else if (/rain|drizzle|shower/i.test(label)) found = best(f => f.weather.rain);
  else if (/fog/i.test(label)) found = best(f => f.weather.fog);
  else {
    const target = SKY_TARGET.find(([pattern]) => pattern.test(label))?.[1];
    if (target != null) found = best(f => 101 - Math.abs(f.weather.cloudCover - target));
  }
  return found ?? 12 * 60;
}

// ---------------------------------------------------------------------------
// A scene from a condition label / live observation (demo page, Today)
// ---------------------------------------------------------------------------

const CONDITIONS: [RegExp, Partial<SkyWeather>][] = [
  [/thunder|storm/i, { cloudCover: 96, rain: 0.8, thunder: 1 }],
  [/\bfreezing\s+(rain|drizzle)\b/i, { cloudCover: 98, rain: 0.55 }],
  [/rain and snow|mix/i, { cloudCover: 97, rain: 0.45, snow: 0.45 }],
  [/flurr/i, { cloudCover: 85, snow: 0.3 }],
  [/heavy snow|blizzard/i, { cloudCover: 100, snow: 1 }],
  [/light snow/i, { cloudCover: 95, snow: 0.35 }],
  [/snow/i, { cloudCover: 97, snow: 0.65 }],
  [/heavy rain/i, { cloudCover: 100, rain: 1 }],
  [/light rain|drizzle|shower/i, { cloudCover: 90, rain: 0.35 }],
  [/rain/i, { cloudCover: 96, rain: 0.65 }],
  [/fog/i, { cloudCover: 90, fog: 1 }],
  [/mostly sunny|mostly clear/i, { cloudCover: 18 }],
  [/partly/i, { cloudCover: 50 }],
  [/mostly cloudy/i, { cloudCover: 82 }],
  [/cloudy|overcast/i, { cloudCover: 98 }],
  [/sunny|clear/i, { cloudCover: 3 }],
];

export function conditionWeather(label: string | null | undefined): SkyWeather {
  const match = CONDITIONS.find(([pattern]) => pattern.test(label ?? ''));
  return { ...FALLBACK, cloudCover: 30, ...(match?.[1] ?? {}) };
}

export const SKY_CODE_COVER: Record<string, number> = { CLR: 0, SKC: 0, NCD: 0, NSC: 0, FEW: 18, SCT: 44, BKN: 75, OVC: 100, VV: 100 };

// Present-weather codes ("-RA BR", "+TSRA") -> flags and intensity, as the backend does.
export function parseWxCodes(codes: string | null | undefined): { flags: WxFlags; intensity: string | null } {
  const flags: WxFlags = {};
  let intensity: string | null = null;
  const rank = (level: string) => ({ light: 1, moderate: 2, heavy: 3 } as Record<string, number>)[level];
  for (const raw of String(codes ?? '').toUpperCase().split(/\s+/)) {
    const token = raw.replace(/^[+-]/, '').replace('BLSN', '').replace('DRSN', '');
    if (!token || token.startsWith('VC')) continue;
    if (token.includes('TS')) flags.thunder = true;
    if ((token.startsWith('FZ') && /RA|DZ/.test(token)) || token.includes('PL')) flags.freezing = true;
    else if (token.includes('RA')) flags.rain = true;
    else if (token.includes('DZ')) flags.drizzle = true;
    if (/SN|SG/.test(token)) flags.snow = true;
    if (token.includes('FG') && !/^(MI|BC|PR)/.test(token)) flags.fog = true;
    if (/RA|DZ|SN|SG|PL|GR|GS|UP/.test(token)) {
      const level = raw.startsWith('+') ? 'heavy' : raw.startsWith('-') ? 'light' : 'moderate';
      if (!intensity || rank(level) > rank(intensity)) intensity = level;
    }
  }
  return { flags, intensity };
}

export function observationWeather(skyCode: string | null | undefined, wxCode: string | null | undefined,
  windMph: number | null | undefined, tempF: number | null | undefined): SkyWeather {
  const { flags, intensity } = parseWxCodes(wxCode);
  const w = hourWeather({
    minutes: 0, cloud_cover_pct: SKY_CODE_COVER[(skyCode ?? '').toUpperCase()] ?? null,
    wx_flags: flags, wx_intensity: intensity, wxcodes: wxCode, wind_mph: windMph, temp_f: tempF,
  });
  return { ...FALLBACK, ...Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v ?? FALLBACK[k as keyof SkyWeather]])) } as SkyWeather;
}

// ---------------------------------------------------------------------------
// API rows -> hours (hourly-day observations, forecast-hours grid)
// ---------------------------------------------------------------------------

export type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

// hourly-day rows (observed), the whole local day. Older APIs lack the scene fields: fall back to codes.
export function observedHours(rows: Row[]): SkyHour[] {
  return rows.flatMap(row => {
    const hour = Number(str(row.ts_local)?.slice(11, 13));
    if (!(hour >= 0 && hour <= 23)) return [];
    const codes = str(row.wxcodes);
    const parsed = row.wx_flags ? null : parseWxCodes(codes);
    const sky = (str(row.sky_total) ?? str(row.skyc1) ?? '').toUpperCase();
    return [{
      minutes: hour * 60 + 30,
      cloud_cover_pct: num(row.cloud_cover_pct) ?? SKY_CODE_COVER[sky] ?? null,
      precip_in: num(row.precip_in),
      wx_flags: (row.wx_flags as WxFlags | undefined) ?? parsed?.flags ?? null,
      wx_intensity: str(row.wx_intensity) ?? parsed?.intensity ?? null,
      wxcodes: codes, wind_mph: num(row.avg_wspd_mph), temp_f: num(row.tmpf),
    }];
  });
}

// forecast-hours rows (NWS grid).
export function forecastSkyHours(rows: Row[]): SkyHour[] {
  return rows.map(row => ({
    minutes: (num(row.local_hour) ?? 12) * 60 + 30,
    cloud_cover_pct: num(row.cloud_cover_pct), precip_in: num(row.precip_in),
    wx_flags: (row.wx_flags as WxFlags | undefined) ?? null, wx_intensity: str(row.wx_intensity),
    wind_mph: num(row.wind_mph), temp_f: num(row.temp_f),
  }));
}

export const clockLabel = (minutes: number) => {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60) % 24, m = total % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// Plain props (demo page, Today) -> scene.
export interface SceneProps {
  scene?: SkyScene;
  condition?: string | null;            // classifier label, e.g. "Light rain"
  cloudCover?: number | null;           // 0-100, overrides the label's default
  precipType?: 'none' | 'rain' | 'snow' | 'mix' | null;
  precipIntensity?: number | null;      // 0-1
  windMph?: number | null;
  localTime?: number | string | null;   // minutes after midnight or "14:30"
  sunrise?: number | string | null;     // minutes, "7:50 AM" or ISO with the station's offset
  sunset?: number | string | null;
  moon?: MoonState | null;              // only when up; see moonState()
}

export function sceneFromProps(p: SceneProps): SkyScene {
  if (p.scene) return p.scene;
  const weather = conditionWeather(p.condition);
  if (p.cloudCover != null) weather.cloudCover = p.cloudCover;
  if (p.precipType != null) {
    const level = p.precipIntensity ?? (p.precipType === 'none' ? 0 : 0.6);
    weather.rain = p.precipType === 'rain' ? level : p.precipType === 'mix' ? level * 0.75 : 0;
    weather.snow = p.precipType === 'snow' ? level : p.precipType === 'mix' ? level * 0.75 : 0;
  } else if (p.precipIntensity != null) {
    if (weather.rain) weather.rain = p.precipIntensity;
    if (weather.snow) weather.snow = p.precipIntensity;
  }
  if (p.windMph != null) weather.windMph = p.windMph;
  const now = new Date();
  return {
    ...weather,
    minutes: parseClock(p.localTime ?? null) ?? now.getHours() * 60 + now.getMinutes(),
    sunrise: parseClock(p.sunrise ?? null),
    sunset: parseClock(p.sunset ?? null),
    moon: p.moon ?? null,
  };
}

// ---------------------------------------------------------------------------
// Moon: phase from the date/time, position from the backend's track (/sky)
// ---------------------------------------------------------------------------

const DEG = Math.PI / 180;
const SYNODIC = 29.530588853;
const norm360 = (v: number) => ((v % 360) + 360) % 360;

export interface MoonPhase { fraction: number; waxing: boolean; angle: number; age: number }

// Meeus, Astronomical Algorithms ch. 48 (low precision): phase angle from the mean
// elongation and the main perturbations. Good to about 1% of illumination.
export function moonPhase(ms: number): MoonPhase {
  const T = (ms / 86400000 + 2440587.5 - 2451545) / 36525;
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const i = 180 - D - 6.289 * Math.sin(Mp * DEG) + 2.1 * Math.sin(M * DEG) - 1.274 * Math.sin((2 * D - Mp) * DEG)
    - 0.658 * Math.sin(2 * D * DEG) - 0.214 * Math.sin(2 * Mp * DEG) - 0.11 * Math.sin(D * DEG);
  const fraction = (1 + Math.cos(i * DEG)) / 2;
  return { fraction, waxing: D < 180, angle: Math.acos(clamp(2 * fraction - 1, -1, 1)) / DEG, age: D / 360 * SYNODIC };
}

export function phaseName(p: { fraction: number; waxing: boolean }): string {
  if (p.fraction < 0.03) return 'New moon';
  if (p.fraction > 0.97) return 'Full moon';
  if (Math.abs(p.fraction - 0.5) < 0.03) return p.waxing ? 'First quarter' : 'Last quarter';
  return `${p.waxing ? 'Waxing' : 'Waning'} ${p.fraction < 0.5 ? 'crescent' : 'gibbous'}`;
}

export interface MoonSample { minutes: number; elevation: number; azimuth: number }
export interface MoonTrack { midnightMs: number; samples: MoonSample[] }

// /api/stations/{id}/sky -> track; null when the response is unusable.
export function moonTrack(body: unknown): MoonTrack | null {
  const b = body as { midnight_utc?: unknown; moon?: unknown } | null;
  const midnightMs = typeof b?.midnight_utc === 'string' ? Date.parse(b.midnight_utc) : NaN;
  if (!Number.isFinite(midnightMs) || !Array.isArray(b?.moon)) return null;
  const samples = (b.moon as Row[]).flatMap(s => {
    const minutes = num(s.minutes), elevation = num(s.elevation), azimuth = num(s.azimuth);
    return minutes == null || elevation == null || azimuth == null ? [] : [{ minutes, elevation, azimuth }];
  }).sort((a, c) => a.minutes - c.minutes);
  return samples.length >= 2 ? { midnightMs, samples } : null;
}

// Position at a local clock time; azimuth interpolates the short way round north.
export function moonPosition(track: MoonTrack, minutes: number): { elevation: number; azimuth: number } | null {
  const s = track.samples;
  if (minutes < s[0].minutes || minutes > s[s.length - 1].minutes) return null;
  let i = 1;
  while (i < s.length - 1 && s[i].minutes < minutes) i++;
  const a = s[i - 1], b = s[i];
  const t = b.minutes === a.minutes ? 0 : (minutes - a.minutes) / (b.minutes - a.minutes);
  let delta = b.azimuth - a.azimuth;
  if (delta > 180) delta -= 360; else if (delta < -180) delta += 360;
  return { elevation: lerp(a.elevation, b.elevation, t), azimuth: norm360(a.azimuth + delta * t) };
}

// The moon for the scene, only while it is above the horizon.
export function moonState(track: MoonTrack | null | undefined, minutes: number): MoonState | null {
  if (!track) return null;
  const position = moonPosition(track, minutes);
  if (!position || position.elevation <= 0) return null;
  const phase = moonPhase(track.midnightMs + minutes * 60000);
  if (phase.fraction < 0.015) return null;     // new moon: nothing to see
  return { fraction: phase.fraction, waxing: phase.waxing, angle: phase.angle, ...position };
}

// ---------------------------------------------------------------------------
// The scrubbed hour in plain language, and the condition ribbon
// ---------------------------------------------------------------------------

export const DAY_END = 24 * 60;
export const PLAY_START = WINDOW_START;     // past and forecast days start at 8 AM

export function playbackStart(nowMinutes: number | null) {
  return nowMinutes ?? PLAY_START;
}

export type HourKind = 'observed' | 'now' | 'forecast';

export interface HourSummary {
  hour: number;                 // local clock hour 0..23
  kind: HourKind;
  label: string | null;         // backend hour_condition label
  skyCode: string | null;
  wxCode: string | null;
  tempF: number | null;
  feelsLikeF: number | null;
  windMph: number | null;
  windDirDeg: number | null;
  row: Row;                     // the source row (METAR modal for observed hours)
  estimated?: boolean;          // observed hour filled from its neighbours (backend; not a report)
  // Forecast hours only: expected liquid precip and snow (inches), chance, and whether the
  // day is inside the amount horizon (false: show the chance, not amounts).
  precipIn?: number | null;
  snowIn?: number | null;
  popPct?: number | null;
  amountsShown?: boolean | null;
}

// NWS feels-like: the one formula, shared with the backend (utils/feelsLike.ts).
export const feelsLike = (tempF: number | null, rh: number | null, windMph: number | null): number | null =>
  feelsLikeF(tempF, rh, windMph);

/** The scrubbed hour's numbers as the hero shows them. The temperature falls back to the sky
 *  timeline's (interpolated) value when the hour has none, and the feels-like always comes from the
 *  temperature shown, so "Feels like --" appears only when there is no temperature at all. */
export function scrubValues(current: Pick<HourSummary, 'tempF' | 'feelsLikeF' | 'windMph' | 'windDirDeg'> | null,
                            timelineTempF: number | null) {
  const tempF = current?.tempF ?? timelineTempF;
  const windMph = current?.windMph ?? null;
  const own = current?.tempF != null ? current.feelsLikeF : null;
  return { tempF, windMph, windDirDeg: current?.windDirDeg ?? null, feelsLikeF: own ?? feelsLike(tempF, null, windMph) };
}

export function hourSummaries(rows: Row[], mode: 'past' | 'forecast'): HourSummary[] {
  const seen = new Set<number>();
  return rows.flatMap(row => {
    const hour = mode === 'past' ? Number(str(row.ts_local)?.slice(11, 13)) : num(row.local_hour);
    if (hour == null || !(hour >= 0 && hour <= 23) || seen.has(hour)) return [];   // DST repeat: first wins
    seen.add(hour);
    const c = (row.condition ?? null) as { label?: unknown; sky_code?: unknown; wx_code?: unknown } | null;
    const tempF = mode === 'past' ? num(row.tmpf) : num(row.temp_f);
    const windMph = mode === 'past' ? num(row.avg_wspd_mph) : num(row.wind_mph);
    return [{
      hour, kind: mode === 'past' ? 'observed' as const : 'forecast' as const,
      label: str(c?.label), skyCode: str(c?.sky_code), wxCode: str(c?.wx_code),
      tempF, windMph,
      feelsLikeF: mode === 'past' ? num(row.feelslike_f) ?? feelsLike(tempF, num(row.relh_pct), windMph)
        : num(row.feels_like_f) ?? feelsLike(tempF, num(row.humidity_pct), windMph),
      ...(mode === 'past' && row.estimated === true ? { estimated: true } : {}),
      windDirDeg: mode === 'past' ? num(row.drct_deg) : num(row.wind_dir_deg), row,
      ...(mode === 'forecast' ? {
        precipIn: num(row.precip_in), snowIn: num(row.snow_in), popPct: num(row.pop_pct),
        amountsShown: typeof row.amounts_shown === 'boolean' ? row.amounts_shown : null,
      } : {}),
    }];
  }).sort((a, b) => a.hour - b.hour);
}

// Today's forecast rows after the current hour, shifted toward the live report (utils/todayRange):
// temperature by (live - forecast now), feels-like by its own offset when both are known.
export function anchorForecastRows(rows: Row[], nowHour: number, nowTemp: number | null, nowFeels: number | null): Row[] {
  const points = (key: 'temp_f' | 'feels_like_f') => rows.map(r => ({ hour: num(r.local_hour) ?? -1, temp: num(r[key]) }));
  const tempOffset = anchorOffset(points('temp_f'), nowHour, nowTemp);
  const feelsOffset = nowFeels != null && rows.some(r => num(r.feels_like_f) != null)
    ? anchorOffset(points('feels_like_f'), nowHour, nowFeels) : tempOffset;
  return rows.map(row => {
    const hour = num(row.local_hour);
    if (hour == null || hour <= nowHour) return row;
    const ahead = hour - nowHour;
    return { ...row, temp_f: anchoredTemp(num(row.temp_f), tempOffset, ahead),
      feels_like_f: anchoredTemp(num(row.feels_like_f), feelsOffset, ahead) };
  });
}

// Today: observed hours before the current hour, the live value for the current hour,
// and the NWS forecast after it (anchored to the live value).
export function todayTimeline(observed: Row[], rawForecast: Row[], nowMinutes: number, now: SkyHour, nowSummary: Omit<HourSummary, 'hour' | 'kind'>) {
  const nowHour = Math.floor(nowMinutes / 60);
  const forecast = anchorForecastRows(rawForecast, nowHour, nowSummary.tempF, nowSummary.feelsLikeF);
  const obsHours = observedHours(observed).filter(h => Math.floor(h.minutes / 60) < nowHour);
  const fcHours = forecastSkyHours(forecast).filter(h => Math.floor(h.minutes / 60) > nowHour);
  const summaries = [
    ...hourSummaries(observed, 'past').filter(h => h.hour < nowHour),
    { ...nowSummary, hour: nowHour, kind: 'now' as const },
    ...hourSummaries(forecast, 'forecast').filter(h => h.hour > nowHour),
  ];
  return { hours: [...obsHours, { ...now, minutes: nowMinutes }, ...fcHours], summaries };
}

// The hour bucket a clock time falls in (midnight at the end is the 11 PM hour).
export function hourAt(hours: HourSummary[], minutes: number): HourSummary | null {
  const hour = Math.min(23, Math.floor(minutes / 60));
  return hours.find(h => h.hour === hour) ?? null;
}

// Night wording for sky-only labels.
export function displayLabel(label: string | null, isDay: boolean): string | null {
  if (!label || isDay) return label;
  return label === 'Sunny' ? 'Clear' : label === 'Mostly sunny' ? 'Mostly clear' : label;
}

export function isDaytime(minutes: number, sunrise: number | null, sunset: number | null): boolean {
  const [rise, set] = sunrise != null && sunset != null ? [sunrise, sunset] : DEFAULT_SUN;
  return minutes >= rise && minutes < set;
}

// Ribbon colors, chosen to read on the dark glass scrubber.
const RIBBON: Record<string, string> = {
  'Sunny': '#fbbf24', 'Mostly sunny': '#fcd34d', 'Clear': '#818cf8', 'Mostly clear': '#a5b4fc',
  'Partly cloudy': '#a8b6c9', 'Mostly cloudy': '#7d8aa1', 'Cloudy': '#5d687c', 'Fog': '#b4bac4',
  'Drizzle': '#93c5fd', 'Light rain': '#60a5fa', 'Rain': '#3b82f6', 'Heavy rain': '#1d4ed8',
  'Light snow': '#dbeafe', 'Snow': '#eff6ff', 'Heavy snow': '#ffffff', 'Rain and snow': '#a5f3fc',
  'Freezing rain': '#22d3ee', 'Thunderstorms': '#a78bfa',
};
export const RIBBON_UNKNOWN = '#475569';
const PRECIP_LABELS = new Set(['drizzle', 'light rain', 'rain', 'heavy rain', 'light snow', 'snow', 'heavy snow',
  'rain and snow', 'freezing rain', 'thunderstorms']);
export const isPrecipLabel = (label: string | null) => !!label && PRECIP_LABELS.has(label.toLowerCase());
const RIBBON_LOWER = Object.fromEntries(Object.entries(RIBBON).map(([k, v]) => [k.toLowerCase(), v]));
// Case-insensitive: live NWS text ("Mostly Clear") uses title case.
export const ribbonColor = (label: string | null) => (label && RIBBON_LOWER[label.toLowerCase()]) || RIBBON_UNKNOWN;

// Where a clock time sits on the range input's track: the thumb travels between its
// half-widths, so stops line up with the thumb at that time. The thumb width is the
// CSS variable --thumb on .sky-track (18 px; 44 px touch target on phones).
export const THUMB_PX = 18;
export const trackPos = (minutes: number) =>
  `calc(var(--thumb, ${THUMB_PX}px) / 2 + (100% - var(--thumb, ${THUMB_PX}px)) * ${(clamp(minutes / DAY_END)).toFixed(4)})`;

const withAlpha = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return alpha >= 1 ? hex : `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

const rgbHex = (c: RGB) => `#${c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

export type RibbonMode = 'daylight' | 'conditions' | 'feels';
export const RIBBON_MODES: RibbonMode[] = ['daylight', 'conditions', 'feels'];

// Daylight ribbon, strictly from the sun for the station and date (astral, via /sky):
// night dark gray, civil twilight mid gray, day near-white, blending over BLEND
// minutes either side of civil dawn, sunrise, sunset and civil dusk. Neutral grays only.
export interface SunTimes {
  dawn: number | null;        // civil dawn, minutes after local midnight
  sunrise: number | null;
  sunset: number | null;
  dusk: number | null;        // civil dusk
  polar?: 'day' | 'night' | null;   // the sun doesn't rise or doesn't set this day
}
export const DAYLIGHT_NIGHT: RGB = [64, 64, 64];        // #404040
export const DAYLIGHT_TWILIGHT: RGB = [128, 128, 128];  // #808080
export const DAYLIGHT_DAY: RGB = [230, 230, 230];       // #e6e6e6, ~10% gray
const BLEND = 10;
const ESTIMATED_TWILIGHT = 30;   // only until /sky answers: civil twilight ~30 min at mid latitudes

// Sun times from /sky; without them (still loading, or failed), estimated from sunrise/sunset.
export function sunTimes(sunrise: number | null, sunset: number | null,
  sky?: { dawn: number | null; dusk: number | null; polar: 'day' | 'night' | null } | null): SunTimes {
  if (sky) return { dawn: sky.dawn, sunrise, sunset, dusk: sky.dusk, polar: sky.polar };
  const [rise, set] = sunrise != null && sunset != null ? [sunrise, sunset] : DEFAULT_SUN;
  return { dawn: rise - ESTIMATED_TWILIGHT, sunrise: rise, sunset: set, dusk: set + ESTIMATED_TWILIGHT };
}

// Each event with its direction (+1 brighter after it, -1 darker) and blend half-width.
function sunEvents(sun: SunTimes): { at: number; dir: number; half: number; }[] {
  let { dawn, dusk } = sun;
  const { sunrise, sunset } = sun;
  // Dusk after midnight / dawn before it (long summer twilight) come back as clock times.
  if (dusk != null && sunset != null && dusk < sunset) dusk += DAY_END;
  if (dawn != null && sunrise != null && dawn > sunrise) dawn -= DAY_END;
  const gap = (a: number | null, b: number | null) => (a != null && b != null ? Math.abs(b - a) / 2 : BLEND);
  const morning = Math.min(BLEND, gap(dawn, sunrise)), evening = Math.min(BLEND, gap(sunset, dusk));
  return [
    { at: dawn, dir: 1, half: morning }, { at: sunrise, dir: 1, half: morning },
    { at: sunset, dir: -1, half: evening }, { at: dusk, dir: -1, half: evening },
  ].filter((e): e is { at: number; dir: number; half: number } => e.at != null);
}

// 0 night .. 1 civil twilight .. 2 day.
export function sunLevel(minutes: number, sun: SunTimes): number {
  const sunUpAndDown = sun.sunrise != null && sun.sunset != null;
  if (!sunUpAndDown && sun.polar === 'day') return 2;
  // Polar night starts dark (civil dawn/dusk, if any, lift midday to twilight); a white
  // night (sun sets but never 6 degrees below) never gets darker than twilight.
  const base = sunUpAndDown && (sun.dawn == null || sun.dusk == null) ? 1 : 0;
  const events = sunEvents(sun);
  const at = (m: number) => events.reduce((v, e) => v + e.dir * smooth((m - (e.at - e.half)) / (2 * e.half)), base);
  // After midnight, still in the previous evening's twilight when dusk came after midnight.
  return clamp(Math.max(at(minutes), at(minutes + DAY_END)), 0, 2);
}

export function daylightColor(minutes: number, sun: SunTimes): RGB {
  const v = sunLevel(minutes, sun);
  return v <= 1 ? mix(DAYLIGHT_NIGHT, DAYLIGHT_TWILIGHT, v) : mix(DAYLIGHT_TWILIGHT, DAYLIGHT_DAY, v - 1);
}

// Gradient stops at midnight, both midnights and around each event (the level is flat between).
export function daylightGradient(sun: SunTimes): string {
  const marks = new Set([0, DAY_END]);
  for (const e of sunEvents(sun)) {
    for (const f of [-1, -0.5, 0, 0.5, 1]) {
      const m = Math.round((e.at + f * e.half) * 10) / 10;
      if (m > 0 && m < DAY_END) marks.add(m);
    }
  }
  const stops = [...marks].sort((x, y) => x - y).map(m => `${rgbHex(daylightColor(m, sun))} ${trackPos(m)}`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

// The comfort color for an hour's feels-like ("Feels like" ribbon).
export const feelsColor = (feelsLikeF: number | null) => comfortLevel(feelsLikeF)?.color ?? RIBBON_UNKNOWN;

// CSS background for the track, midnight to midnight: each hour's color (its condition,
// or its feels-like comfort level) at the middle of its hour, blending into its
// neighbours; hours outside 8 AM-6 PM dimmed (the day icon summarizes 8-6), and
// forecast hours faded on Today.
export function ribbonGradient(hours: HourSummary[], sunrise: number | null, sunset: number | null,
  mode: RibbonMode = 'conditions', sun?: SunTimes): string {
  if (mode === 'daylight') return daylightGradient(sun ?? sunTimes(sunrise, sunset));
  const colors = hours.map(h => {
    const mid = h.hour * 60 + 30;
    const label = displayLabel(h.label, isDaytime(mid, sunrise, sunset));
    const color = mode === 'feels' ? feelsColor(h.feelsLikeF) : ribbonColor(label);
    // Conditions: a forecast hour's precipitation color deepens with its expected rate.
    const rate = mode === 'conditions' && h.kind === 'forecast' && isPrecipLabel(label) ? rateStrength(h.precipIn ?? null) : 1;
    return `${withAlpha(color, (h.kind === 'forecast' && hours.some(x => x.kind === 'now') ? 0.5 : 1) * rate)} ${trackPos(mid)}`;
  });
  const shade = 'rgba(15,23,42,0.45)';
  const dim = `linear-gradient(90deg, ${shade} 0, ${shade} ${trackPos(WINDOW_START)}, transparent ${trackPos(WINDOW_START)}, `
    + `transparent ${trackPos(WINDOW_END)}, ${shade} ${trackPos(WINDOW_END)}, ${shade} 100%)`;
  const ribbon = !colors.length ? RIBBON_UNKNOWN
    : colors.length === 1 ? colors[0].split(' ')[0]
    : `linear-gradient(90deg, ${colors.join(', ')})`;
  return `${dim}, ${ribbon}`;
}

const hourName = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;

// "2 PM · Cloudy · 38° · Chilly" (comfort from the hour's feels-like; the hero shows the
// wind); the current hour on Today reads "Now".
export function hourLine(h: HourSummary, isDay: boolean): string {
  const parts = [h.kind === 'now' ? 'Now' : hourName(h.hour), displayLabel(h.label, isDay) ?? 'No report'];
  if (h.kind === 'forecast') {
    const precip = hourPrecipText(h.precipIn ?? null, h.snowIn ?? null, h.popPct ?? null, h.amountsShown ?? null);
    if (precip) parts.push(precip);
  }
  if (h.tempF != null) parts.push(`${Math.round(h.tempF)}°`);
  const comfort = comfortLevel(h.feelsLikeF);
  if (comfort) parts.push(comfort.label);
  return parts.join(' · ');
}

// Hero caption for the scrubbed hour.
export function hourCaption(h: Pick<HourSummary, 'hour' | 'kind'> & { estimated?: boolean }): string {
  if (h.kind === 'now') return 'Now';
  if (h.kind === 'forecast') return `Forecast for ${hourName(h.hour)}`;
  return h.estimated ? `Estimated for ${hourName(h.hour)}` : `Observed at ${hourName(h.hour)}`;
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg: number | null) => (deg == null ? null : COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]);

// ---------------------------------------------------------------------------
// Where the sun and moon sit (fractions of the sky box), shared by the canvas
// and the readability veil, which thins around them so they stay luminous.
// ---------------------------------------------------------------------------

export interface SunPlacement {
  x: number; y: number; low: number; up: number; disc: number; glow: number; thin: number;
  behind: number;   // 0-1 strength of the faint, diffuse sun seen through the clouds
  spread: number;   // 0-1 how diffuse that disk is (grows with cover)
}

// A faint sun disk shows through clouds by day: dimmer and more diffuse as cover rises,
// hidden only under a full overcast with precipitation (and thinned by fog).
export function sunBehindClouds(up: number, cover: number, rain: number, snow: number, fog: number): { behind: number; spread: number } {
  const cloudy = smooth((cover - 0.3) / 0.35);                     // only once clouds are around
  const strength = lerp(0.75, 0.42, clamp((cover - 0.5) / 0.5));    // dimmer as cover thickens
  // Overcast (fully from 97%) with precipitation hides it.
  const open = clamp((0.97 - cover) / 0.09), wet = clamp(Math.max(rain, snow) * 3);
  const shown = 1 - (1 - open) * wet;
  return {
    behind: up * cloudy * strength * shown * (1 - fog * 0.6),
    spread: clamp((cover - 0.3) / 0.7),
  };
}

export function sunPlacement(scene: SkyScene): SunPlacement | null {
  const day = daylight(scene.minutes, scene.sunrise, scene.sunset, scene.polar);
  if (day.sun == null) return null;
  const arc = Math.sin(Math.PI * day.sun);
  const cover = scene.cloudCover / 100;
  const up = clamp(day.light + day.twilight);
  const clear = (1 - cover) ** 1.5 * (1 - scene.fog * 0.6);
  return {
    x: 0.14 + 0.72 * day.sun, y: 0.56 - 0.42 * arc,
    low: clamp(Math.max(day.twilight, 1 - arc * 3.2)),          // near the horizon: warmer, larger
    up,
    disc: up * clamp((0.85 - cover) * 2.2) * (1 - Math.min(1, scene.rain * 1.5))
      * (1 - Math.min(1, scene.snow * 1.5)) * (1 - scene.fog),
    glow: up * Math.max(clear, 0.12 * (1 - scene.rain) * (1 - scene.fog)),
    thin: clamp(cover / 0.6),                                   // thin cover diffuses the disc
    ...sunBehindClouds(up, cover, scene.rain, scene.snow, scene.fog),
  };
}

export function moonPlacement(moon: MoonState): { x: number; y: number } {
  return {
    x: 0.08 + 0.84 * clamp((moon.azimuth - 60) / 240),
    y: 0.56 - 0.48 * Math.sin(Math.min(90, moon.elevation) * DEG),
  };
}

// Thinnest veil allowed over the sun/moon: white text on card glass over pure white
// behind this veil still reads at 4.5:1 (tests/skyMoon.test.mjs).
export const VEIL_FLOOR = 0.05;

// CSS for the veil: uniform, or thinned in a soft circle around a visible sun/moon.
export function veilBackground(scene: SkyScene, alpha: number): string {
  const solid = `rgba(0,0,0,${alpha.toFixed(3)})`;
  const sun = sunPlacement(scene);
  let spot: { x: number; y: number; k: number } | null = null;
  if (sun && sun.disc > 0.05) spot = { x: sun.x, y: sun.y, k: 0.85 * sun.disc };
  else if (scene.moon) {
    const light = daylight(scene.minutes, scene.sunrise, scene.sunset, scene.polar).light;
    const clear = clamp(1 - scene.cloudCover / 90) * (1 - scene.fog);
    const k = 0.6 * clear * (1 - light * 0.5);
    if (k > 0.05) spot = { ...moonPlacement(scene.moon), k };
  }
  if (!spot) return solid;
  const inner = `rgba(0,0,0,${Math.max(Math.min(alpha, VEIL_FLOOR), alpha * (1 - spot.k)).toFixed(3)})`;
  return `radial-gradient(circle at ${(spot.x * 100).toFixed(2)}% ${(spot.y * 100).toFixed(2)}%, ${inner} 0, ${inner} 4.5vmin, ${solid} 16vmin)`;
}

// ---------------------------------------------------------------------------
// Colors and readability
// ---------------------------------------------------------------------------

export type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// [top, bottom] gradient stops per light state. Papercut is warmer and flatter.
const PALETTE: Record<SkyStyle, Record<'night' | 'twilight' | 'day', [RGB, RGB]>> = {
  soft: {
    night: [[10, 16, 38], [31, 44, 78]],
    twilight: [[58, 72, 128], [244, 160, 112]],
    day: [[58, 129, 214], [160, 205, 240]],
  },
  papercut: {
    night: [[24, 22, 52], [58, 50, 92]],
    twilight: [[96, 74, 140], [250, 170, 100]],
    day: [[74, 152, 214], [190, 222, 236]],
  },
};

// Overcast/precipitation greys toward a slate tone; thunder darkens further.
export function gloom(w: SkyWeather): number {
  return clamp(w.cloudCover / 100 * 0.72 + w.rain * 0.25 + w.snow * 0.12 + w.thunder * 0.3 + w.fog * 0.25);
}

export function skyColors(scene: SkyScene, style: SkyStyle): { top: RGB; bottom: RGB; light: number; gloom: number } {
  const d = daylight(scene.minutes, scene.sunrise, scene.sunset, scene.polar);
  const p = PALETTE[style];
  let top = mix(p.night[0], p.day[0], d.light);
  let bottom = mix(p.night[1], p.day[1], d.light);
  const warm = d.twilight * (1 - gloom(scene) * 0.7);
  top = mix(top, p.twilight[0], warm * 0.6);
  bottom = mix(bottom, p.twilight[1], warm);
  const g = gloom(scene);
  const grey = (c: RGB): RGB => { const l = (c[0] + c[1] + c[2]) / 3 * (1 - scene.thunder * 0.35); return [l * 0.92, l * 0.96, l * 1.04]; };
  top = mix(top, grey(top), g * 0.85);
  bottom = mix(bottom, grey(bottom), g * 0.8);
  return { top, bottom, light: d.light, gloom: g };
}

// Darker veil over bright skies so white text on the cards stays readable.
export function overlayAlpha(scene: SkyScene, style: SkyStyle): number {
  const { light, gloom: g } = skyColors(scene, style);
  return 0.12 + 0.2 * light * (1 - g * 0.5);
}

// Card glass in sky mode (keep in sync with .sky-on .summary-card in App.css).
export const CARD_GLASS: { color: RGB; alpha: number } = { color: [15, 23, 42], alpha: 0.58 };   // App.css .sky-on cards, sky.css scrubber

const channel = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = (c: RGB) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
export const contrast = (a: RGB, b: RGB) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// White text over the card glass, over the veil, over the brightest sky stop.
export function textContrast(scene: SkyScene, style: SkyStyle): number {
  const { top, bottom } = skyColors(scene, style);
  const brightest = luminance(top) > luminance(bottom) ? top : bottom;
  const veiled = mix(brightest, [0, 0, 0], overlayAlpha(scene, style));
  const card = mix(veiled, CARD_GLASS.color, CARD_GLASS.alpha);
  return contrast([255, 255, 255], card);
}

export const css = (c: RGB, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

// ---------------------------------------------------------------------------
// Precipitation particles: counts, wind drift and adaptive quality
// ---------------------------------------------------------------------------

export const RAIN_MAX = 240;      // drops at full rain on a phone-sized sky, at night
export const SNOW_MAX = 900;      // flakes at heavy snow on a phone-sized sky
export const PARTICLE_POOL = 2000; // allocated once; counts are clamped to this
const REFERENCE_AREA = 390 * 844;

// Larger skies get more particles (same density), within limits.
export const areaScale = (w: number, h: number) => clamp((w * h) / REFERENCE_AREA, 0.6, 2.2);

// Rain: more and bolder by day, where pale streaks get lost on a bright sky.
export function rainCount(rain: number, light: number, scale = 1, quality = 1): number {
  return Math.min(PARTICLE_POOL, Math.round(clamp(rain) * RAIN_MAX * (1 + 0.6 * light) * scale * quality));
}

// Snow density grows faster than intensity: flurries / light snow sparse (0.3-0.35 ->
// ~80-110), moderate fills the view (0.65 -> ~380), heavy denser still (1 -> 900).
export function snowCount(snow: number, scale = 1, quality = 1): number {
  return Math.min(PARTICLE_POOL, Math.round(clamp(snow) ** 2 * SNOW_MAX * scale * quality));
}

// Sideways snow speed (px/s per unit of a flake's own speed) from the wind: a little
// sway in calm air, clearly slanted by 15 mph, gusting sideways from 25 mph.
export function snowDrift(windMph: number, t: number): number {
  const steady = windMph * 5.5;
  const gusty = clamp((windMph - 18) / 12);                       // 0 below 18 mph, 1 from 30
  const gust = 1 + gusty * 0.7 * (0.5 + 0.5 * Math.sin(t * 0.9 + Math.sin(t * 0.37) * 2));
  return steady * gust;
}
// Falling speed rises a little with wind (wind-driven snow travels faster).
export const snowFall = (windMph: number) => 42 + Math.min(30, windMph) * 0.8;

// Adaptive quality (particle density) from recent frames: lower it when frames run
// long (missed the target interval, or the draw itself takes a large share of it),
// recover slowly when there is headroom. Pure, so it can be tested.
export const QUALITY_MIN = 0.35;
export function nextQuality(q: number, intervals: number[], draws: number[], targetMs: number): number {
  if (!intervals.length || !draws.length) return q;
  const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const interval = median(intervals), draw = draws.reduce((a, b) => a + b, 0) / draws.length;
  if (interval > targetMs * 1.3 || draw > targetMs * 0.5) return Math.max(QUALITY_MIN, q * 0.8);
  if (interval < targetMs * 1.1 && draw < targetMs * 0.25) return Math.min(1, Math.round((q + 0.05) * 100) / 100);
  return q;
}
