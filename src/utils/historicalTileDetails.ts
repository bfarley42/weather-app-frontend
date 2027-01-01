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
  if (day.pastSources?.published.includes('rain') || day.pastSources?.calendar.includes('rain')) {
    return { text: rain == null ? '--' : day.precip_is_trace || rain === 0.0001 ? 'Trace' : rain.toFixed(2) + '"',
      note: day.precip_unverified ? 'unverified' : '' };
  }
  if (day.estimated?.rain) {
    return { text: rain == null ? '—' : day.precip_is_trace || rain === 0.0001 ? 'Trace' : rain.toFixed(2) + '"', note: '' };
  }
  if (typeof day.precip_unverified !== 'boolean' || count == null || !Number.isFinite(count) ||
      count < 0 || (day.precip_unverified && count === 0) || rain == null || !Number.isFinite(rain)) {
    return { text: '--', note: '' };
  }
  const coverage = expected != null && Number.isFinite(expected) && expected > count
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

// The daily flag controls verification. A current gauge warning is separate
// from the selected day's check, and may start after the date being viewed.
export function precipitationContext(day: HistoricalDay): string {
  if (day.estimated?.rain) return '';
  const notes: string[] = [];
  const check = day.published_observation?.flags?.derived?.precip_check;
  // The backend retains low-ratio totals on snowy, mixed or cold days.
  // This describes the measurement limitation without inferring snowfall.
  const lowRatio = check?.result === 'unverified' && check.triggers?.includes('ratio_low');
  if (day.precip_unverified && day.precip_in != null && (day.coverage.precip_hours_with_evidence ?? 0) > 0 &&
      (lowRatio || (day.daytime_condition?.weather_hours?.snow ?? 0) > 0 || (day.snow_in ?? 0) > 0)) {
    notes.push('Gauges catch less snow.');
  }

  const gauge = day.gauge_status;
  if (gauge?.reads === 'low' && /^\d{4}-\d{2}-\d{2}$/.test(gauge.since)) {
    const date = new Date(gauge.since + 'T00:00:00Z');
    if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(gauge.since)) {
      const since = date.toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
      });
      notes.push('Rain gauge reading low since ' + since + '; totals may be understated.');
      if (day.local_date < gauge.since) notes.push('This warning began after the selected day.');
    }
  }
  return notes.join(' ');
}
