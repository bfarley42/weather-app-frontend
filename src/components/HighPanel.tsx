import { dates, readingLine } from '../weird/headline'
import { useEffect, useState } from 'react'
import { ChevronRight, Sparkles, Trophy } from 'lucide-react'
import { API_URL } from '../config'
import { fetchReport, type Report } from '../weird/feed'
import './HighPanel.css'

type Measure = {measure:string; normal:number; years:{year:number; value:number|null}[]}
export default function HighPanel({place,high,date}: {place:string; high:number|null; date?:string}) {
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
  const lead = report?.windows.find(w=>w.key===report.lead_window && w.level>0)
  const story = lead && <a href={'/?'+new URLSearchParams({weird:'preview',place,window:lead.key})}>
    {lead.level===4 ? <Trophy size={22}/> : <Sparkles size={22}/>}
    <span><small>{lead.name} · {dates(lead)}</small><strong>{lead.headline}</strong>
      {lead.main ? readingLine(lead) : lead.sentence}</span><ChevronRight size={18}/>
  </a>
  const range = <HighRange today={today} high={high}/>
  return <section className="high-panel" aria-label="Weather compared with other years">
    {lead?.main?.measure==='high_f' ? <>{range}{story}</> : <>{story}{range}</>}
  </section>
}

function HighRange({today,high}:{today:Report['windows'][number];high:number|null}) {
  if (high==null || !Number.isFinite(high)) return null
  const measures = (today as {measures?:Measure[]}).measures
  const m = measures?.find(row=>row.measure==='high_f') ?? (today.main?.measure==='high_f' ? today.main : null)
  if (!m || m.normal == null || !Number.isFinite(m.normal) || !Array.isArray(m.years)) return null
  const past = m.years.filter(p=>p && p.year>=1996 && p.year<Number(today.end.slice(0,4)) && Number.isFinite(p.value))
    .sort((a,b)=>a.value!-b.value!)
  if (!past.length) return null
  const cold = past[0], warm = past[past.length-1]
  const actual = Math.round(high), normal = Math.round(m.normal), delta = actual-normal
  const low = Math.min(cold.value!,actual,normal), top = Math.max(warm.value!,actual,normal)
  const x = (v:number)=>top===low ? 50 : 100*(v-low)/(top-low)
  const color = delta>0?'#ffb74d':'#7cc4ff'
  return <div>
      <strong>Today’s high {today.final?'was':'so far is'} {Math.abs(delta)<=2?'close to normal':
        Math.abs(delta)+'° '+(delta>0?'warmer':'cooler')+' than normal'}</strong>
      <div className="high-labels"><b style={{color}}>Today {actual}°</b><span>Normal {normal}°</span></div>
      <div className="high-track" aria-hidden="true">
        <i style={{left:x(Math.min(actual,normal))+'%',width:Math.abs(x(actual)-x(normal))+'%',background:color}}/>
        <i style={{left:x(normal)+'%'}}/><i style={{left:x(actual)+'%',background:color}}/>
      </div>
      <div className="high-labels"><span>{Math.round(cold.value!)}° in {cold.year}</span><span>{Math.round(warm.value!)}° in {warm.year}</span></div>
      <small>Coldest and warmest highs on this date since 1996</small>
    </div>

}
