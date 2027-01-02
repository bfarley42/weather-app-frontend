import type { HistoricalDay } from '../api/historicalDay'

export function hasReadings(d: HistoricalDay) {
  const p = d.published_daily
  return d.has_observations || !!d.coverage.hourly_observation_count ||
    !!(d.dominant_condition || d.precip_is_trace || p?.precip_is_trace || p?.snow_is_trace) ||
    [d.high_f, d.low_f, d.precip_in, d.snow_in, d.avg_wind_mph, d.estimated_sunshine_hours, d.cloud_cover_pct,
      p?.tmax_f, p?.tmin_f, p?.prcp_in, p?.snow_in].some(Number.isFinite)
}

// Keep hourly metadata together. A published daily total may end in the morning,
// so never attribute it to an airport hour or give it the airport's gauge flags.
export function resolvePastDay(history: HistoricalDay | undefined, airport: HistoricalDay | undefined) {
  const base = airport && hasReadings(airport) ? airport : history ?? airport
  if (!base) throw Error('Unable to load historical observations')
  const day = { ...base, estimated: { ...base.estimated }, record_source: history?.record_source }
  const published: string[] = []
  const calendar: string[] = []
  for (const [key, metric, field, label] of [
    ['high_f','high','tmax_f','high'], ['low_f','low','tmin_f','low'],
    ['precip_in','rain','prcp_in','rain'], ['snow_in','snow','snow_in','snow'],
  ] as const) {
    const isRain = metric === 'rain'
    const has = (d: HistoricalDay) => d[key] != null || (isRain && d.precip_is_trace)
    if (has(base) && !base.estimated?.[metric]) continue
    const p = history?.published_daily
    if (history && has(history) && !history.estimated?.[metric]) {
      day[key] = history[key] ?? 0
      calendar.push(label)
      if (isRain) {
        day.precip_is_trace = history.precip_is_trace
        day.precip_unverified = history.precip_unverified
      }
    } else if (p && (p[field] != null || (isRain && p.precip_is_trace) || (metric === 'snow' && p.snow_is_trace))
        && !(metric === 'snow' && p.snow_source && p.snow_source !== 'observation')) {
      day[key] = p[field] ?? 0
      published.push(label)
      if (isRain) {
        day.precip_is_trace = !!p.precip_is_trace
        day.precip_unverified = false
      }
    } else {
      if (!has(base) && history && has(history)) {
        day[key] = history[key] ?? null
        day.estimated[metric] = history.estimated?.[metric]
        if (isRain) day.precip_is_trace = history.precip_is_trace
      }
      continue
    }
    delete day.estimated[metric]
    if (isRain) day.gauge_status = null
  }
  day.has_observations = hasReadings(day) || !!(history && hasReadings(history))
  return { ...day, pastSources: { published, calendar, historyName: history?.station_name } }
}

// The snowfall endpoint apportions an observer's total across calendar days.
// Never replace that amount (including a reported zero) with a morning report.
export function showPublishedSnow(day: HistoricalDay, hasSnowfall: boolean) {
  return !hasSnowfall && !!day.pastSources?.published.includes('snow') &&
    day.snow_in != null && (day.snow_in > 0 || !!day.published_daily?.snow_is_trace)
}
