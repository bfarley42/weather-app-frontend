import type { HistoricalDay } from '../api/historicalDay';

export function historicalTileDetails(day: HistoricalDay) {
  const { coverage, evidence, precip_in: rain } = day;
  const hours = coverage.calendar_day_hours;
  const counts = evidence?.variable_coverage;
  const temperatures = coverage.temperature_observation_count ?? counts?.tmpf;
  const wind = coverage.wind_observation_count ?? counts?.avg_wspd_mph;
  const precip = coverage.precipitation_observation_count ?? counts?.precip_in;
  const noTemperature = day.high_f == null && day.low_f == null && (temperatures == null || temperatures === 0);
  const windNote = hours != null && Number.isInteger(hours) && wind != null && Number.isInteger(wind)
    && wind >= 0 && wind < hours
    ? (day.avg_wind_mph == null ? '' : 'from ') + wind + ' of ' + hours + ' hours' : '';

  const proof = evidence?.precipitation;
  const published = day.sources?.prcp_in === 'daily_obs' || proof?.kind === 'published';
  const state = published ? day.published_observation?.precipitation_state : undefined;
  const partial = proof?.partial || (hours != null && precip != null && precip < hours);
  // Sparse days can have a published zero and an entire day of zero-filled rows.
  // Withhold that zero without a verified accumulation. Never infer rainfall from other metrics.
  const supportedZero = proof?.accumulation_period_verified ||
    (!noTemperature && (state === 'zero' || (hours != null && hours > 0 && precip === hours)));
  const unknown = partial || state === 'missing' || state === 'unknown' ||
    (!published && !proof && !day.sources?.prcp_in && !precip);
  const trace = day.precip_is_trace || rain === 0.0001 || state === 'trace';
  const precipText = unknown ? '--' : trace ? 'Trace'
    : rain == null || !Number.isFinite(rain) || (rain === 0 && !supportedZero) ? '--'
    : rain.toFixed(2) + '"';
  return { noTemperature, precipText, windNote };
}
