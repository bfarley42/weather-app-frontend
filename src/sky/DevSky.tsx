// /dev/sky (development builds only): try every condition, time and style, with a
// sample hero card on top to judge white-text readability.
import { useEffect, useRef, useState } from 'react';
import SkyBackground from './SkyBackground';
import type { SkyRenderer } from './renderer';
import { clockLabel, moonPhase, phaseName, sceneFromProps, textContrast, type SkyStyle } from './scene';
import { setMotionPref, setStylePref, useSkyPrefs } from './prefs';
import './DevSky.css';

const CONDITIONS = ['Sunny', 'Mostly sunny', 'Partly cloudy', 'Mostly cloudy', 'Cloudy', 'Fog', 'Light rain', 'Rain',
  'Heavy rain', 'Thunderstorms', 'Freezing rain', 'Rain and snow', 'Flurries', 'Light snow', 'Snow', 'Heavy snow'];
const TIMES: [string, number][] = [['Dawn', 7 * 60 + 25], ['Morning', 9 * 60 + 30], ['Noon', 12 * 60], ['Dusk', 17 * 60 + 5], ['Night', 21 * 60]];
const SUNRISE = '7:45 AM';
const SUNSET = '5:05 PM';

export default function DevSky() {
  const prefs = useSkyPrefs();
  const [condition, setCondition] = useState('Partly cloudy');
  const [minutes, setMinutes] = useState(12 * 60);
  const [wind, setWind] = useState(8);
  const [cover, setCover] = useState<number | null>(null);
  const [faded, setFaded] = useState(false);
  const [moonDate, setMoonDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [moonEl, setMoonEl] = useState(35);          // degrees; below 0 = not up
  const [moonAz, setMoonAz] = useState(210);
  const [frameMs, setFrameMs] = useState<number | null>(null);
  const [quality, setQuality] = useState(1);
  const stats = useRef<SkyRenderer | null>(null);
  const style = prefs.style;

  useEffect(() => {
    const timer = setInterval(() => {
      const list = stats.current?.frameMs ?? [];
      if (list.length) setFrameMs(list.reduce((a, b) => a + b, 0) / list.length);
      setQuality(stats.current?.quality ?? 1);
      (window as Window & { __skyFrameMs?: number[]; __skyQuality?: number }).__skyFrameMs = list;
      (window as Window & { __skyQuality?: number }).__skyQuality = stats.current?.quality;
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Phase for the chosen date at the chosen clock time (the demo assumes US Eastern, UTC-5).
  const phase = moonPhase(Date.parse(`${moonDate}T00:00:00Z`) + (minutes + 300) * 60000);
  const moon = moonEl > 0 && phase.fraction >= 0.015 ? { ...phase, elevation: moonEl, azimuth: moonAz } : null;
  const props = { condition, cloudCover: cover, windMph: wind, localTime: minutes, sunrise: SUNRISE, sunset: SUNSET, moon };
  const ratio = textContrast(sceneFromProps(props), style);

  return (
    <div className="dev-sky">
      <SkyBackground {...props} style={style} animate={prefs.animate} faded={faded} onStats={r => { stats.current = r; }} />
      <main className="dev-sky-content">
        <div className="summary-card current-card dark dev-sky-card">
          <div className="dev-sky-name">ANN ARBOR MUNICIPAL AP</div>
          <div className="dev-sky-hero">
            <div><div className="dev-sky-temp">46°</div><div className="dev-sky-sub">H: 52°  L: 31°</div></div>
            <div className="dev-sky-cond">{condition}<div className="dev-sky-sub">{wind >= 15 ? 'Breezy' : ''}</div></div>
          </div>
          <div className="dev-sky-sub">{clockLabel(minutes)} · white text contrast {ratio.toFixed(1)}:1 {ratio >= 4.5 ? '✓' : '✗ below 4.5'}</div>
        </div>

        <section className="dev-sky-panel" aria-label="Sky controls">
          <label>Condition
            <select value={condition} onChange={e => setCondition(e.target.value)}>
              {CONDITIONS.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>Time {clockLabel(minutes)} <small>(sunrise {SUNRISE}, sunset {SUNSET})</small>
            <input type="range" min={0} max={1439} step={5} value={minutes} onChange={e => setMinutes(Number(e.target.value))} />
          </label>
          <div className="dev-sky-row">{TIMES.map(([name, value]) => <button key={name} type="button" onClick={() => setMinutes(value)}>{name}</button>)}</div>
          <label>Wind {wind} mph
            <input type="range" min={0} max={40} value={wind} onChange={e => setWind(Number(e.target.value))} />
          </label>
          <label>Cloud cover {cover == null ? '(from condition)' : `${cover}%`}
            <input type="range" min={-1} max={100} value={cover ?? -1} onChange={e => setCover(Number(e.target.value) < 0 ? null : Number(e.target.value))} />
          </label>
          <label>Moon {phaseName(phase)} · {Math.round(phase.fraction * 100)}% lit
            <input type="date" value={moonDate} onChange={e => e.target.value && setMoonDate(e.target.value)} />
          </label>
          <label>Moon elevation {moonEl <= 0 ? '(below the horizon)' : `${moonEl}°`} · azimuth {moonAz}°
            <input type="range" min={-5} max={80} value={moonEl} onChange={e => setMoonEl(Number(e.target.value))} />
            <input type="range" min={60} max={300} value={moonAz} onChange={e => setMoonAz(Number(e.target.value))} />
          </label>
          <div className="dev-sky-row">
            {(['soft', 'papercut'] as SkyStyle[]).map(s => (
              <button key={s} type="button" aria-pressed={style === s} onClick={() => setStylePref(s)}>{s}</button>
            ))}
            <button type="button" aria-pressed={prefs.motion} onClick={() => setMotionPref(!prefs.motion)}>
              Motion {prefs.motion ? 'on' : 'off'}{prefs.reduced ? ' (reduced by OS)' : ''}
            </button>
            <button type="button" aria-pressed={faded} onClick={() => setFaded(!faded)}>Forecast fade</button>
          </div>
          <div className="dev-sky-meta">Draw time {frameMs != null ? `${frameMs.toFixed(2)} ms/frame` : '…'} · particles {Math.round(quality * 100)}% · style and motion are remembered</div>
        </section>
      </main>
    </div>
  );
}
