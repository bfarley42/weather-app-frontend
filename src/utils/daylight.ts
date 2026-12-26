import { formatStationClock } from './metarTime.ts';

const states = ['complete', 'complete_so_far', 'partial', 'no_observations', 'pending', 'no_daylight', 'unavailable'] as const;
type Hour = {
  start_utc: string; end_utc: string; local_start: string;
  daylight_hours: number; sunshine_hours: number; sky: string | null; factor: number | null;
  status: 'night' | 'pending' | 'missing' | 'observed';
};
export interface Daylight {
  method: 'daylight_v1';
  station_id: string; local_date: string; timezone: string; cutoff_utc: string;
  status: typeof states[number];
  daylight_intervals_utc: [string, string][] | null;
  daylight_hours: number | null; eligible_daylight_hours: number | null;
  observed_daylight_hours: number | null; estimated_sunshine_hours: number | null;
  sunshine_pct: number | null; hours: Hour[];
}

const time = (s: string) => Number.isFinite(Date.parse(s));
const valid = (n: number | null) => n == null || (Number.isFinite(n) && n >= 0);

export function selectDaylight(raw: unknown, station: string, date: string | null): Daylight | null {
  const d = raw as Daylight | null;
  if (!d || d.method !== 'daylight_v1' || d.station_id !== station || d.local_date !== date ||
    !states.includes(d.status) || !d.timezone || !time(d.cutoff_utc) || !Array.isArray(d.hours)) return null;
  if (d.status === 'unavailable') return d.daylight_intervals_utc == null ? d : null;
  if (!Array.isArray(d.daylight_intervals_utc) ||
    !d.daylight_intervals_utc.every(pair => Array.isArray(pair) && time(pair[0]) && time(pair[1])) ||
    ![d.estimated_sunshine_hours, d.sunshine_pct].every(valid) ||
    (!valid(d.observed_daylight_hours) || (d.status === 'partial' && d.observed_daylight_hours == null)) ||
    ![d.daylight_hours, d.eligible_daylight_hours].every(n => n != null && valid(n)) ||
    !d.hours.every(h => h && time(h.start_utc) && time(h.end_utc) && typeof h.local_start === 'string' &&
      ['observed', 'pending', 'night', 'missing'].includes(h.status) && Number.isFinite(h.daylight_hours) &&
      (h.status !== 'observed' || (h.factor != null && valid(h.factor) && h.factor <= 1 &&
        Number.isFinite(h.sunshine_hours))))) return null;
  return d;
}

export function daylightText(d: Daylight, today: boolean, now: number) {
  const clock = (s: string) => formatStationClock(Date.parse(s), d.timezone);
  const spans = d.daylight_intervals_utc ?? [];
  const first = d.hours[0]?.start_utc;
  const last = d.hours.at(-1)?.end_utc;
  const midnightSun = spans.length === 1 && spans[0][0] === first && spans[0][1] === last;
  const interval = midnightSun ? 'Midnight sun · Sun up all day' : spans.map(([a, b]) =>
    [a !== first && 'Sunrise ' + clock(a), b !== last && 'Sunset ' + clock(b)].filter(Boolean).join(' – ')
  ).join(' · ');
  const s = d.status;
  const complete = s === 'complete' || s === 'complete_so_far';
  const total = complete || s === 'partial' ? d.estimated_sunshine_hours : null;
  const percent = complete && d.sunshine_pct != null ? d.sunshine_pct.toFixed(1) + '%' : '';
  const eligible = d.eligible_daylight_hours?.toFixed(2);
  const covered = d.observed_daylight_hours?.toFixed(2);
  const pending = spans.length && Date.parse(spans[0][0]) > now ? 'Sunrise ' + clock(spans[0][0]) : 'First hour in progress';
  const note = s === 'partial' ? covered + ' of ' + eligible + ' daylight hours covered'
    : s === 'no_observations' ? 'No usable sky reports for this day'
    : s === 'pending' ? pending
    : s === 'no_daylight' ? 'Polar night · No daylight on this date'
    : s === 'unavailable' ? 'Sunrise and sunset unavailable'
    : (percent ? percent + ' of ' : '') + eligible + ' daylight hours' + (s === 'complete_so_far' ? ' so far' : '');
  const detail = s === 'partial' ? covered + ' of ' + eligible + ' h covered'
    : s === 'no_observations' ? 'No sky reports' : s === 'pending' ? pending : percent;
  // The station's local day can span two UTC dates or multiple daylight intervals.
  const beforeSunset = spans.some(([, end]) => Date.parse(d.cutoff_utc) < Date.parse(end));
  const cutoff = today && beforeSunset ? 'Through ' + clock(d.cutoff_utc) : '';
  return { interval, cutoff, total, note, detail, midnightSun };
}

// Coordinates only. The API supplies both intensity and contributed sunshine.
export function daylightPlot(d: Daylight) {
  const start = Date.parse(d.hours[0].start_utc);
  const end = Date.parse(d.hours[d.hours.length - 1].end_utc);
  const position = (ms: number) => 100 * (ms - start) / (end - start);
  const spans = (d.daylight_intervals_utc ?? []).map(([a, b]) => [Date.parse(a), Date.parse(b)]);
  const hours = d.hours.map(h => {
    const a = Date.parse(h.start_utc), b = Date.parse(h.end_utc);
    const local = h.local_start.slice(11, 16);
    const repeated = d.hours.some(other => other !== h && other.local_start.slice(11, 16) === local);
    const label = formatStationClock(a, d.timezone) + (repeated ? ' UTC' + h.local_start.slice(-6) : '');
    const segments = spans.flatMap(([rise, set]) => {
      const left = Math.max(a, rise), right = Math.min(b, set);
      return right <= left ? [] : [{ left: 100 * (left - a) / (b - a), width: 100 * (right - left) / (b - a) }];
    });
    const info = h.status === 'observed'
      ? (h.sunshine_hours * 60).toFixed(1) + ' min sun · ' + (h.sky ?? '—') + ' · factor ' + h.factor
      : { pending: 'Pending', night: 'Night', missing: 'Missing sky report' }[h.status];
    return { ...h, label, segments, info: label + ' · ' + info + ' · ' + (h.daylight_hours * 60).toFixed(1) + ' min daylight' };
  });
  return { hours, edges: spans.flat().filter(t => t > start && t < end).map(position), cutoff: position(Date.parse(d.cutoff_utc)) };
}
