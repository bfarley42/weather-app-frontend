import { useState } from 'react'
import { ArrowLeft, Sun, Moon } from 'lucide-react'
import { degrees, levelLabel, pendingNote, loadReport, title } from './data'
import { Ranks, Violin, ExtraChart, Snow } from './Charts'
import ReportDisclaimer from '../components/ReportDisclaimer'
import './weird.css'

export default function Weird() {
  const [report] = useState(() => loadReport(new URLSearchParams(location.search).get('case')))
  const [dark, setDark] = useState(() => !matchMedia('(prefers-color-scheme: light)').matches)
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
  return <main className={'weird ' + (dark ? 'night' : 'day')}>
    <div className="wx-wrap">
      <header><a href="/" aria-label="Back to weather"><ArrowLeft size={18}/></a>
        <strong>{title}</strong>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}>
          {dark ? <Sun size={18}/> : <Moon size={18}/>}
        </button>
      </header>
      <div className="wx-place"><b>{report.place.label}</b><small>{report.badge}</small></div>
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
        <p>{frame.source_note}</p><ReportDisclaimer/></footer>
    </div>
  </main>
}
