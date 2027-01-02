export const JUDGMENT_HOUR = 17;
// Today: forecast hours anchored to the live report, the day's high/low over every hour the card
// shows, and the wind text.
//
// NWS grid hours can be well off the live report for the first few hours (Ann Arbor, Dec 19 2026:
// 17F forecast for 6-9 AM while KARB reported 24-26F). The card shows the observed hours, the live
// "now" and the forecast after it on one scrubber, so a raw 17F at 8 AM next to 25F now reads as a
// sudden drop. Each later hour is shifted by (live now - forecast for the current hour), fading to
// no shift over ANCHOR_HOURS, the same idea as the "~X now" estimate (observed + forecast change).

export const ANCHOR_HOURS = 6;

export interface HourTemp { hour: number; temp: number | null }

/** Station-local clock hour (0-23) of an instant. */
export function stationHour(ms: number, timezone: string | null | undefined): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'America/New_York', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  return Number(parts.find(p => p.type === 'hour')?.value ?? 0) % 24;
}

/** Live minus forecast for the current hour (the latest forecast hour at or before it); 0 when unknown. */
export function anchorOffset(points: HourTemp[], nowHour: number, nowTemp: number | null | undefined): number {
  if (nowTemp == null || !Number.isFinite(nowTemp)) return 0;
  const base = points
    .filter(p => p.hour <= nowHour && p.temp != null && Number.isFinite(p.temp))
    .sort((a, b) => b.hour - a.hour)[0];
  return base ? nowTemp - (base.temp as number) : 0;
}

/** Weight of the offset `hoursAhead` hours after now: 1 now, 0 from ANCHOR_HOURS on. */
export function anchorWeight(hoursAhead: number): number {
  return Math.max(0, Math.min(1, 1 - hoursAhead / ANCHOR_HOURS));
}

export function anchoredTemp(temp: number | null, offset: number, hoursAhead: number): number | null {
  return temp == null ? null : temp + offset * anchorWeight(hoursAhead);
}

/** Forecast hours after now, shifted toward the live report. Hours at or before now are dropped. */
export function anchorForecast(points: HourTemp[], nowHour: number, nowTemp: number | null | undefined): HourTemp[] {
  const offset = anchorOffset(points, nowHour, nowTemp);
  return points.filter(p => p.hour > nowHour).map(p => ({ hour: p.hour, temp: anchoredTemp(p.temp, offset, p.hour - nowHour) }));
}

export interface DayRange {
  high: number | null;
  low: number | null;
  highFromForecast: boolean;
  lowFromForecast: boolean;
}

/** Today's H/L over every hour the card shows: observed so far, the live now, the (anchored) forecast after. */
export function todayHighLow(
  observedHigh: number | null | undefined, observedLow: number | null | undefined,
  nowTemp: number | null | undefined, future: HourTemp[],
): DayRange {
  const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
  const seen = [observedHigh, observedLow, nowTemp].filter(finite);
  const ahead = future.map(p => p.temp).filter(finite);
  const all = [...seen, ...ahead];
  if (!all.length) return { high: null, low: null, highFromForecast: false, lowFromForecast: false };
  const high = Math.max(...all), low = Math.min(...all);
  // Compare as shown (rounded), so a forecast that only ties the observed value isn't flagged.
  const r = Math.round;
  return {
    high, low,
    highFromForecast: ahead.length > 0 && (!seen.length || r(Math.max(...ahead)) > r(Math.max(...seen))),
    lowFromForecast: ahead.length > 0 && (!seen.length || r(Math.min(...ahead)) < r(Math.min(...seen))),
  };
}

/** "12 mph SSW", "Calm" for 0 mph (a calm wind has no direction), "No wind report" when missing. */
export function windText(mph: number | null | undefined, direction?: string | null): string {
  if (mph == null || !Number.isFinite(mph)) return 'No wind report';
  const n = Math.round(mph);
  if (n <= 0) return 'Calm';
  return direction ? `${n} mph ${direction}` : `${n} mph`;
}
