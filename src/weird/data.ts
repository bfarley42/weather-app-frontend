import { fixture } from './fixtures'
import sample from './sample.json'

export const title = 'How Weird Is It?'
export const levels = ['Normal', 'A bit off', 'Strange', 'Rare', 'Record']
export type Frame = typeof sample.windows[number]
export type Extra = NonNullable<Frame['extra_chart']>
export type Race = typeof sample.snow_race
export function loadReport(id: string | null) {
  const test = fixture(sample, id)
  return { ...(test ?? sample), badge: test ? 'Test data' : 'Sample data', normalNote: test ? 'Test data includes invented readings.' : 'Normal is the average for the same dates from 1996 to 2025.', snowNote: 'Past winters use month-end totals.' }
}
export function degrees(m: Frame['main'], value: number) {
  return value.toFixed(m.decimals) + m.unit
}
