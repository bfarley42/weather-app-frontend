import { useEffect, useMemo, useState } from 'react'
import { API_URL } from '../config'
import { fetchCities, type City, fetchReport, type Report } from './feed'
import { ArrowLeft, Sun, Moon } from 'lucide-react'
import { degrees, levelLabel, pendingNote, loadReport, title } from './data'
import { Ranks, Violin, ExtraChart, Snow } from './Charts'
import ReportDisclaimer from '../components/ReportDisclaimer'
import './weird.css'

const endpoint = import.meta.env.VITE_WEIRD_ENDPOINT || API_URL + '/api/weird'

function CityPicker({ onPick }: { onPick: (city: City) => void }) {
  const [cities, setCities] = useState<City[]>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setCities([]) }, 20000)
    fetchCities(endpoint, controller.signal).then(list => {
      if (!controller.signal.aborted) setCities(list)
    }).catch(() => {
      if (!controller.signal.aborted) setCities([])
    }).finally(() => clearTimeout(timer))
    return () => { clearTimeout(timer); controller.abort() }
  }, [attempt])
  if (!cities) return <span role="status">Loading cities…</span>
  if (!cities.length) return <>
    <span role="alert">Couldn’t load available cities.</span>
    <button onClick={() => { setCities(undefined); retry(n => n + 1) }}>Retry</button>
  </>
  return <select aria-label="Choose a city for live data" autoFocus defaultValue=""
    onChange={event => {
      const city = cities.find(c => c.place === event.target.value)
      if (city) onPick(city)
    }}>
    <option disabled value="">Choose a city for live data</option>
    {cities.map(c => <option key={c.place} value={c.place}>{c.label}</option>)}
  </select>
}

export default function Weird() {
  const [dark, setDark] = useState(() => !matchMedia('(prefers-color-scheme: light)').matches)
  const [test, setTest] = useState(() => new URLSearchParams(location.search).get('case'))
  const [place, setPlace] = useState<City | null>(() => {
    const key = new URLSearchParams(location.search).get('place')
    return key && !test ? { place: key, label: '' } : null
  })
  const [editing, setEditing] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Report>()
  const [failed, setFailed] = useState(false)
  const sample = useMemo(() => loadReport(test), [test])
  const report = place ? loaded : sample

  function change(next: City | null) {
    const url = new URL(location.href)
    url.searchParams.delete('case')
    if (next) url.searchParams.set('place', next.place)
    else url.searchParams.delete('place')
    history.replaceState(history.state, '', url)
    setTest(null)
    setEditing(false)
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
    fetchReport(endpoint, place.place, controller.signal).then(result => {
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
      <header><a href="/" aria-label="Back to weather"><ArrowLeft size={18}/></a>
        <strong>{title}</strong>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}>
          {dark ? <Sun size={18}/> : <Moon size={18}/>}
        </button>
      </header>
      <div className="wx-picker">
        {editing ? <>
          <CityPicker onPick={change} />
          <button onClick={() => setEditing(false)}>Cancel</button>
        </> : <button className="wx-place" onClick={() => setEditing(true)}>
          <b>{report?.place.label || place?.label || 'Choose a place'}</b>
          <span>Change</span>
        </button>}
        {report && <small className="wx-badge">{report.badge}</small>}
      </div>
      {report ? <ReportView report={report} dark={dark}/> : failed ?
        <div className="wx-recovery">
          <p role="alert">We couldn’t load this weather report. Please try again.</p>
          <button onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>Retry</button>
          <button onClick={() => change(null)}>View Ann Arbor sample</button>
        </div> : <p role="status">Loading weather{place?.label ? ' for ' + place.label : ''}…</p>}
    </div>
  </main>
}

function ReportView({ report, dark }: { report: Report; dark: boolean }) {

  const [key, choose] = useState(report.lead_window)
  const [message, setMessage] = useState('')
  const frame = report.windows.find(w => w.key === key) ?? report.windows[0]
  const note = frame.record?.status === "provisional" ? pendingNote : ""
  const race = report.snow_race
  async function share() {
    const text = [report.badge + ' · ' + report.place.label, frame.name, frame.headline, frame.sentence, note].filter(Boolean).join(' ')
    try {
      if (navigator.share) await navigator.share({ title, text })
      else {
        await navigator.clipboard.writeText(text)
        setMessage('Copied to clipboard.')
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(text)
    }
  }
  return <>
      <div className="wx-lead">
        <div aria-live="polite"><h1>{frame.headline}</h1><p>{frame.sentence}</p>{note && <small className="wx-accent">{note}</small>}</div>
        <button className={frame.level >= 2 ? 'wx-share' : ''} onClick={share}>Share this</button>
      </div>
      <div role="status">{message}</div>
      <div className="wx-layout">
        <section className="wx-frames" aria-label="Time frame">
          {report.windows.map(w => <button key={w.key} aria-pressed={frame === w}
            onClick={() => { choose(w.key); setMessage('') }}>
            <span>{w.name}
              {w.main && <small>{degrees(w.main,w.main.value).replace('°F','°')} high{!w.final && ' so far'}, {degrees(w.main,w.main.normal).replace('°F','°')} is normal</small>}
            </span>
            <span className={w.level ? 'wx-accent' : ''}>{levelLabel(w)}</span>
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
