// The sky behind a day view (lazy chunk, loaded after the cards paint), with a
// midnight-to-midnight scrubber under the hero:
//   past:     the day replays itself from hourly observations
//   today:    observations before now, the live value now, the NWS forecast after
//   forecast: NWS grid hours, faded to read as a forecast
// The hero follows the scrubbed hour (onScrub); play starts at Now today and 8 AM otherwise.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Settings2 } from 'lucide-react';
import SkyBackground from './SkyBackground';
import { API_URL } from '../config';
import {
  buildTimeline, clockLabel, compass, conditionWeather, DAY_END, defaultMinutes, displayLabel, forecastSkyHours,
  hourAt, hourCaption, hourSummaries, isDaytime, moonState, moonTrack, observedHours, parseClock,
  parseWxCodes, playbackStart, ribbonGradient, scrubValues, RIBBON_MODES, sunTimes, type RibbonMode, SKY_CODE_COVER, todayTimeline, trackPos, weatherAt,
  type HourKind, type HourSummary, type MoonTrack, type Row, type SkyHour, type SkyStyle,
} from './scene';
import { setMotionPref, setRibbonPref, useSkyPrefs } from './prefs';
import { completeHourRows } from '../utils/skyWindow';

// The track's color modes (Daylight | Conditions | Feels like) are hidden for now: the ribbon
// always shows Daylight. Set to true to bring the toggle back (the stored choice then applies).
const SHOW_RIBBON_MODES = false;

// What the hero shows for the scrubbed hour.
export interface ScrubSample {
  kind: HourKind;               // 'now' on Today: the hero keeps its live values
  caption: string;              // "Observed at 11 AM" / "Now" / "Forecast for 7 PM"
  tempF: number | null;
  feelsLikeF: number | null;
  label: string | null;
  skyCode: string | null;
  wxCode: string | null;
  isDay: boolean;
  windMph: number | null;
  windDir: string | null;
}

export interface LiveNow {
  skyCode: string | null; wxCode: string | null; condition: string | null;
  tempF: number | null; feelsLikeF: number | null; windMph: number | null; windDirDeg: number | null;
}

type Common = {
  stationId: string; style?: SkyStyle | null; sunrise?: string | null; sunset?: string | null;
  onScrub: (sample: ScrubSample | null) => void;
};
type TodayProps = Common & { mode: 'today'; timezone: string | null; nowMs: number; live: LiveNow };
type DayProps = Common & { mode: 'past' | 'forecast'; date: string; condition?: string | null };

function stationDate(ms: number, timezone: string | null) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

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

const getJson = (url: string, signal: AbortSignal) =>
  fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) }).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));

// Sun and moon for a station-day (/sky): the moon's track, sun times and civil twilight
// (the Daylight ribbon). `sun` stays null when /sky fails, so the ribbon estimates.
interface SkyDayState {
  key: string; track: MoonTrack | null; sunrise: string | null; sunset: string | null;
  sun: { dawn: number | null; sunrise: number | null; sunset: number | null; dusk: number | null; polar: 'day' | 'night' | null } | null;
}
function useSkyDay(stationId: string, date: string) {
  const key = `${stationId}:${date}`;
  const [day, setDay] = useState<SkyDayState | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    getJson(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/sky?date=${date}`, controller.signal)
      .then((body: { sunrise?: string | null; sunset?: string | null; civil_dawn?: string | null; civil_dusk?: string | null; polar?: string | null }) =>
        setDay({
          key, track: moonTrack(body), sunrise: body.sunrise ?? null, sunset: body.sunset ?? null,
          sun: {
            dawn: parseClock(body.civil_dawn ?? null), sunrise: parseClock(body.sunrise ?? null),
            sunset: parseClock(body.sunset ?? null), dusk: parseClock(body.civil_dusk ?? null),
            polar: body.polar === 'day' || body.polar === 'night' ? body.polar : null,
          },
        }))
      .catch(() => { if (!controller.signal.aborted) setDay({ key, track: null, sunrise: null, sunset: null, sun: null }); });
    return () => controller.abort();
  }, [key, stationId, date]);
  return day?.key === key ? day : null;
}

// Observed rows (past, Today) and forecast rows (forecast, Today) for one station-day.
// Today refetches each hour so finished hours move from forecast to observed.
function useDayRows(stationId: string, date: string, observed: boolean, forecast: boolean, refresh: number) {
  const key = `${stationId}:${date}:${observed}:${forecast}:${refresh}`;
  const [rows, setRows] = useState<{ key: string; observed: Row[] | null; forecast: Row[] | null; sunrise: string | null; sunset: string | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const id = encodeURIComponent(stationId);
    // Either half of today's timeline can paint while the other is in flight.
    const empty = { key, observed: null, forecast: null, sunrise: null, sunset: null };
    if (observed) getJson(`${API_URL}/api/weather/hourly-day?station=${id}&date=${date}`, controller.signal)
      .catch(() => null).then(body => {
        if (controller.signal.aborted) return;
        const hours = Array.isArray(body) ? completeHourRows(body as Row[]) : null;
        setRows(previous => ({ ...(previous?.key === key ? previous : empty), observed: hours }));
      });
    if (forecast) getJson(`${API_URL}/api/stations/${id}/forecast-hours?date=${date}`, controller.signal)
      .catch(() => null).then(body => {
        if (controller.signal.aborted) return;
        const amountsShown = typeof body?.amounts_shown === 'boolean' ? body.amounts_shown : null;
        const hours = Array.isArray(body?.hours) ? (body.hours as Row[]).map(row => ({ ...row, amountsShown })) : null;
        setRows(previous => ({
          ...(previous?.key === key ? previous : empty), forecast: hours,
          sunrise: body?.sunrise ?? null, sunset: body?.sunset ?? null,
        }));
      });
    return () => controller.abort();
  }, [key, stationId, date, observed, forecast]);
  return rows?.key === key ? rows : null;
}

// One small settings button next to Play: sky motion.
function SkySettings() {
  const prefs = useSkyPrefs();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);
  if (prefs.reduced) return null;   // the OS asks for reduced motion: the sky is always still
  return <div className="sky-settings" ref={root}>
    <button type="button" ref={button} className="sky-settings-button" aria-label="Sky settings" title="Sky settings"
      aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>
      <Settings2 size={16} aria-hidden="true" />
    </button>
    {open && <div className="sky-settings-menu" id={menuId} role="group" aria-label="Sky settings">
      <label>
        <input type="checkbox" checked={prefs.motion} onChange={() => setMotionPref(!prefs.motion)} />
        Sky motion
      </label>
    </div>}
  </div>;
}

// What the track is colored by (Daylight | Conditions | Feels like); remembered across visits.
const RIBBON_LABELS: Record<RibbonMode, string> = { daylight: 'Daylight', conditions: 'Conditions', feels: 'Feels like' };
function RibbonModes({ mode }: { mode: RibbonMode }) {
  return <div className="sky-ribbon-mode" role="group" aria-label="Color the track by">
    {RIBBON_MODES.map(value => <button key={value} type="button" aria-pressed={mode === value}
      onClick={() => setRibbonPref(value)}>{RIBBON_LABELS[value]}</button>)}
  </div>;
}

const TICKS: [number, string][] = [[0, '12 AM'], [360, '6 AM'], [720, '12 PM'], [1080, '6 PM'], [1440, '12 AM']];

function DaySky(props: TodayProps | DayProps) {
  const prefs = useSkyPrefs();
  const { stationId, mode, onScrub } = props;
  const today = props.mode === 'today' ? props : null;
  const nowMinutes = today ? stationMinutes(today.nowMs, today.timezone) : null;
  const date = props.mode === 'today' ? stationDate(props.nowMs, props.timezone) : props.date;
  const nowHour = nowMinutes == null ? -1 : Math.floor(nowMinutes / 60);
  const data = useDayRows(stationId, date, mode !== 'forecast', mode !== 'past', nowHour);
  const skyDay = useSkyDay(stationId, date);
  const dayKey = `${mode}:${stationId}:${date}`;
  const condition = props.mode === 'today' ? null : props.condition ?? null;

  // Live "now" on Today, as primitives so the memo below stays put between renders.
  const lv = today?.live;
  const [lSky, lWx, lCond, lTemp, lFeels, lWind, lDir] =
    [lv?.skyCode ?? null, lv?.wxCode ?? null, lv?.condition ?? null, lv?.tempF ?? null, lv?.feelsLikeF ?? null, lv?.windMph ?? null, lv?.windDirDeg ?? null];

  const timeline = useMemo(() => {
    if (!data) return null;
    if (mode === 'past') return { hours: observedHours(data.observed ?? []), summaries: hourSummaries(data.observed ?? [], 'past') };
    if (mode === 'forecast') return { hours: forecastSkyHours(data.forecast ?? []), summaries: hourSummaries(data.forecast ?? [], 'forecast') };
    const parsed = parseWxCodes(lWx);
    const now: SkyHour = {
      minutes: nowMinutes ?? 0, cloud_cover_pct: SKY_CODE_COVER[(lSky ?? '').toUpperCase()] ?? null,
      wx_flags: parsed.flags, wx_intensity: parsed.intensity, wxcodes: lWx, wind_mph: lWind, temp_f: lTemp,
    };
    return todayTimeline(data.observed ?? [], data.forecast ?? [], nowMinutes ?? 0, now, {
      label: lCond, skyCode: lSky, wxCode: lWx, tempF: lTemp, feelsLikeF: lFeels, windMph: lWind, windDirDeg: lDir, row: {},
    });
  }, [data, mode, nowMinutes, lSky, lWx, lCond, lTemp, lFeels, lWind, lDir]);

  const frames = useMemo(() => buildTimeline(timeline?.hours ?? []), [timeline]);
  const summaries = useMemo<HourSummary[]>(() => timeline?.summaries ?? [], [timeline]);

  // Position: the user's choice for this day, else now (Today) or the hour that shows the day's condition.
  const [chosen, setChosen] = useState<{ key: string; minutes: number } | null>(null);
  const fallback = nowMinutes ?? (frames.length ? defaultMinutes(frames, condition) : 12 * 60);
  const at = chosen?.key === dayKey ? chosen.minutes : fallback;
  // Past and forecast days open on the day overview: no hour is selected (the hero shows the
  // whole day) until the thumb is dragged or Play starts. The sky still shows the day's look.
  const overview = mode !== 'today' && chosen?.key !== dayKey;
  const [playing, setPlaying] = useState(false);
  const resumable = useRef(false);      // paused mid-play: Play continues from the paused position

  const sunrise = parseClock(props.sunrise ?? data?.sunrise ?? skyDay?.sunrise ?? null);
  const sunset = parseClock(props.sunset ?? data?.sunset ?? skyDay?.sunset ?? null);
  // Today's Now hour is the one current report throughout, as the hero shows it: no blending with
  // the hour before, so the sky can't show snow the hero says has stopped (or the reverse).
  const nowFrame = today && nowMinutes != null ? frames.find(f => f.minutes === nowMinutes) ?? null : null;
  const weather = nowFrame && Math.min(23, Math.floor(at / 60)) === nowHour ? { ...nowFrame.weather }
    : frames.length ? weatherAt(frames, at) : conditionWeather(condition);
  const scene = { ...weather, minutes: at, sunrise, sunset, moon: moonState(skyDay?.track, at) };
  // Daylight: the sun's own times from /sky (astral) when loaded, else estimated from sunrise/sunset.
  const skySun = skyDay?.sun ?? null;
  const ribbonMode: RibbonMode = SHOW_RIBBON_MODES ? prefs.ribbon : 'daylight';
  const sun = useMemo(() => (skySun ? sunTimes(skySun.sunrise, skySun.sunset, skySun) : sunTimes(sunrise, sunset)), [skySun, sunrise, sunset]);
  const ribbon = useMemo(() => ribbonGradient(summaries, sunrise, sunset, ribbonMode, sun), [summaries, sunrise, sunset, ribbonMode, sun]);

  // The scrubbed hour for the hero; changes once per hour, not every frame.
  const hour = Math.min(23, Math.floor(at / 60));
  const current = hourAt(summaries, at);
  const hourIsDay = isDaytime(hour * 60 + 30, sunrise, sunset);
  const hourTemp = frames.length ? weatherAt(frames, hour * 60 + 30).tempF : null;
  const kind: HourKind = current?.kind ?? (mode === 'forecast' || (nowMinutes != null && hour > nowHour) ? 'forecast' : 'observed');
  const sample = useMemo<ScrubSample | null>(() => {
    if (!frames.length || overview) return null;
    // Feels-like from the temperature shown, so it is missing only when the temperature is.
    const values = scrubValues(current, hourTemp);
    return {
      kind, caption: hourCaption({ hour, kind, estimated: current?.kind === 'observed' && current?.estimated }),
      tempF: values.tempF, feelsLikeF: values.feelsLikeF, windMph: values.windMph, windDir: compass(values.windDirDeg),
      label: displayLabel(current?.label ?? null, hourIsDay), skyCode: current?.skyCode ?? null, wxCode: current?.wxCode ?? null,
      isDay: hourIsDay,
    };
  }, [frames.length, overview, kind, hour, current, hourTemp, hourIsDay]);
  useEffect(() => { onScrub(sample); }, [sample, onScrub]);
  useEffect(() => () => onScrub(null), [onScrub]);

  // Play: 48 timeline minutes per second until midnight.
  const position = useRef(at);
  useEffect(() => { position.current = at; }, [at]);
  useEffect(() => {
    if (!playing) return;
    let last = 0, frame = 0;
    const step = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const next = Math.min(DAY_END, position.current + dt * 48);
      position.current = next;
      setChosen({ key: dayKey, minutes: next });
      if (next >= DAY_END) { resumable.current = false; setPlaying(false); } else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, dayKey]);

  const togglePlay = () => {
    if (playing) { resumable.current = true; setPlaying(false); return; }
    if (!resumable.current || at >= DAY_END) {
      const minutes = playbackStart(nowMinutes);
      position.current = minutes;
      setChosen({ key: dayKey, minutes });
    }
    resumable.current = false;
    setPlaying(true);
  };

  const style = props.style ?? prefs.style;
  const ready = !!data && frames.length > 0;
  return <>
    {createPortal(<SkyBackground scene={scene} style={style} animate={prefs.animate} faded={mode === 'forecast'} />, document.body)}
    {ready ? <div className="sky-scrubber" role="group"
      aria-label={mode === 'past' ? 'Replay the day' : mode === 'forecast' ? 'Forecast through the day' : 'Today, observed and forecast'}>
      <div className="sky-scrubber-buttons">
        <button type="button" className="sky-play" aria-label={playing ? 'Pause' : nowMinutes != null ? 'Play from Now' : 'Play from 8 AM'} onClick={togglePlay}>
          {playing ? '❚❚' : '▶'}
        </button>
        <SkySettings />
      </div>
      <div className={`sky-track${overview ? ' sky-parked' : ''}`} style={{ '--sky-ribbon': ribbon } as CSSProperties}>
        <input type="range" min={0} max={DAY_END} step={5} value={overview ? 0 : Math.round(at)}
          aria-label="Time of day" aria-valuetext={overview ? 'Whole day' : clockLabel(at)}
          onChange={event => { resumable.current = false; setPlaying(false); setChosen({ key: dayKey, minutes: Number(event.target.value) }); }} />
        {nowMinutes != null && <span className="sky-now" style={{ left: trackPos(nowMinutes) }} aria-hidden="true">Now</span>}
        <div className="sky-ticks" aria-hidden="true">
          {TICKS.map(([m, text], i) => <span key={i} style={{ left: trackPos(m) }}>{text}</span>)}
        </div>
      </div>
      <span className="sky-scrubber-time">{overview ? 'Whole day' : clockLabel(at)}</span>
      {SHOW_RIBBON_MODES && <RibbonModes mode={prefs.ribbon} />}
    </div> : <div className="sky-motion-only"><SkySettings /></div>}
  </>;
}

export default function SkyLayer(props: TodayProps | DayProps) {
  return <DaySky {...props} />;
}
