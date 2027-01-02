import { fixture } from './fixtures'
import sample from './sample.json'

export const title = 'How Weird Is It?'
export const levels = ['Normal', 'A bit off', 'Strange', 'Rare', 'Record']
type Original = typeof sample.windows[number]
export type Frame = Omit<Original, 'main'> & {
  main: (Omit<Original['main'], 'normal'> & { normal: number | null }) | null
  provisional?: boolean
  lead_measure?: string
  measures?: Parameters<typeof import('./headline').headlineChart>[0]
  record?: { status: 'tie'; year: number } | { status: 'provisional' }
}
export const pendingNote = 'Waiting for NOAA to confirm'
export function levelLabel(frame: Frame) {
  if (frame.key==='today' && frame.headline==='Too early to say.') return 'Too early to say'
  if (frame.record?.status === 'tie') return 'Ties the record (' + frame.record.year + ')'
  if (frame.record?.status === 'provisional') return 'Provisional record'
  return levels[frame.level]
}
export type Extra = NonNullable<Frame['extra_chart']>
export type Race = typeof sample.snow_race
export function loadReport(id: string | null) {
  const test = fixture(sample, id)
  const report = test ?? sample
  const windows: Frame[] = report.windows
  return { ...report, windows, badge: test ? 'Test data' : 'Sample data', normalNote: test ? 'Test data includes invented readings.' : 'Normal is the average for the same dates from 1996 to 2025.', snowNote: 'Past winters use month-end totals.' }
}
export function degrees(m: NonNullable<Frame['main']>, value: number) {
  return value.toFixed(m.decimals) + (m.unit === "in" ? "″" : m.unit)
}
