import { headlineChart } from './headline.ts'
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

export type Unavailable = Pick<Report, 'place' | 'badge'> & { reason: string }

type ResponseBody = Pick<Report, 'place' | 'lead_window' | 'windows' | 'snow_race'> & {
  updated_at?: string
  ready?: boolean
  reason?: { code: string; text: string }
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
  if (m && (!Number.isFinite(m.value) || (m.normal != null && !Number.isFinite(m.normal)) ||
      !Number.isInteger(m.decimals) || m.decimals < 0 || m.decimals > 10 ||
      !Array.isArray(m.axis) || m.axis.length !== 2 || !m.axis.every(Number.isFinite) ||
      !Array.isArray(m.years) || !m.years.every(p => Number.isInteger(p?.year)))) return false
  if (w.ranks && (!Array.isArray(w.ranks) || !w.ranks.every(r => Number.isInteger(r?.of) && r.of > 0))) return false
  const extra = w.extra_chart
  return !extra || (Array.isArray(extra.days) && extra.days.every(d => d?.date && Number.isFinite(d.value)))
}

export async function fetchReport(endpoint: string, place: string, signal: AbortSignal): Promise<Report | Unavailable> {
  const response = await fetch(endpoint + '?' + new URLSearchParams({ place }), { signal })
  if (!response.ok) throw Error('Report unavailable')
  const data: ResponseBody = await response.json()
  // Unready station replies echo a lowercase key. Ready replies use the station ID.
  const matches = typeof data?.place?.place === 'string' && data.place.place.toLowerCase() === place.toLowerCase()
  // A valid place can have no history yet. Its label may be empty for no_station.
  if (data?.ready === false && matches && data.sample === false &&
      typeof data.reason?.text === 'string' && data.reason.text.trim()) {
    return { place: data.place, badge: 'Live data', reason: data.reason.text }
  }
  const race = data?.snow_race
  if (data?.ready === false || !matches || !data.place.label || typeof data.sample !== 'boolean' ||
      !Array.isArray(data.windows) || !data.windows.some(w => w?.key === data.lead_window) ||
      !data.windows.every(validFrame) ||
      (race?.show && (!Array.isArray(race.winters) || !race.winters.every(w =>
        Array.isArray(w?.points) && w.points.every(p => p?.date && Number.isFinite(p.total)))))) {
    throw Error('Invalid report')
  }
  const windows = data.windows.map(w => {
    // updated_at includes the station's local offset. Never rank a partial first hour.
    if (w.key==='today' && data.updated_at?.startsWith(w.end+'T00:')) {
      return { ...w, level:0, record:undefined, main:null, ranks:[], fact:'', extra_chart:null,
        headline:'Too early to say.', sentence:'Check back after the first hour of the day.' }
    }
    // #119 sends the winning chart and its history. Only older feeds need
    // the client to reconstruct the winning measure from a high-only chart.
    if (typeof w.provisional === 'boolean') {
      if (w.key==='today' && w.headline==='Too early to say.') return {...w, ranks:[]}
      if (w.main) return w
    }
    if (!w.measures?.length) return w
    const main = headlineChart(w.measures, w.level, w.name, w.lead_measure)
    if (!main) return w
    if (w.main?.measure === main.measure) return { ...w, main }
    return { ...w, main, fact: '', extra_chart: null }
  })
  if (!windows.every(validFrame)) throw Error('Invalid chart')
  return {
    place: data.place, windows, snow_race: race,
    lead_window: data.lead_window==='today' && windows.find(w=>w.key==='today')?.main===null
      ? windows.reduce((a,b)=>b.level>a.level ? b : a).key : data.lead_window,
    badge: data.sample ? 'Sample data' : 'Live data',
    normalNote: data.sample ? data.sample_note : data.normal_note,
    snowNote: data.snow_note, note: data.note,
  }
}
