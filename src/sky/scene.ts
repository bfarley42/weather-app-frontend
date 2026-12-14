// Pure scene logic for the animated sky: time of day, hourly weather -> scene,
// interpolation between hours, the default replay hour, colors and contrast.
// No DOM here, so it is unit-tested directly (tests/skyScene.test.mjs).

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
  [/freezing/i, { cloudCover: 98, rain: 0.55 }],
  [/rain and snow|mix/i, { cloudCover: 97, rain: 0.45, snow: 0.45 }],
  [/flurr/i, { cloudCover: 85, snow: 0.3 }],
  [/snow/i, { cloudCover: 97, snow: 0.7 }],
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

// hourly-day rows (observed). Older APIs lack the scene fields: fall back to codes.
export function observedHours(rows: Row[]): SkyHour[] {
  return rows.flatMap(row => {
    const hour = Number(str(row.ts_local)?.slice(11, 13));
    if (!(hour >= 7 && hour <= 18)) return [];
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
  };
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
export const CARD_GLASS: { color: RGB; alpha: number } = { color: [15, 23, 42], alpha: 0.5 };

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
