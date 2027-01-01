import type { Frame, Race } from './data'

export interface Report {
  place: { place: string; label: string }
  lead_window: string
  windows: Frame[]
  snow_race?: Race | null
  badge: string
  note?: string
  normalNote?: string
  snowNote?: string
}

type ResponseBody = Pick<Report, 'place' | 'lead_window' | 'windows' | 'snow_race'> & {
  sample: boolean
  note?: string
  sample_note?: string
  normal_note?: string
  snow_note?: string
}

function validFrame(w: Frame) {
  if (!w?.key || !w.name || !w.headline || !w.end || !Number.isInteger(w.level) ||
      w.level < 0 || w.level > 4) return false
  const m = w.main
  if (m && (!Number.isFinite(m.value) || !Number.isFinite(m.normal) ||
      !Number.isInteger(m.decimals) || m.decimals < 0 || m.decimals > 10 ||
      !Array.isArray(m.axis) || m.axis.length !== 2 || !m.axis.every(Number.isFinite) ||
      !Array.isArray(m.years) || !m.years.every(p => Number.isInteger(p?.year)))) return false
  if (w.ranks && (!Array.isArray(w.ranks) || !w.ranks.every(r => Number.isInteger(r?.of) && r.of > 0))) return false
  const extra = w.extra_chart
  return !extra || (Array.isArray(extra.days) && extra.days.every(d => d?.date && Number.isFinite(d.value)))
}

export async function fetchReport(endpoint: string, place: string, signal: AbortSignal): Promise<Report> {
  const response = await fetch(endpoint + '?' + new URLSearchParams({ place }), { signal })
  if (!response.ok) throw Error('Report unavailable')
  const data: ResponseBody = await response.json()
  const race = data?.snow_race
  if (data?.place?.place !== place || !data.place.label || typeof data.sample !== 'boolean' ||
      !Array.isArray(data.windows) || !data.windows.some(w => w?.key === data.lead_window) ||
      !data.windows.every(validFrame) ||
      (race?.show && (!Array.isArray(race.winters) || !race.winters.every(w =>
        Array.isArray(w?.points) && w.points.every(p => p?.date && Number.isFinite(p.total)))))) {
    throw Error('Invalid report')
  }
  return {
    place: data.place, windows: data.windows, lead_window: data.lead_window, snow_race: race,
    badge: data.sample ? 'Sample data' : 'Live data',
    normalNote: data.sample ? data.sample_note : data.normal_note,
    snowNote: data.snow_note, note: data.note,
  }
}

export type City = Report['place']

export async function fetchCities(endpoint: string, signal: AbortSignal): Promise<City[]> {
  const response = await fetch(endpoint + '/places', { signal })
  if (!response.ok) throw Error('Cities unavailable')
  const { places } = await response.json()
  if (!Array.isArray(places) || !places.length || !places.every(c =>
    typeof c?.place === 'string' && c.place.startsWith('city:') &&
    typeof c.label === 'string' && c.label.trim())) throw Error('Invalid city list')
  return places
}
