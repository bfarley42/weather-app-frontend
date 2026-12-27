// "Forecast vs. measured" for a past day: the NWS forecasts captured for it (backend
// app/forecast_snapshots.py, GET /api/stations/{id}/forecast-history) against the day's measured values.

export interface ForecastSnapshot {
  lead_days: number;
  target_date: string;
  issued_at: string;
  high_f: number | null;
  low_f: number | null;
  range_low_f: number | null;
  range_high_f: number | null;
  pop_pct: number | null;
  precip_in: number | null;
  snow_in: number | null;
  snow_low_in: number | null;
  snow_high_in: number | null;
  precip_type: string | null;
  condition: string | null;
  hours_covered: number | null;
}

export interface Measured {
  precip_is_trace?: boolean;
  snow_is_trace?: boolean;
  high_f: number | null;
  low_f: number | null;
  precip_in: number | null;
  snow_in: number | null;       // measured snowfall (snowfall_daily); null when unknown
}

export interface ComparisonRow {
  key: 'high' | 'low' | 'precip' | 'snow';
  label: string;
  forecast: string;
  measured: string;
  diff: string;
  delta: number;                // forecast minus measured (°F or in); 0 for snow inside the range
  miss: boolean;                // a miss worth colouring: 5°F, 0.25" precipitation, snow outside the range
}

export const TEMP_MISS_F = 5;
export const PRECIP_MISS_IN = 0.25;
export const SNOW_MISS_IN = 1;
const LEADS = [6, 3, 1, 0];

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export function parseForecastHistory(raw: unknown): ForecastSnapshot[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { snapshots?: unknown }).snapshots)
    ? (raw as { snapshots: unknown[] }).snapshots : [];
  const out: ForecastSnapshot[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const lead = num(r.lead_days);
    if (lead === null || !LEADS.includes(lead) || !str(r.target_date)) continue;
    out.push({
      lead_days: lead, target_date: str(r.target_date)!, issued_at: str(r.issued_at) ?? '',
      high_f: num(r.high_f), low_f: num(r.low_f), range_low_f: num(r.range_low_f), range_high_f: num(r.range_high_f),
      pop_pct: num(r.pop_pct), precip_in: num(r.precip_in), snow_in: num(r.snow_in),
      snow_low_in: num(r.snow_low_in), snow_high_in: num(r.snow_high_in),
      precip_type: str(r.precip_type), condition: str(r.condition), hours_covered: num(r.hours_covered),
    });
  }
  return out.sort((a, b) => b.lead_days - a.lead_days);
}

export function leadLabel(lead: number): string {
  return lead === 0 ? 'same day' : lead === 1 ? '1 day' : `${lead} days`;
}

/** The lead shown first: 1 day ahead when captured, else the shortest lead ahead of time, else same day. */
export function defaultLead(snapshots: ForecastSnapshot[]): number | null {
  const leads = snapshots.map(s => s.lead_days);
  if (leads.includes(1)) return 1;
  const ahead = leads.filter(l => l > 0).sort((a, b) => a - b);
  return ahead[0] ?? (leads.includes(0) ? 0 : null);
}

const deg = (v: number) => `${Math.round(v)}°`;
const inch = (v: number) => `${v < 0.1 && v > 0 ? v.toFixed(2) : v.toFixed(v >= 10 ? 0 : 1)}"`;
const signed = (v: number, fmt: (x: number) => string) => (v > 0 ? `+${fmt(v)}` : v < 0 ? `−${fmt(-v)}` : fmt(0));

/** Calendar-day forecast temperature: the hourly range (what measured H/L is), else NWS's window value. */
function forecastTemp(s: ForecastSnapshot, which: 'high' | 'low'): number | null {
  return which === 'high' ? s.range_high_f ?? s.high_f : s.range_low_f ?? s.low_f;
}

export function compare(s: ForecastSnapshot, m: Measured): ComparisonRow[] {
  const rows: ComparisonRow[] = [];
  for (const which of ['high', 'low'] as const) {
    const f = forecastTemp(s, which);
    const actual = which === 'high' ? m.high_f : m.low_f;
    if (f === null || actual === null) continue;
    const d = Math.round(f) - Math.round(actual);
    rows.push({ key: which, label: which === 'high' ? 'High' : 'Low', forecast: deg(f), measured: deg(actual),
      diff: signed(d, deg), delta: d, miss: Math.abs(d) >= TEMP_MISS_F });
  }
  const snowForecast = s.snow_low_in !== null && s.snow_high_in !== null
    ? { text: s.snow_low_in === s.snow_high_in ? inch(s.snow_low_in) : `${s.snow_low_in}–${s.snow_high_in}"`, low: s.snow_low_in, high: s.snow_high_in }
    : s.snow_in !== null ? { text: inch(s.snow_in), low: s.snow_in, high: s.snow_in } : null;
  const snowy = m.snow_is_trace || (snowForecast && snowForecast.high > 0) || (m.snow_in ?? 0) > 0;
  if (s.precip_in !== null && m.precip_in !== null) {
    const d = s.precip_in - m.precip_in;
    rows.push({ key: 'precip', label: 'Precip', forecast: s.precip_in.toFixed(2) + '"',
      measured: m.precip_is_trace ? 'Trace' : m.precip_in.toFixed(2) + '"',
      diff: signed(Math.round(d * 100) / 100, v => `${v.toFixed(2)}"`), delta: d, miss: Math.abs(d) >= PRECIP_MISS_IN });
  }
  if (snowy && snowForecast && m.snow_in !== null) {
    const outside = m.snow_in < snowForecast.low - SNOW_MISS_IN / 2 || m.snow_in > snowForecast.high + SNOW_MISS_IN / 2;
    const d = m.snow_in < snowForecast.low ? snowForecast.low - m.snow_in : m.snow_in > snowForecast.high ? snowForecast.high - m.snow_in : 0;
    rows.push({ key: 'snow', label: 'Snow', forecast: snowForecast.text, measured: m.snow_is_trace ? 'Trace' : inch(m.snow_in),
      diff: d === 0 ? 'in range' : signed(Math.round(d * 10) / 10, v => `${v.toFixed(1)}"`), delta: d, miss: outside });
  }
  return rows;
}

/** One-line summary: the biggest temperature miss, or "within N°" when both were close. */
export function headline(s: ForecastSnapshot, rows: ComparisonRow[]): string {
  const lead = s.lead_days === 0 ? 'Same-day forecast' : `Forecast ${leadLabel(s.lead_days)} ahead`;
  const temps = rows.filter(r => r.key === 'high' || r.key === 'low');
  if (!temps.length) return lead;
  const worst = temps.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a));
  const miss = worst.delta;
  if (Math.abs(miss) <= 2) return `${lead}: within ${Math.max(1, Math.abs(miss))}° on high and low`;
  return `${lead}: ${worst.label.toLowerCase()} ${Math.abs(miss)}° too ${miss > 0 ? 'warm' : 'cold'}`;
}

/** The same-day capture can start after the day did (e.g. the first day of capture); say so. */
export function partialNote(s: ForecastSnapshot): string | null {
  return s.hours_covered !== null && s.hours_covered < 20 ? `Forecast covered ${s.hours_covered} of the day's hours` : null;
}
