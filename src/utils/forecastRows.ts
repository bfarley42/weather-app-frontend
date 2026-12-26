import { stationInstant } from './todayTemperature.ts';
// A forecast day's NWS grid hours (GET /api/stations/{id}/forecast-hours) in the same row shape the
// observed-day modals read from /api/weather/hourly-day, so forecast days reuse those modals.

export interface ForecastBlock { start: string; end: string; amount_in: number }

export interface DayRow {
  ts_local: string;          // station-local "YYYY-MM-DDTHH:00:00"
  ts_utc: string;
  tmpf: number | null;
  feelslike_f: number | null;
  dwpf: number | null;
  relh_pct: number | null;
  avg_wspd_mph: number | null;
  max_gust_mph: number | null;
  drct_deg: number | null;
  precip_in: number | null;   // the native amount spread evenly over its hours
  snow_in: number | null;
  pop_pct: number | null;
  skyc1: string | null;
  sky_total: string | null;
  sky_pct: number | null;
  wxcodes: string | null;
  label: string | null;
  estimated: false;
}

export interface ForecastDetail {
  stationId: string;
  date: string;
  timezone: string;
  issuedAt: string | null;
  stale?: boolean;
  amountsShown: boolean | null;
  sunrise: string | null;
  sunset: string | null;
  rows: DayRow[];
  qpfBlocks: ForecastBlock[];
  snowBlocks: ForecastBlock[];
}

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const str = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** Sky cover percent -> METAR-style total cover code (as the observed rows carry). */
export function coverCode(pct: number | null): string | null {
  if (pct == null) return null;
  if (pct <= 5) return 'CLR';
  if (pct <= 25) return 'FEW';
  if (pct <= 50) return 'SCT';
  if (pct <= 87) return 'BKN';
  return 'OVC';
}

/** A UTC instant -> station-local "YYYY-MM-DDTHH:00:00". */
export function localHourIso(utc: string, timezone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(utc)).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:00:00`;
}

function parseBlocks(value: unknown): ForecastBlock[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    const b = item as Record<string, unknown>;
    const amount = num(b?.amount_in);
    return str(b?.start) && str(b?.end) && amount != null ? [{ start: b.start as string, end: b.end as string, amount_in: amount }] : [];
  });
}

export function parseForecastDetail(body: unknown, stationId: string, date: string): ForecastDetail {
  const b = (body ?? {}) as Record<string, unknown>;
  const timezone = str(b.timezone) ?? 'America/New_York';
  const hours = Array.isArray(b.hours) ? b.hours as Record<string, unknown>[] : [];
  const rows: DayRow[] = hours.flatMap(h => {
    const utc = str(h?.ts_utc);
    if (!utc) return [];
    const condition = (h.condition ?? null) as Record<string, unknown> | null;
    const cover = num(h.cloud_cover_pct);
    const chance = num(h.pop_pct);
    return [{
      ts_local: localHourIso(utc, timezone), ts_utc: utc,
      tmpf: num(h.temp_f), feelslike_f: num(h.feels_like_f), dwpf: num(h.dewpoint_f), relh_pct: num(h.humidity_pct),
      avg_wspd_mph: num(h.wind_mph), max_gust_mph: num(h.wind_gust_mph), drct_deg: num(h.wind_dir_deg),
      precip_in: num(h.precip_in), snow_in: num(h.snow_in), pop_pct: chance != null && chance >= 0 && chance <= 100 ? chance : null,
      skyc1: str(condition?.sky_code) ?? coverCode(cover), sky_total: coverCode(cover), sky_pct: cover,
      wxcodes: str(condition?.wx_code), label: str(condition?.label), estimated: false as const,
    }];
  }).filter(row => row.ts_local.slice(0, 10) === date);
  return {
    stationId, date, timezone, issuedAt: str(b.issued_at),
    stale: b.stale === true || b.station_id !== stationId || b.date !== date || !str(b.timezone),
    amountsShown: typeof b.amounts_shown === 'boolean' ? b.amounts_shown : null,
    sunrise: str(b.sunrise), sunset: str(b.sunset),
    rows, qpfBlocks: parseBlocks(b.qpf_blocks), snowBlocks: parseBlocks(b.snow_blocks),
  };
}

export function forecastDay(blocks: ForecastBlock[], date: string, timezone: string) {
  const next = new Date(Date.parse(date + 'T00:00Z') + 86400000).toISOString().slice(0, 10);
  const midnight = (d: string) => new Date(stationInstant(d + 'T00:00:00', timezone)).toISOString();
  return blocksForDay(blocks, midnight(date), midnight(next));
}

export function periodLabel(blocks: ForecastBlock[]) {
  const lengths = new Set(blocks.map(b => (Date.parse(b.end) - Date.parse(b.start)) / 3600000));
  return lengths.size === 1 ? [...lengths][0] + '-hour periods' : 'forecast periods';
}

export function forecastInches(value: number, digits = 2) {
  return (value > 0 && Number(value.toFixed(digits)) === 0 ? '<' + (10 ** -digits).toFixed(digits) : value.toFixed(digits)) + '"';
}

/** Summary of the native blocks for the modals: the day's share of each block (prorated by the
 *  hours that fall inside the local day) and the day total. */
export function blocksForDay(blocks: ForecastBlock[], dayStartUtc: string, dayEndUtc: string) {
  const start = Date.parse(dayStartUtc), end = Date.parse(dayEndUtc);
  const items = blocks.filter(b => Date.parse(b.start) < end && Date.parse(b.end) > start)
    .map(block => {
      const s = Date.parse(block.start), e = Date.parse(block.end);
      const inside = Math.max(0, Math.min(e, end) - Math.max(s, start));
      const share = e > s ? block.amount_in * (inside / (e - s)) : 0;
      return { ...block, share, partial: inside < e - s };
    }).filter(item => item.share > 0 || item.amount_in === 0);
  return { items, total: items.reduce((sum, item) => sum + item.share, 0) };
}

export interface BlockHour { amount: number | null; start: string | null; end: string | null; center: boolean }

/** For each hour row, the native block that contains it (full block amount, so consecutive hours
 *  draw one wide bar). `center` marks the hour that carries the block's label. */
export function blockHours(rows: { ts_utc: string }[], blocks: ForecastBlock[]): BlockHour[] {
  const at = rows.map(row => {
    const t = Date.parse(row.ts_utc);
    const block = blocks.find(b => Date.parse(b.start) <= t && t < Date.parse(b.end));
    return block ? { amount: block.amount_in, start: block.start, end: block.end, center: false } : { amount: null, start: null, end: null, center: false };
  });
  // Label the middle hour of each block's run of hours inside the day.
  let i = 0;
  while (i < at.length) {
    let j = i;
    while (j + 1 < at.length && at[j + 1].start != null && at[j + 1].start === at[i].start) j++;
    if (at[i].start != null) at[i + Math.floor((j - i) / 2)].center = true;
    i = j + 1;
  }
  return at;
}
