type Measure = {
  label?: string;
  measure: string; unit: string; decimals: number; level: number
  value: number; normal: number | null; years: { year: number; value: number }[]
}

// Match the feed's headline rule. Equal levels keep the first measure in feed order.
export function headlineChart(measures: Measure[], level: number, name: string, lead?: string) {
  if (!measures.length) return null
  const m = measures.find(item=>item.measure===lead) ??
    (level ? measures.reduce((a,b) => b.level > a.level ? b : a) : measures[0])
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

type Reading = {measure:string;value:number;normal:number|null;decimals:number}
type WindowDates = {start:string;end:string;key:string;final:boolean}

export function dates(w: Pick<WindowDates,'start'|'end'>) {
  const format = (date:string,year:boolean) => new Date(date+'T12:00:00Z').toLocaleDateString('en-US',
    {timeZone:'UTC',month:'short',day:'numeric',year:year?'numeric':undefined})
  if (!w.start || w.start === w.end) return format(w.end,true)
  return format(w.start,w.start.slice(0,4)!==w.end.slice(0,4))+' – '+format(w.end,true)
}

export function readingLine(w:WindowDates & {main:Reading|null}) {
  const m = w.main
  if (!m) return ''
  const rain = m.measure==='rain_in', snow = m.measure==='snow_in'
  const amount = (v:number)=>rain || snow ? v.toFixed(rain ? 2 : 1)+' in' : v.toFixed(m.decimals)+'°'
  const noun = rain?'of rain':snow?'of snow':m.measure==='low_f'?'low':'high'
  const partial = !w.final && w.key==='today' ? ' so far' : ''
  return amount(m.value)+' '+noun+partial+(m.normal==null?'':', '+amount(m.normal)+' is normal')
}
