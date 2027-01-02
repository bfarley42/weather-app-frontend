import { JUDGMENT_HOUR } from './todayRange.ts'
import type { Daylight } from './daylight'
import { formatStationClock } from './metarTime.ts'
import { dailyForecastDays, type Forecast } from './forecast.ts'

export function forecastHigh(forecast: Forecast | undefined | null, date: string | null) {
  if (!date || !forecast?.periods?.length) return null
  // At night the first daytime period may already be tomorrow.
  const day = dailyForecastDays(forecast.periods).find(d=>d.date===date)
  if (!day || day.high == null || !Number.isFinite(day.high)) return null
  return day.day?.temperature_unit === 'C' ? day.high * 1.8 + 32 : day.high
}

export function highForPanel(hour: number|null, measured:number|null, expected:number|null, normal:number) {
  if (hour == null) return null
  const useForecast = hour < JUDGMENT_HOUR && !(measured != null && Math.round(measured)>Math.round(normal))
  const value = useForecast ? expected : measured
  return value == null || !Number.isFinite(value) ? null : {value: Math.round(value), expected: useForecast}
}

function minutes(clock:string) {
  const parts = clock.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!parts) return NaN
  return (+parts[1]%12 + (parts[3].toUpperCase()==='PM'?12:0))*60 + +parts[2]
}

export function sunshineWait(day:Daylight|null, now:number, zone?:string|null, sunrise?:string|null) {
  if (day?.status==='no_daylight') return null
  const spans = day?.daylight_intervals_utc
  const start = spans?.[0]?.[0]
  const time = start ? formatStationClock(Date.parse(start),day?.timezone) : sunrise
  if (!time || (!zone && !day?.timezone)) return null
  const elapsed = start ? (now-Date.parse(start))/60000 : minutes(formatStationClock(now,zone))-minutes(time)
  if (!Number.isFinite(elapsed)) return null
  if (elapsed<0) return { time, before:true, note:'The sun comes up at '+time+'.' }
  // Use exact intervals, not rounded minutes. Some places have a second span across midnight.
  const daylightMs = spans?.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(now,Date.parse(b))-Date.parse(a)),0)
  const early = (daylightMs ?? elapsed*60000) < 3600000
  const shortReport = day && (day.status==='complete_so_far' || day.status==='partial') &&
    Math.min(day.observed_daylight_hours ?? Infinity, day.eligible_daylight_hours ?? Infinity)<1
  if (!early && !shortReport) return null
  const note = !early || (start && start===day?.hours[0]?.start_utc)
    ? 'Waiting for a full hour of daylight reports.'
    : 'The sun came up at '+time+'. Check back in a bit.'
  return {time,before:false,note}
}
