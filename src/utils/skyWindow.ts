// The 8 AM-6 PM window behind the daytime condition and the cloud and sunshine tiles
// (backend api/daytime_condition.py). Hourly rows carry sky_total, the most-covered METAR
// layer; skyc1 is only the lowest layer, so charts and counts use sky_total when present.
import { estimatedCloudCover } from './historicalCloudCover.ts';
import { feelsLikeF } from './feelsLike.ts';
import { metarCodes } from './nowConditions.ts';

export const WINDOW_START_HOUR = 8;
export const WINDOW_END_HOUR = 18;

type SkyRow = { ts_local: string; skyc1: string | null };

// Hourly rows (/api/weather/hourly, /hourly-hours, /hourly-day) completed on the frontend too, the
// same way the backend's api/hour_rows.py does on read, so an older or partial response can't show
// the lowest layer as the hour's sky or a temperature without a feels-like:
// - skyc1 becomes the hour's total cover: sky_total, else the most-covered layer of the row's METAR
//   (the lowest layer is kept as skyc1_lowest);
// - feelslike_f, when missing, from the row's temperature, humidity and wind (utils/feelsLike.ts).
export function completeHourRows<T extends object>(rows: T[]): T[] {
  return rows.map(raw => {
    const row = raw as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const out: Record<string, unknown> = { ...row };
    const total = str(row.sky_total) ?? metarCodes(str(row.metar))?.skyCode ?? null;
    if (total && total !== row.skyc1) Object.assign(out, { skyc1: total, skyc1_lowest: row.skyc1 ?? null });
    if (num(row.feelslike_f) == null) {
      const feels = feelsLikeF(num(row.tmpf), num(row.relh_pct), num(row.avg_wspd_mph));
      if (feels != null) out.feelslike_f = Math.round(feels * 10) / 10;
    }
    return out as T;
  });
}

// Replace skyc1 with total cover, keeping the lowest layer as skyc1_lowest (and fill feels-like).
export function withTotalSky<T extends SkyRow>(rows: T[]): T[] {
  return completeHourRows(rows);
}

// ts_local is station-local wall time ("2026-12-13T08:00:00").
export function inDaytimeWindow(tsLocal: string, date: string, windowEnd = WINDOW_END_HOUR): boolean {
  if (typeof tsLocal !== 'string' || tsLocal.slice(0, 10) !== date) return false;
  const hour = Number(tsLocal.slice(11, 13));
  return hour >= WINDOW_START_HOUR && hour < windowEnd;
}

// First and last chart index inside the window, for shading.
export function windowIndexRange(timestamps: string[], date: string, windowEnd = WINDOW_END_HOUR): [number, number] | null {
  const inside = timestamps.map((ts, i) => (inDaytimeWindow(ts, date, windowEnd) ? i : -1)).filter(i => i >= 0);
  return inside.length ? [inside[0], inside[inside.length - 1]] : null;
}

// Hours in the window by NWS sky range of each hour's total cover:
// sunny = Sunny/Mostly sunny (0-31%), partly = Partly cloudy (32-69%), cloudy = 70%+.
export function windowCloudBreakdown(rows: SkyRow[], date: string, windowEnd = WINDOW_END_HOUR) {
  const seen = new Set<string>();
  const values: number[] = [];
  for (const row of rows) {
    if (!inDaytimeWindow(row.ts_local, date, windowEnd) || seen.has(row.ts_local.slice(0, 13))) continue;
    const pct = estimatedCloudCover(row.skyc1);
    if (pct == null) continue;
    seen.add(row.ts_local.slice(0, 13));
    values.push(pct);
  }
  return {
    hours: values.length,
    average: values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : null,
    sunnyHours: values.filter(v => v <= 31).length,
    partlyHours: values.filter(v => v > 31 && v < 70).length,
    cloudyHours: values.filter(v => v >= 70).length,
  };
}

// "8 AM to 6 PM", "8 AM to 2 PM so far", with "yesterday" when the window is not today's.
export function windowPhrase(windowEnd = WINDOW_END_HOUR, partial = false, yesterday = false): string {
  const end = `${(windowEnd - 1) % 12 + 1} ${windowEnd < 12 ? 'AM' : 'PM'}`;
  return `${yesterday ? 'yesterday, ' : ''}8 AM to ${end}${partial ? ' so far' : ''}`;
}
