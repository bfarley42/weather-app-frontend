type Measure = {
  measure: string; unit: string; decimals: number; level: number
  value: number; normal: number | null; years: { year: number; value: number }[]
}

// Match the feed's headline rule. Equal levels keep the first measure in feed order.
export function headlineChart(measures: Measure[], level: number, name: string) {
  const m = level ? measures.reduce((a,b) => b.level > a.level ? b : a) : measures[0]
  if (!m || !Array.isArray(m.years) || !Number.isFinite(m.value)) return null
  const values = m.years.map(p => p.value).filter(Number.isFinite)
  if (!values.length) return null
  const wet = m.measure === 'rain_in' || m.measure === 'snow_in'
  const axisLabel = m.measure === 'rain_in' ? 'Rain and melted snow' : m.measure === 'snow_in'
    ? 'Snowfall' : m.measure === 'low_f' ? 'Low temperature' : 'High temperature'
  const lo = Math.min(...values,m.value,m.normal ?? m.value)
  const hi = Math.max(...values,m.value,m.normal ?? m.value)
  const pad = Math.max(wet ? 0.05 : 1,(hi-lo)*0.1)
  return { ...m, title: axisLabel + ' · ' + name.toLowerCase(), axis: [wet ? 0 : lo-pad, hi+pad] }
}
