import { JUDGMENT_HOUR } from '../utils/todayRange'
import { highForPanel } from '../utils/earlyDay'
import { dates, readingLine } from '../weird/headline'
import { useEffect, useState } from 'react'
import { ChevronRight, Sparkles, Trophy } from 'lucide-react'
import { API_URL } from '../config'
import { fetchReport, type Report } from '../weird/feed'
import './HighPanel.css'

type HighProps = {
  high: number | null
  hour: number | null
  forecast: number | null
  normalHigh?: number | null
}
export default function HighPanel({place,date,...values}: HighProps & {place:string; date?:string}) {
  const {hour,high} = values
  const [report,setReport] = useState<Report>()
  useEffect(()=>{
    const request = new AbortController()
    const endpoint = import.meta.env.VITE_WEIRD_ENDPOINT || API_URL+'/api/climate/weird'
    fetchReport(endpoint,place,request.signal).then(data=>{
      if (!request.signal.aborted && 'windows' in data && data.badge === 'Live data') setReport(data)
    }).catch(()=>{}) // Optional context. The weather card works independently.
    return ()=>request.abort()
  },[place,date])
  const today = report?.windows.find(w=>w.key==='today')
  if (!today || (date && date!==today.end)) return null
  const lead = report?.windows.find(w=>{
    if (w.key!==report.lead_window || !w.level) return false
    if (w.key!=='today') return true
    if (!hour) return false
    // The optional story must not repeat a morning high as a full-day comparison.
    if (w.main?.measure==='high_f' && hour < JUDGMENT_HOUR) {
      return w.main.normal!=null && w.main.value>w.main.normal && high!=null && high>w.main.normal
    }
    return true
  })
  const story = lead && <a href={'/?'+new URLSearchParams({weird:'preview',place,window:lead.key})}>
    {lead.level===4 ? <Trophy size={22}/> : <Sparkles size={22}/>}
    <span><small>{lead.name} · {dates(lead)}</small><strong>{lead.headline}</strong>
      {lead.main ? readingLine(lead) : lead.sentence}</span><ChevronRight size={18}/>
  </a>
  const range = <HighRange today={today} {...values}/>
  return <section className="high-panel" aria-label="Weather compared with other years">
    {lead?.main?.measure==='high_f' ? <>{range}{story}</> : <>{story}{range}</>}
  </section>
}

function HighRange({today,high,hour,forecast,normalHigh}:HighProps & {today:Report['windows'][number]}) {
  const measures = today.measures
  const m = measures?.find(row=>row.measure==='high_f') ?? (today.main?.measure==='high_f' ? today.main : null)
  const reference = m?.normal ?? normalHigh
  if (reference == null || !Number.isFinite(reference)) return null
  const choice = highForPanel(hour, high, forecast, reference)
  if (!choice) return null
  const past = (m?.years ?? []).filter(p=>p && p.year>=1996 && p.year<Number(today.end.slice(0,4)) && Number.isFinite(p.value))
    .sort((a,b)=>a.value!-b.value!)
  if (!past.length) return choice.expected ? <div><strong>Expected high {choice.value}°, normal {Math.round(reference)}°.</strong></div> : null
  const cold = past[0], warm = past[past.length-1]
  const actual = choice.value, normal = Math.round(reference), delta = actual-normal
  const low = Math.min(cold.value!,actual,normal), top = Math.max(warm.value!,actual,normal)
  const x = (v:number)=>top===low ? 50 : 100*(v-low)/(top-low)
  const color = delta>0?'#ffb74d':'#7cc4ff'
  return <div>
      {choice.expected ? <strong>Expected high {actual}°, normal {normal}°.</strong> :
      <strong>Today’s high {today.final?'was':'so far is'} {Math.abs(delta)<=2?'close to normal':
        Math.abs(delta)+'° '+(delta>0?'warmer':'cooler')+' than normal'}</strong>}
      <div className="high-labels"><b style={{color}}>{choice.expected?'Expected':'Today'} {actual}°</b><span>Normal {normal}°</span></div>
      <div className="high-track" aria-hidden="true">
        <i style={{left:x(Math.min(actual,normal))+'%',width:Math.abs(x(actual)-x(normal))+'%',background:color}}/>
        <i style={{left:x(normal)+'%'}}/><i style={{left:x(actual)+'%',background:color}}/>
      </div>
      <div className="high-labels"><span>{Math.round(cold.value!)}° in {cold.year}</span><span>{Math.round(warm.value!)}° in {warm.year}</span></div>
      <small>Coldest and warmest highs on this date since 1996</small>
    </div>

}
