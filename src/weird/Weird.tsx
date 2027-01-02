import { useEffect, useMemo, useState } from 'react'
import { API_URL } from '../config'
import CityNav from '../components/CityNav'
import { placeFor, type Place } from '../utils/cityComparison'
import { fetchReport, type Report, type Unavailable } from './feed'
import { ArrowLeft, Trophy, Sun, Moon } from 'lucide-react'
import { dates, readingLine } from './headline'
import { picture } from './picture'
import { type Frame, levelLabel, pendingNote, loadReport, title } from './data'
import { Ranks, Violin, ExtraChart, Snow } from './Charts'
import ReportDisclaimer from '../components/ReportDisclaimer'
import './weird.css'

export default function Weird() {
  const [dark, setDark] = useState(() => !matchMedia('(prefers-color-scheme: light)').matches)
  const [test, setTest] = useState(() => new URLSearchParams(location.search).get('case'))
  const [place, setPlace] = useState<Place | null>(() => {
    const key = new URLSearchParams(location.search).get('place')
    if (test) return null
    if (key) return { key, label: '' }
    const home = loadReport(null).place
    return { key: home.place, label: home.label }
  })
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Report | Unavailable>()
  const [failed, setFailed] = useState(false)
  const sample = useMemo(() => loadReport(test), [test])
  const report = place ? loaded : sample

  function change(next: Place | null) {
    const url = new URL(location.href)
    url.searchParams.delete('case')
    url.searchParams.delete('window')
    if (next) url.searchParams.set('place', next.key)
    else {
      url.searchParams.delete('place')
      url.searchParams.set('case', 'sample')
    }
    history.replaceState(history.state, '', url)
    setTest(null)
    setFailed(false)
    setLoaded(undefined)
    setPlace(next)
  }

  useEffect(() => {
    if (!place) return
    const controller = new AbortController()
    const timeout = setTimeout(() => {
      controller.abort()
      setFailed(true)
    }, 20000)
    const endpoint = import.meta.env.VITE_WEIRD_ENDPOINT || API_URL + '/api/climate/weird'
    fetchReport(endpoint, place.key, controller.signal).then(result => {
      if (!controller.signal.aborted) setLoaded(result)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    }).finally(() => clearTimeout(timeout))
    return () => {
      controller.abort()
      clearTimeout(timeout)
    }
  }, [place, attempt])

  return <main className={'weird ' + (dark ? 'night' : 'day')}>
    <div className="wx-wrap">
      <CityNav active="Weird?" place={report ? {key:report.place.place,label:report.place.label} : place} select={s=>change(placeFor(s))}/>
      <header><a href="/" aria-label="Back to weather"><ArrowLeft size={18}/></a>
        <strong>{title}</strong>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}>
          {dark ? <Sun size={18}/> : <Moon size={18}/>}
        </button>
      </header>
      <div className="wx-picker">
        {report && <small className="wx-badge">{report.badge}</small>}
      </div>
      {report && 'reason' in report ? <div className="wx-recovery">
        <p role="status">{report.reason}</p>
        <button onClick={() => document.querySelector<HTMLInputElement>('.city-nav input')?.focus()}>Choose another place</button>
      </div> : report ? <ReportView report={report} dark={dark}/> : failed ?
        <div className="wx-recovery">
          <p role="alert">We couldn’t load this weather report. Please try again.</p>
          <button onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>Retry</button>
          <button onClick={() => change(null)}>View Ann Arbor sample</button>
        </div> : <p role="status">Loading weather{place?.label ? ' for ' + place.label : ''}…</p>}
    </div>
  </main>
}

function recordBadge(w:Frame) {
  return <span className="wx-record"><Trophy aria-hidden="true" size={18}/>{levelLabel(w)}</span>
}

function ReportView({ report, dark }: { report: Report; dark: boolean }) {

  const [key, choose] = useState(()=>new URLSearchParams(location.search).get('window') || report.lead_window)
  const [message, setMessage] = useState('')
  const frame = report.windows.find(w => w.key === key) ?? report.windows.find(w=>w.key===report.lead_window) ?? report.windows[0]
  const note = frame.record?.status === "provisional" ? pendingNote : ""
  const race = report.snow_race
  function selectWindow(next:string) {
    const url = new URL(location.href)
    url.searchParams.set('window',next)
    history.replaceState(null,'',url)
    choose(next)
    setMessage('')
  }
  async function share() {
    const text = [report.badge + ' · ' + report.place.label, frame.name, dates(frame), frame.headline, readingLine(frame), frame.sentence, note].filter(Boolean).join(' ')
    try {
      const file = picture(report.place.label,report.badge,frame)
      if (navigator.canShare?.({files:[file]})) {
        await navigator.share({title,text,files:[file]})
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(file)
        a.download = file.name
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),60000)
        setMessage('Picture ready. Check your downloads.')
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(text)
    }
  }
  return <>
      <div className="wx-lead">
        <div aria-live="polite">{frame.level===4 || frame.record ? recordBadge(frame) : null}<div className="wx-dates">{dates(frame)}</div><h1>{frame.headline}</h1><p>{frame.sentence}</p>{note && <small className="wx-accent">{note}</small>}</div>
        <button className={frame.level >= 2 ? 'wx-share' : ''} onClick={share}>Share this</button>
      </div>
      <div role="status">{message}</div>
      <div className="wx-layout">
        <section className="wx-frames" aria-label="Time frame">
          {report.windows.map(w => <button key={w.key} aria-pressed={frame === w}
            onClick={() => selectWindow(w.key)}>
            <span>{w.name}
              {w.start !== w.end && <small className="wx-dates">{dates(w)}</small>}
              {w.main && <small>{readingLine(w)}</small>}
            </span>
            {w.level===4 || w.record ? recordBadge(w) : <span className={w.level ? 'wx-accent' : ''}>{levelLabel(w)}</span>}
          </button>)}
        </section>
        <div className="wx-stack" key={frame.key}>
          {!!frame.ranks?.length && <Ranks frame={frame}/>}
          {!!frame.main?.years?.some(p => Number.isFinite(p.value)) && <Violin frame={frame}/>}
          {!!frame.extra_chart?.days?.length && <ExtraChart extra={frame.extra_chart} dark={dark}/>}
        </div>
      </div>
      {race?.show && race.winters?.some(w => w.points?.length) && <Snow key={frame.key} race={race} dark={dark} initiallyOpen={frame.key === "last_30_days"}/>}
      <footer><p>{report.normalNote} {race?.show && report.snowNote}</p>
        <p>{frame.source_note}</p>{report.note && <p>{report.note}</p>}<ReportDisclaimer/></footer>
  </>
}
