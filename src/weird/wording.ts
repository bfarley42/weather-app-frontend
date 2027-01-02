import type { Frame } from './data'

export function recordCopy(frame: Frame, note = '') {
  const pending = frame.record?.status === 'provisional'
  const snow = frame.measures?.find(m => m.measure === 'snow_in')?.value
  const low = frame.measures?.find(m => m.measure === 'low_f')?.value
  // A period average low cannot rule out snow on individual days.
  const rain = snow === 0 || (snow == null && frame.start === frame.end && low != null && low > 32)
  const plain = (s: string) => rain ? s.replace(/(rain) and melted snow/gi, '$1') : s
  const details: string[] = []
  function split(s: string) {
    if (!pending) return plain(s)
    return plain(s).split(/(?<=[.!?])\s+/).filter(line => {
      if (!/provisional|until NOAA confirms/i.test(line)) return true
      details.push(line)
      return false
    }).join(' ')
  }
  const headline = plain(pending ? frame.headline.replace(/^Provisionally\s+/i, '').replace(/\bprovisional\s+/i, '').replace(/^./, c=>c.toUpperCase()) : frame.headline)
  const sentence = split(frame.sentence)
  const footer = split(note)
  const source = split(frame.source_note || '')
  return { headline, sentence, footer, source, rain, details: [...new Set(details)].filter(s=>!/^(It stays|New records stay)/i.test(s)).join(' ') }
}
