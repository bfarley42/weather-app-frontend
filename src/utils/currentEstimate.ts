// "~X° now": adjust the latest observation by how much the NWS hourly forecast
// says temperature changes between the observation time and now:
//   estimate = observed + (forecast(now) - forecast(observed_at))
// with the forecast interpolated linearly between hourly points.

export interface ContextPoint { time: string; temp_f: number | null; apparent_f: number | null }
export interface ObservedNow { observed_at: string; temp_f: number; feels_like_f: number | null }
export type Field = 'temp_f' | 'apparent_f';

export const FRESH_MINUTES = 15;
const HOUR_MS = 3600000;

export interface NowEstimate {
  mode: 'observed' | 'estimated';
  ageMinutes: number;
  temp_f: number;
  feels_like_f: number | null;
  feelsLikeAdjusted: boolean;
  observed_temp_f: number;
  observed_feels_like_f: number | null;
  observedAt: number;
}

// Linear interpolation between neighbouring hourly points. Null outside the
// series, when either neighbour lacks the field, or across a gap of over an hour.
export function interpolate(series: ContextPoint[], field: Field, at: number): number | null {
  const points = series
    .map(point => ({ t: Date.parse(point.time), v: point[field] }))
    .filter(point => Number.isFinite(point.t))
    .sort((a, b) => a.t - b.t);
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    if (a.t === at) return a.v;
    const b = points[i + 1];
    if (!b || !(a.t < at && at < b.t)) continue;
    if (a.v == null || b.v == null || b.t - a.t > HOUR_MS) return null;
    return a.v + (b.v - a.v) * (at - a.t) / (b.t - a.t);
  }
  return null;
}

export function estimateNow(obs: ObservedNow, series: ContextPoint[], now: number): NowEstimate {
  const observedAt = Date.parse(obs.observed_at);
  const ageMinutes = (now - observedAt) / 60000;
  const observed: NowEstimate = {
    mode: 'observed', ageMinutes, temp_f: obs.temp_f, feels_like_f: obs.feels_like_f, feelsLikeAdjusted: false,
    observed_temp_f: obs.temp_f, observed_feels_like_f: obs.feels_like_f, observedAt,
  };
  if (!Number.isFinite(observedAt) || ageMinutes <= FRESH_MINUTES) return observed;
  const delta = (field: Field) => {
    const then = interpolate(series, field, observedAt);
    const current = interpolate(series, field, now);
    return then == null || current == null ? null : current - then;
  };
  const tempDelta = delta('temp_f');
  if (tempDelta == null) return observed;
  const feelsDelta = obs.feels_like_f == null ? null : delta('apparent_f');
  return {
    ...observed,
    mode: 'estimated',
    temp_f: obs.temp_f + tempDelta,
    feels_like_f: feelsDelta == null ? obs.feels_like_f : (obs.feels_like_f as number) + feelsDelta,
    feelsLikeAdjusted: feelsDelta != null,
  };
}

// Use the live NWS observation only while it is reasonably current.
export const LIVE_OBSERVATION_MAX_AGE_MIN = 120;
export function isUsableLiveObservation(observedAt: string, now: number): boolean {
  const t = Date.parse(observedAt);
  return Number.isFinite(t) && (now - t) / 60000 <= LIVE_OBSERVATION_MAX_AGE_MIN && t - now < 10 * 60000;
}

// Footer under the Today hero. Estimated: "Updated 3:27 PM · from 3:00 PM observation";
// otherwise "as of 3:00 PM". Null when no observation time is known.
export function heroFooter(
  estimate: NowEstimate | null,
  now: number,
  observedAt: number | null,
  formatClock: (instant: number) => string,
): string | null {
  if (estimate?.mode === 'estimated') return `Updated ${formatClock(now)} · from ${formatClock(estimate.observedAt)} observation`;
  const at = estimate ? estimate.observedAt : observedAt;
  return at != null && Number.isFinite(at) ? `as of ${formatClock(at)}` : null;
}
