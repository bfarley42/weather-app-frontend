import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import './Conditions.css'

type Value = number | null | undefined
type Point = { temp_f: Value; dewpoint_f: Value; wind_speed_mph: Value; pressure_in: Value }
type Hour = Point & {ts_local:string|null; estimated?:boolean}
type Props = {
  city:string; station:string; date:string; hours:Hour[]
  now:Point; temperature:string; feels:Value; condition?:string|null; isDay:boolean
  normal:Value; high:Value; time:string; raw?:string|null; close:()=>void
  records?:{record_high_f:Value;record_low_f:Value;record_high_year:Value;record_low_year:Value}|null
}
const fields = ['temp_f','dewpoint_f','wind_speed_mph','pressure_in'] as const
const titles = ['Temperature','Dew point','Wind','Pressure']
const units = ['°','°',' mph','″']
function fmt(value:Value,index:number) {
  return value==null ? 'Not reported' : value.toFixed(index===3?2:0)+units[index]
}
const clock = (h:number) => h===12 ? 'Noon' : (h%12||12)+(h<12?' AM':' PM')

function Plot({index,hours,normal}: {index:number;hours:Hour[];normal:Value}) {
  const [cursor,setCursor] = useState<number>()
  const field = fields[index]
  const points = hours.map(row=>({hour:Number(row.ts_local?.slice(11,13)),value:row[field],estimated:row.estimated}))
    .filter(p=>Number.isInteger(p.hour) && p.value!=null)
    .sort((a,b)=>a.hour-b.hour)
  if (!points.length) return <p role="status">No hourly {titles[index].toLowerCase()} readings yet today.</p>
  const active = points[cursor??points.length-1] ?? points[points.length-1]
  const values = points.map(p=>p.value!)
  if (normal!=null && index===0) values.push(normal)
  const step = index===3 ? 0.05 : 5
  const min = Math.floor(Math.min(...values)/step)*step
  const max = Math.max(min+2*step,Math.ceil(Math.max(...values)/step)*step)
  const x = (h:number)=>6+h*12
  const y = (v:number)=>135-120*(v-min)/(max-min)
  const readout = clock(active.hour)+' · '+fmt(active.value,index)+(active.estimated?' est.':'')
  return <section className="observations">
    <div><strong>{titles[index]} today</strong><span aria-live="polite">{readout}</span></div>
    <svg viewBox="0 0 340 163" role="img" aria-label={titles[index]+' by local hour. '+readout}>
      {[min,(min+max)/2,max].map(v=><g key={v}>
        <path stroke="#50617e" d={'M6 '+y(v)+'H282'}/>
        <text x="337" textAnchor="end" y={y(v)+4}>{fmt(v,index)}</text>
      </g>)}
      {[0,6,12,18].map(h=><text key={h} x={x(h)} y="157">{clock(h)}</text>)}
      {index===0 && normal!=null && <g>
        <path stroke="#ffbc62" strokeDasharray="5 4" d={'M6 '+y(normal)+'H282'}/>
        <text x="9" y={y(normal)+(y(normal)<35?16:-5)} style={{fill:'#ffd393'}}>Normal high {fmt(normal,0)}</text>
      </g>}
      <path stroke="#7cc4ff" fill="none" strokeLinecap="round" strokeWidth="3"
        d={points.map((p,i)=>(points[i-1]?.hour===p.hour-1?'L':'M')+x(p.hour)+' '+y(p.value!)).join(' ')}/>
      {points.map((p,i)=><circle key={i} cx={x(p.hour)} cy={y(p.value!)} r={active===p?5:2} fill={p.estimated?'#ffbc62':'#b4e2ff'}/>)}
    </svg>
    <input type="range" min={0} max={points.length-1} value={points.indexOf(active)}
      aria-label="Hour of reading" aria-valuetext={readout} onChange={e=>setCursor(Number(e.target.value))}/>
  </section>
}

export default function Conditions(p:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index,setIndex] = useState(0)
  useEffect(()=>{
    const element = dialog.current!
    element.showModal()
    return ()=>element.close()
  },[])
  const hours = p.hours.filter(h=>p.date && h.ts_local?.startsWith(p.date+'T'))
  const wind = p.now.wind_speed_mph, dew = p.now.dewpoint_f
  const period = p.isDay?'day':'night'
  const feel = p.feels==null ? '' : p.feels<32?'Freezing':p.feels<50?'Cold':p.feels<63?'Cool':p.feels<77?'Mild':p.feels<86?'Warm':'Hot'
  const breeze = wind==null?'':wind<1?'Calm air':wind<6?'Light wind':wind<15?'A steady breeze':'Strong winds'
  const tiles = [
    ['Feels like',fmt(p.feels,0),feel],
    ['Air',dew==null?'Not reported':'Dew point '+fmt(dew,1),dew==null?'':dew<60?'Not sticky':dew<70?'Humid':'Very humid'],
    ['Wind',fmt(wind,2),breeze],
    ['Pressure',fmt(p.now.pressure_in,3),'Inches of mercury']
  ]
  const r = p.records
  const date = p.date && new Date(p.date+'T12:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric'})
  return createPortal(<dialog ref={dialog} aria-label="Current conditions" className="conditions-view"
    onCancel={e=>{e.preventDefault();p.close()}}>
    <div className="conditions-inner">
      <div className="conditions-name">{p.city}<button aria-label="Close" onClick={p.close}><X/></button></div>
      <div className="conditions-reading"><span>{p.temperature}</span>{p.condition}</div>
      <h1>{feel ? 'A '+feel.toLowerCase()+' '+period+(breeze?' with '+breeze.toLowerCase():'') : 'Current conditions'}</h1>
      {p.high!=null && <p>Today reached {fmt(p.high,0)}.{p.normal!=null && ' Normal is '+fmt(p.normal,0)+' for '+date+'.'}</p>}
      <Plot key={index} index={index} hours={hours} normal={p.normal}/>
      <div className="conditions-grid">{tiles.map(([label,value,word],i)=>
        <button key={label} aria-pressed={index===i} onClick={()=>setIndex(i)}>
          {label}<strong>{value}</strong>{word}
        </button>)}</div>
      {r && r.record_high_f!=null && r.record_low_f!=null && r.record_high_year && r.record_low_year &&
        <p>{date} in {p.city.split(',')[0]} has been as warm as {fmt(r.record_high_f,0)} ({r.record_high_year}) and as cold as {fmt(r.record_low_f,0)} ({r.record_low_year}).</p>}
      <small>{p.station} · {p.time}</small>
      {p.raw && <details><summary>See raw airport report</summary><code>{p.raw}</code></details>}
    </div>
  </dialog>,document.body)
}
