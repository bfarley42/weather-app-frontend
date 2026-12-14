// The sky behind a day view (lazy chunk, loaded after the cards paint).
//   today:    the latest observation at the station's current time
//   past:     the day replays itself from hourly observations, 8 AM-6 PM, with a scrubber
//   forecast: the same from NWS grid hours, faded to read as a forecast
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SkyBackground from './SkyBackground';
import { API_URL } from '../config';
import {
  buildTimeline, clockLabel, conditionWeather, defaultMinutes, forecastSkyHours, observationWeather, observedHours,
  parseClock, weatherAt, WINDOW_END, WINDOW_START, type Keyframe, type Row, type SkyStyle,
} from './scene';
import { setMotionPref, useSkyPrefs } from './prefs';

export interface ScrubSample { minutes: number; tempF: number | null; label: string }

type TodayProps = {
  mode: 'today'; skyCode: string | null; wxCode: string | null; windMph: number | null; tempF: number | null;
  timezone: string | null; nowMs: number; sunrise: string | null; sunset: string | null; style?: SkyStyle | null;
};
type DayProps = {
  mode: 'past' | 'forecast'; stationId: string; date: string; sunrise?: string | null; sunset?: string | null;
  condition?: string | null; style?: SkyStyle | null; onScrub: (sample: ScrubSample | null) => void;
};

function stationMinutes(ms: number, timezone: string | null) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone || undefined, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(ms);
    const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
    return get('hour') * 60 + get('minute');
  } catch {
    const d = new Date(ms);
    return d.getHours() * 60 + d.getMinutes();
  }
}

function MotionToggle() {
  const prefs = useSkyPrefs();
  if (prefs.reduced) return null;   // the OS asks for reduced motion: the sky is always still
  return <button type="button" className="sky-motion" aria-pressed={prefs.motion} onClick={() => setMotionPref(!prefs.motion)}>
    {prefs.motion ? 'Sky motion on' : 'Sky motion off'}
  </button>;
}

function TodaySky(props: TodayProps) {
  const prefs = useSkyPrefs();
  const scene = {
    ...observationWeather(props.skyCode, props.wxCode, props.windMph, props.tempF),
    minutes: stationMinutes(props.nowMs, props.timezone),
    sunrise: parseClock(props.sunrise), sunset: parseClock(props.sunset),
  };
  return <>
    {createPortal(<SkyBackground scene={scene} style={props.style ?? prefs.style} animate={prefs.animate} />, document.body)}
    <MotionToggle />
  </>;
}

function DaySky(props: DayProps) {
  const prefs = useSkyPrefs();
  const { stationId, date, mode, condition, onScrub } = props;
  const [data, setData] = useState<{ key: string; frames: Keyframe[]; sunrise: string | null; sunset: string | null } | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const key = `${mode}:${stationId}:${date}`;

  useEffect(() => {
    const controller = new AbortController();
    const url = mode === 'past'
      ? `${API_URL}/api/weather/hourly-day?station=${encodeURIComponent(stationId)}&date=${date}`
      : `${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast-hours?date=${date}`;
    fetch(url, { signal: controller.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: unknown) => {
        const rows = (mode === 'past' ? body : (body as { hours?: unknown }).hours) as Row[];
        if (!Array.isArray(rows)) throw new Error('bad rows');
        const frames = buildTimeline(mode === 'past' ? observedHours(rows) : forecastSkyHours(rows));
        const extra = mode === 'forecast' ? body as { sunrise?: string | null; sunset?: string | null } : {};
        setData({ key, frames, sunrise: extra.sunrise ?? null, sunset: extra.sunset ?? null });
        setMinutes(defaultMinutes(frames, condition));
      })
      .catch(() => { if (!controller.signal.aborted) { setData({ key, frames: [], sunrise: null, sunset: null }); setMinutes(12 * 60); } });
    return () => controller.abort();
  }, [key, mode, stationId, date, condition]);

  const ready = data?.key === key ? data : null;
  const frames = useMemo(() => ready?.frames ?? [], [ready]);
  const at = minutes ?? 12 * 60;
  const weather = frames.length ? weatherAt(frames, at) : conditionWeather(condition);

  // Report the scrubbed hour (temperature follows it on the hero).
  useEffect(() => {
    onScrub(ready && frames.length ? { minutes: at, tempF: weather.tempF, label: clockLabel(at) } : null);
  }, [ready, frames, at, weather.tempF, onScrub]);
  useEffect(() => () => onScrub(null), [onScrub]);

  // Play: about 17 seconds for 8 AM-6 PM.
  const position = useRef(at);
  useEffect(() => { position.current = at; }, [at]);
  useEffect(() => {
    if (!playing) return;
    let last = 0, frame = 0;
    const step = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const next = Math.min(WINDOW_END, position.current + dt * 36);
      position.current = next;
      setMinutes(next);
      if (next >= WINDOW_END) setPlaying(false); else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const scene = {
    ...weather, minutes: at,
    sunrise: parseClock(props.sunrise ?? ready?.sunrise ?? null), sunset: parseClock(props.sunset ?? ready?.sunset ?? null),
  };
  const style = props.style ?? prefs.style;
  return <>
    {createPortal(<SkyBackground scene={scene} style={style} animate={prefs.animate} faded={mode === 'forecast'} />, document.body)}
    {ready && frames.length > 0 && <div className="sky-scrubber" role="group" aria-label={mode === 'past' ? 'Replay the day' : 'Forecast through the day'}>
      <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => {
        if (!playing && at >= WINDOW_END) setMinutes(WINDOW_START);
        setPlaying(!playing);
      }}>{playing ? '❚❚' : '▶'}</button>
      <input type="range" min={WINDOW_START} max={WINDOW_END} step={5} value={Math.round(at)}
        aria-label="Time of day" aria-valuetext={clockLabel(at)}
        onChange={event => { setPlaying(false); setMinutes(Number(event.target.value)); }} />
      <span className="sky-scrubber-time">{clockLabel(at)}</span>
      <div className="sky-scrubber-ends"><span>8 AM</span><span>{mode === 'forecast' ? 'Forecast' : 'Observed'}</span><span>6 PM</span></div>
    </div>}
    <MotionToggle />
  </>;
}

export default function SkyLayer(props: TodayProps | DayProps) {
  return props.mode === 'today' ? <TodaySky {...props} /> : <DaySky {...props} />;
}
