import { formatStationClock } from './metarTime.ts';

export function hourlyNotice(now: number, report: number | null, bucketAge: number | null,
  liveAt: string | undefined, zone: string | null | undefined, daytime: unknown, separateSunshine = false): string {
  const parts: string[] = [];
  // Without a METAR time, the report could be anywhere within its hour.
  const delayed = report != null ? now - report > 2 * 3600000 : bucketAge != null && bucketAge >= 3;
  if (delayed) {
    const age = report == null ? null : Math.floor((now - report) / 3600000);
    const stamp = age != null && report != null && zone
      ? ` Last hourly report at ${formatStationClock(report, zone)} (${age}h ago).` : '';
    parts.push('Hourly observations delayed.' + stamp);
    if (liveAt && zone && Number.isFinite(Date.parse(liveAt))) {
      parts.push(`Current conditions from ${formatStationClock(Date.parse(liveAt), zone)}.`);
    }
    parts.push("Today's totals and averages may be incomplete.");
  }
  if (daytime && typeof daytime === 'object') {
    const { window_local, window_end_hour: end, sky_hours: sky } = daytime as Record<string, unknown>;
    // Only the existing daytime window has this denominator. It is not daylight coverage.
    if (window_local === '08:00-18:00' && typeof end === 'number' && Number.isInteger(end)
      && end > 8 && end <= 18 && typeof sky === 'number' && Number.isInteger(sky) && sky >= 0 && sky < end - 8) {
      parts.push(`Incomplete ${separateSunshine ? 'cloud' : 'sunshine and cloud'} data. Sky reports for ${sky} of ${end - 8} completed hours since 8 AM.`);
    }
  }
  return parts.join(' ');
}

export function currentGust(live: { wind_mph: number | null; wind_gust_mph: number | null } | null,
  selectedSpeed: number | null, storedGust: number | null) {
  if (selectedSpeed == null) return null;
  return live?.wind_mph != null ? live.wind_gust_mph : storedGust;
}

export function weekPrecip(days: { precip_in: number | null }[] | undefined) {
  if (days?.length !== 7 || days.some(day => day.precip_in == null)) return null;
  return days.reduce((sum, day) => sum + day.precip_in!, 0);
}
