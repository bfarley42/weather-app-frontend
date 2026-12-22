import type { HistoricalDay } from '../api/historicalDay';

export function stationNotice(day: HistoricalDay, noTemperature: boolean) {
  if (day.not_reporting === 'maintenance') return 'Station not reporting (maintenance)';
  if (day.not_reporting === 'no_sensor_data') return 'No sensor data recorded for this day';
  if (!noTemperature) return null;
  return day.not_reporting === null
    ? 'No temperature observations recorded for this day'
    : 'No observations recorded for this day';
}

// The backend applies different evidence rules to published totals and hourly sums.
export function precipitationDisplay(day: HistoricalDay) {
  const { precip_hours_with_evidence: count, expected_hours: expected } = day.coverage;
  const rain = day.precip_in;
  if (typeof day.precip_unverified !== 'boolean' || count == null || !Number.isFinite(count) ||
      count < 0 || (day.precip_unverified && count === 0) || rain == null || !Number.isFinite(rain)) {
    return { text: '--', note: '' };
  }
  const coverage = expected != null && Number.isFinite(expected) && expected >= count
    ? ' · ' + count + ' of ' + expected + ' h' : '';
  return {
    text: day.precip_is_trace || rain === 0.0001 ? 'Trace' : rain.toFixed(2) + '"',
    note: day.precip_unverified ? 'unverified' + coverage : '',
  };
}

export function historicalTileDetails(day: HistoricalDay) {
  const { coverage, evidence } = day;
  const hours = coverage.calendar_day_hours;
  const counts = evidence?.variable_coverage;
  const temperatures = coverage.temperature_observation_count ?? counts?.tmpf;
  const wind = coverage.wind_observation_count ?? counts?.avg_wspd_mph;
  const noTemperature = day.high_f == null && day.low_f == null && (temperatures == null || temperatures === 0);
  const windNote = hours != null && Number.isInteger(hours) && wind != null && Number.isInteger(wind)
    && wind >= 0 && wind < hours
    ? (day.avg_wind_mph == null ? '' : 'from ') + wind + ' of ' + hours + ' hours' : '';

  const display = precipitationDisplay(day);
  return { noTemperature, precipText: display.text, precipNote: display.note, windNote };
}
