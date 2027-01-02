import { dates } from './headline'
import { ChevronDown } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import ModalChart from '../components/ModalChart'
import { degrees, type Extra, type Frame, type Race } from './data'
import { distribution, seasonDay } from './geometry'

export function Ranks({ frame }: {frame: Frame}) {
  const year = frame.end.slice(0,4)
  return <section className="wx-ranks">
    <h2>Where {year} ranks</h2>
    <small>Each block is one year for the same dates. The tall block is {year}.</small>
    {frame.ranks.map(r => <div className={r.unusual ? 'wx-unusual' : ''} key={r.measure}>
      <div className="wx-row"><b>{r.name}</b><b>{r.text}</b></div>
      <div className="wx-blocks" role="img" aria-label={r.position_from_low + ' of ' + r.of + ' from low to high'}>
        {Array.from({length:r.of}, (_,i) => <i key={i} className={i+1===r.position_from_low ? 'wx-mark' : ''}/>)}
      </div>
      <small className="wx-row"><span>{r.low_label}</span><span>{r.high_label}</span></small>
    </div>)}
  </section>
}

export function Violin({ frame, rain }: {frame: Frame; rain?: boolean}) {
  const m = frame.main!
  const points = m.years.filter(p => Number.isFinite(p.value)).sort((a,b) => a.year-b.year)
  const current = Number(frame.end.slice(0,4))
  const [index, select] = useState(() => Math.max(0,points.findIndex(p => p.year === current)))
  const selected = points[index]
  const {x, path, dots, ticks} = distribution(points,m.axis,current)
  const measure = frame.measures?.find(row=>row.measure===m.measure)
  const axisName = rain && m.measure==="rain_in" ? "Rain" : measure?.label || ({high_f:'High temperature', low_f:'Low temperature', rain_in:'Rain and melted snow', snow_in:'Snowfall'} as Record<string,string>)[m.measure] || m.title
  const now = x(m.value), normal = x(m.normal ?? m.value)
  const value = degrees(m,selected.value) + (selected.year === current && frame.key==='today' && !frame.final ? ' so far' : '')
  const flip = now < normal
  const labelLeft = now > 79 || (flip && now > 21)
  return <section className="wx-violin">
    <h2>{axisName}</h2><small className="wx-dates">{dates(frame)}</small>
    <small>Each dot is one of {points.length} years with data since {points[0].year}. Wider means more common.</small>
    <div className="wx-plot" aria-hidden="true">
      <svg viewBox="0 0 100 166" preserveAspectRatio="none">
        <path d={path} fill="var(--density)" stroke="var(--line)" vectorEffect="non-scaling-stroke"/>
      </svg>
      {m.normal != null && <div className="wx-guide" style={{left:normal+'%'}}/>}
      <div className="wx-guide wx-now" style={{left:now+'%'}}/>
      {m.normal != null && <span className="wx-tag" style={{left:'clamp(0px, '+normal+'% - '+(flip ? '-8px' : '65px')+', 100% - 57px)',textAlign:flip?'left':'right'}}>Normal<br/>{degrees(m,m.normal)}</span>}
      <b className="wx-tag wx-accent" style={{left:'clamp(0px, '+now+'% - '+(labelLeft ? '65px' : '-8px')+', 100% - 57px)',textAlign:labelLeft?'right':'left'}}>{current}<br/>{degrees(m,m.value)}</b>
      {dots.map(p => <i key={p.year} className={(p.year === current ? 'current ' : '') + (p.year === selected.year ? 'selected' : '')}
        style={{left:p.pos+'%',bottom:83+p.offset}}/>)}
      {ticks.map(t => <span className="wx-tick" key={t} style={{left:x(t)+'%'}}>{t}{m.unit === "°F" ? "°" : ""}</span>)}
    </div>
    <small className="wx-axis">{axisName} ({m.unit})</small>
    <input aria-label={axisName + ', choose year'} type="range" min={0} max={points.length-1}
      value={index} aria-valuetext={selected.year + ', ' + value} onChange={e => select(+e.target.value)}/>
    <div className="wx-row"><b>{selected.year}</b><b>{value}</b></div>
    {frame.fact && <p>{frame.fact}</p>}
  </section>
}

const shortDate = (date:string) => new Date(date).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'})
export function ExtraChart({extra:e,dark}: {extra:Extra;dark:boolean}) {
  const ink = dark ? '#f1f5f9' : '#14253b'
  const blue = dark ? '#7cc4fa' : '#006aa6'
  const days = e.days
  const calendar = e.type === 'calendar'
  const start = Date.parse(days[0].date)
  return <section className={calendar ? 'wx-calendar' : 'wx-swing'}>
    <h2>{e.title}</h2><small>{e.subtitle}{!calendar && " (°F)"}</small>
    {calendar ? <>
      <div className="wx-grid">
        {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(s => <small key={s}>{s}</small>)}
        {days.map(d => {
          const offset = (Date.parse(d.date)-start)/86400000 + new Date(start).getUTCDay()
          const hit = e.direction === 'at_or_above' ? d.value >= e.threshold! : d.value <= e.threshold!
          return <b key={d.date} role="img" aria-label={shortDate(d.date)+', '+d.value+'°F'}
            title={shortDate(d.date)} className={hit?'hot':''}
            style={{gridColumn:offset%7+1,gridRow:Math.floor(offset/7)+2}}>{d.value}°</b>
        })}
      </div>
      <small>Daily high (°F), {shortDate(days[0].date)} to {shortDate(days[days.length-1].date)}. Amber marks {e.threshold}°F or {e.direction==='at_or_above'?'higher':'lower'}.</small>
    </> : <ModalChart height={260} label={'Daily high in °F. '+days.map(d=>shortDate(d.date)+' '+d.value).join(', ')}
      inputs={[e,dark]} option={{
        textStyle:{fontFamily:'WeirdInter, Inter, sans-serif'},animationDuration:800,grid:{left:25,right:25,top:55,bottom:50},
        xAxis:{type:'category',data:days.map(d=>shortDate(d.date)),boundaryGap:false,
          axisLabel:{interval:i=>i===0||i===days.length-1||days[i].date===e.to_date,color:ink,margin:36},
          axisLine:{show:false},axisTick:{show:false}},
        yAxis:{type:'value',show:false,scale:true,min:'dataMin',max:'dataMax'},
        series:[{type:'line',showSymbol:true,symbolSize:1,lineStyle:{width:3,color:'#7892ae'},
          data:days.map(d=>{
            const focus = d.date===e.from_date || d.date===e.to_date
            return {value:d.value,label:{show:true,formatter:'{c}°',color:ink,fontSize:focus?20:12,
              position:d.date===e.to_date?'bottom' as const:'top' as const}}
          })},{type:'line',showSymbol:false,lineStyle:{width:6,color:blue,cap:'round'},
          data:days.map(d=>d.date>=e.from_date! && d.date<=e.to_date! ? d.value : null)}]
      }}/>}
  </section>
}


const desktop = matchMedia('(min-width: 850px)')
function subscribe(listener: () => void) {
  desktop.addEventListener('change',listener)
  return () => desktop.removeEventListener('change',listener)
}

export function Snow({race,dark,initiallyOpen}: {race:Race;dark:boolean;initiallyOpen:boolean}) {
  const [open,setOpen] = useState(initiallyOpen)
  return <section className="wx-snow">
    <h2><button aria-expanded={open} aria-controls="snow-race" onClick={() => setOpen(!open)}>
      {open ? race.title : 'Snow race'}<ChevronDown size={20} aria-hidden="true"/>
    </button></h2>
    <div id="snow-race" hidden={!open}>
      {open && <SnowChart race={race} dark={dark}/>}
    </div>
  </section>
}

function SnowChart({race,dark}: {race:Race;dark:boolean}) {
  const wide = useSyncExternalStore(subscribe, () => desktop.matches)
  const winters = race.winters.filter(w => w.points?.length)
  const ink = dark ? '#dbe4ef' : '#233951'
  const blue = dark ? '#7cc4fa' : '#006aa6'
  const amber = dark ? '#ffb74d' : '#914500'
  const months = ['Oct','Nov','Dec','Jan','Feb','Mar','Apr','May']
  const lines = winters.map(w => {
    const last = w.points[w.points.length-1]
    const index = race.highlight.indexOf(w.winter)
    const focus = !w.final || index >= 0
    const color = !w.final ? amber : index === 0 ? blue : focus ? ink : '#7892ae'
    return { ...w, last, color, focus, text:(w.final ? w.winter : 'This winter')+', '+last.total.toFixed(1)+'″' }
  })
  return <>
    <small>{race.subtitle}</small>
    <ModalChart height={325} label="Cumulative snowfall in inches, October to May. Winter totals follow the chart."
      inputs={[race,dark,wide]} option={{
        textStyle:{fontFamily:'WeirdInter, Inter, sans-serif'},animationDuration:1000,grid:{left:42,right:wide?150:12,top:28,bottom:38},
        xAxis:{type:'value',min:0,max:244,interval:30.5,axisTick:{show:false},splitLine:{show:false},
          axisLabel:{color:ink,formatter:v=>months[Math.floor(v/30.5)] ?? '',hideOverlap:true},axisLine:{onZero:false}},
        yAxis:{type:'value',min:0,splitNumber:4,axisLabel:{formatter:'{value}″',color:ink},
          splitLine:{lineStyle:{color:dark?'#344459':'#d1dce9'}}},
        series:lines.map(w=>({
          type:'line' as const,name:w.winter,silent:true,z:w.focus?4:1,
          showSymbol:false,data:w.points.map(p=>[seasonDay(p.date),p.total]),
          lineStyle:{color:w.color,width:w.final?w.focus?2.6:1.2:4,opacity:w.focus?1:.45},
          endLabel:{show:wide && w.focus && w.final,formatter:w.text,color:w.color,fontWeight:600,distance:10},
          labelLayout:{moveOverlap:'shiftY' as const},
          markPoint:!w.final ? {symbol:'circle',symbolSize:13,label:{show:false},itemStyle:{color:w.color},
            data:[{name:w.winter,coord:[seasonDay(w.last.date),w.last.total] as [number,number]}]} : undefined,
        }))
      }}/>
    <div className="wx-key" >{lines.filter(w=>w.focus && (!wide || !w.final)).reverse().map(w=>
      <b key={w.winter} style={{color:w.color}}>{w.text}{!w.final && ' so far'}</b>)}</div>
    <details><summary>Snow totals by winter</summary>
      <small>This winter can still change.</small>
      {lines.map(w=><div key={w.winter} className="wx-row"><span>{w.winter} through {shortDate(w.last.date)}</span>
        <b>{w.last.total.toFixed(1)}″</b></div>)}
    </details>
  </>
}
