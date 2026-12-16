// Forecast precipitation (GET /api/stations/{id}/forecast-precip): parsing and wording for the
// tile under the hero, the 7-day strip and the scrubber's hour line.

export type PrecipType = 'snow' | 'rain' | 'mix' | 'ice';
export type PrecipTileKind = 'snow' | 'rain' | 'chance';

export interface ForecastPrecipDay {
  date: string;
  rest_of_day: boolean;
  pop_pct: number | null;
  type: PrecipType | null;
  thunder: boolean;
  chance_label: string | null;
  amounts_shown: boolean;
  snow_in: number | null;
  snow_low_in: number | null;
  snow_high_in: number | null;
  snow_source: 'text' | 'grid' | null;
  rain_in: number | null;
  rain_low_in: number | null;
  rain_high_in: number | null;
  rain_source: 'text' | 'grid' | null;
  show: boolean;
  tile: PrecipTileKind | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? v as T : null);

export function parseForecastPrecip(body: unknown): Record<string, ForecastPrecipDay> {
  const days = (body as { days?: Record<string, unknown> } | null)?.days ?? {};
  const out: Record<string, ForecastPrecipDay> = {};
  for (const [date, raw] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const tile = oneOf(r.tile, ['snow', 'rain', 'chance'] as const);
    out[date] = {
      date, rest_of_day: r.rest_of_day === true,
      pop_pct: num(r.pop_pct), type: oneOf(r.type, ['snow', 'rain', 'mix', 'ice'] as const), thunder: r.thunder === true,
      chance_label: typeof r.chance_label === 'string' ? r.chance_label : null,
      amounts_shown: r.amounts_shown === true,
      snow_in: num(r.snow_in), snow_low_in: num(r.snow_low_in), snow_high_in: num(r.snow_high_in),
      snow_source: oneOf(r.snow_source, ['text', 'grid'] as const),
      rain_in: num(r.rain_in), rain_low_in: num(r.rain_low_in), rain_high_in: num(r.rain_high_in),
      rain_source: oneOf(r.rain_source, ['text', 'grid'] as const),
      show: r.show === true && tile != null, tile,
    };
  }
  return out;
}

// Snow to the tenth under an inch, then to the half inch; rain to the hundredth.
const snowNum = (v: number) => (v >= 1 && Number.isInteger(v) ? String(v) : v.toFixed(1));
const rainNum = (v: number) => v.toFixed(2);

function amountText(kind: 'snow' | 'rain', low: number | null, high: number | null, value: number | null): string | null {
  const fmt = kind === 'snow' ? snowNum : rainNum;
  if (low != null && high != null) return low <= 0 ? `Under ${fmt(high)}"` : `${fmt(low)}–${fmt(high)}"`;
  return value != null ? `${fmt(value)}"` : null;
}

/** The tile's big text and its qualifier: { main: '2–4"', unit: 'snow' } or { main: 'Snow likely', unit: null }. */
export function precipHeadline(day: ForecastPrecipDay): { main: string; unit: string | null } | null {
  if (!day.show) return null;
  if (day.tile === 'snow') {
    const main = amountText('snow', day.snow_low_in, day.snow_high_in, day.snow_in);
    return main ? { main, unit: day.type === 'mix' ? 'snow, mixed with rain' : 'snow' } : null;
  }
  if (day.tile === 'rain') {
    const main = amountText('rain', day.rain_low_in, day.rain_high_in, day.rain_in);
    return main ? { main, unit: day.type === 'ice' ? 'freezing rain' : day.thunder ? 'rain, with storms' : 'rain' } : null;
  }
  return day.chance_label ? { main: day.chance_label, unit: null } : null;
}

/** "70% chance · NWS text forecast" — the tile's small line. */
export function precipMeta(day: ForecastPrecipDay): string {
  const parts: string[] = [];
  if (day.pop_pct != null) parts.push(`${Math.round(day.pop_pct)}% chance`);
  const source = day.tile === 'snow' ? day.snow_source : day.tile === 'rain' ? day.rain_source : null;
  if (source === 'text') parts.push('NWS forecast range');
  else if (source === 'grid') parts.push('NWS gridded forecast');
  else if (day.tile === 'chance') parts.push('Amounts are forecast about 3 days ahead');
  return parts.join(' · ');
}

export function precipTileLabel(day: ForecastPrecipDay): string {
  return day.rest_of_day ? 'Forecast precip · rest of today' : 'Forecast precip';
}

/** Small label under a strip icon: amounts only, on days with meaningful snow or rain. */
export function stripLabel(day: ForecastPrecipDay | undefined): { text: string; snow: boolean } | null {
  if (!day?.show || day.tile === 'chance') return null;
  const snow = day.tile === 'snow';
  // Compact for a narrow column: no leading zero, no trailing zeros (".1–.35"", "2–4"", "<.5"").
  const short = (v: number) => (snow ? snowNum(v) : v.toFixed(2)).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace(/^0(?=\.)/, '');
  const [low, high, value] = snow ? [day.snow_low_in, day.snow_high_in, day.snow_in] : [day.rain_low_in, day.rain_high_in, day.rain_in];
  if (low != null && high != null) return { text: low <= 0 ? `<${short(high)}"` : `${short(low)}–${short(high)}"`, snow };
  return value != null ? { text: `${short(value)}"`, snow } : null;
}

// One forecast hour on the scrubber: its expected snow or rain (inside the amount horizon),
// else its chance of precipitation when that is 30% or more.
export const HOUR_SNOW_IN = 0.05;
export const HOUR_RAIN_IN = 0.01;
export function hourPrecipText(precipIn: number | null, snowIn: number | null, popPct: number | null,
  amountsShown: boolean | null): string | null {
  if (amountsShown !== false) {
    if (snowIn != null && snowIn >= HOUR_SNOW_IN) return `${snowIn.toFixed(1)}" snow`;
    if (precipIn != null && precipIn >= HOUR_RAIN_IN) return `${precipIn.toFixed(2)}" precip`;
  }
  if (popPct != null && popPct >= 30) return `${Math.round(popPct)}% chance`;
  return null;
}

// Ribbon intensity for an hour with precipitation, 0-1 by expected liquid rate
// (0.15"/h or more is full strength; the faintest drizzle stays visible at 0.35).
export const RATE_FULL_IN = 0.15;
export function rateStrength(precipIn: number | null): number {
  if (precipIn == null || precipIn <= 0) return 1;
  return 0.35 + 0.65 * Math.min(1, precipIn / RATE_FULL_IN);
}
