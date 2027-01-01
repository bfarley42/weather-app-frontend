import { resolvePastDay } from '../utils/pastDay';
import { firstRecordDate } from '../utils/recordSource';
import { useEffect, useState, type ReactNode } from 'react';
import { API_URL } from '../config';
import { stationAvailability } from '../api/stationAvailability';
import DayCalendar from './DayCalendar';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import './StationDayNavigation.css';
import { fetchHistoricalDay, type HistoricalDay } from '../api/historicalDay';
import { getDailyForecast } from '../api/forecast';
import { dailyForecastDays } from '../utils/forecast';
import { dayMode, lastForecastDate, nextDate, prevDate, resolveDate, shiftDate } from '../utils/dayNavigation';

function HistoricalObservations({ airportId, stationId, date, render, nearby }: {
  airportId: string;
  nearby: boolean;
  stationId: string;
  date: string;
  render: (day: HistoricalDay) => ReactNode;
}) {
  const [day, setDay] = useState<HistoricalDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const history = fetchHistoricalDay(stationId, date);
    const airport = airportId === stationId ? history : fetchHistoricalDay(airportId, date);
    Promise.allSettled([history, airport]).then(([h, a]) => {
      const value = resolvePastDay(h.status === 'fulfilled' ? h.value : undefined,
        a.status === 'fulfilled' ? a.value : undefined);
      if (!value.has_observations && (h.status === 'rejected' || a.status === 'rejected')) {
        throw Error('Unable to load all observations. Please try again.');
      }
      if (active) setDay(value);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load historical observations');
    });
    return () => { active = false; };
  }, [airportId, stationId, date, attempt]);
  if (error) return <div className="station-day-placeholder" role="alert">
    <p>{error}</p>
    <button type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>Retry</button>
  </div>;
  if (!day) return <div className="station-day-placeholder" role="status">Loading historical observations…</div>;
  return <>
    {!day.has_observations && !nearby && <div className="summary-cards-wrapper"><p className="section-label history-card" role="status">No daily temperature or rain report for this date.</p></div>}
    {render(day)}
  </>;
}

function localDate(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export default function StationDayNavigation({ airportId, timezone, darkMode, children, stationId, threadStart, renderHistorical, renderForecast, recentDays }: {
  recentDays?: import('../utils/recent').RecentDay[];
  airportId: string;
  timezone: string | null;
  darkMode: boolean;
  children: ReactNode;
  threadStart: string | null;
  stationId: string;
  renderHistorical: (day: HistoricalDay) => ReactNode;
  renderForecast?: (date: string) => ReactNode;
}) {
  const [now, setNow] = useState(() => new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // stationId here is the calendar station, which can differ from the live one.
  const [coverage, setCoverage] = useState<{ stationId: string; first: string | null } | null>(null);
  useEffect(() => {
    let active = true;
    stationAvailability(API_URL, stationId).then(first => {
      if (active) setCoverage({ stationId, first });
    });
    return () => { active = false; };
  }, [stationId, calendarOpen]);

  // Dates on the NWS 7-day strip; "Next day" from Today walks through them.
  const [forecastDates, setForecastDates] = useState<{ stationId: string; dates: string[] } | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const forecastEnabled = !!renderForecast;
  useEffect(() => {
    if (!forecastEnabled) return;
    let active = true;
    getDailyForecast(stationId)
      .then(forecast => { if (active) setForecastDates({ stationId, dates: dailyForecastDays(forecast.periods).map(day => day.date) }); })
      .catch(() => { if (active) setForecastDates({ stationId, dates: [] }); });
    return () => { active = false; };
  }, [stationId, forecastEnabled]);

  // Match the API's fallback when a station has no valid timezone.
  let today: string;
  try {
    today = localDate(now, timezone || 'America/New_York');
  } catch {
    today = localDate(now, 'America/New_York');
  }
  const lastForecast = renderForecast && forecastDates?.stationId === stationId ? lastForecastDate(forecastDates.dates, today) : null;
  const earliest = firstRecordDate(coverage?.stationId === stationId ? coverage.first : null, threadStart, today);
  const date = resolveDate(selectedDate, today, lastForecast, earliest);
  const mode = dayMode(date, today);
  const isToday = mode === 'today';
  const next = nextDate(date, today, lastForecast);
  const formattedDate = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric', year: 'numeric',
  }).format(new Date(`${date}T12:00:00Z`));
  // Narrow screens: "Thu, Dec 17" (with the year when it isn't this year).
  const shortDate = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' as const }),
  }).format(new Date(`${date}T12:00:00Z`));
  const relative = isToday ? 'Today' : date === shiftDate(today, -1) ? 'Yesterday' : date === shiftDate(today, 1) ? 'Tomorrow' : null;
  const dateText = <><span className="day-date-long">{formattedDate}</span><span className="day-date-short">{shortDate}</span></>;

  return (
    <section className={`station-day-navigation ${darkMode ? 'dark' : ''}`}>
      <nav className="station-day-controls" aria-label="Dashboard date">
        <button type="button" className="day-step" aria-label="Previous day" title="Previous day" disabled={date <= earliest}
          onClick={() => { const previous = prevDate(date); setSelectedDate(previous === today ? null : previous); }}>
          <ChevronLeft size={18} aria-hidden="true" /><span className="day-step-text">Previous day</span>
        </button>
        <div className="day-heading" aria-live="polite">
          <h2>
            <button type="button" className="day-picker-trigger" aria-haspopup="dialog"
              aria-label={`Choose date, ${formattedDate}`} onClick={() => setCalendarOpen(true)}>
              <CalendarDays size={16} aria-hidden="true" />
              <span>{relative ?? dateText}{mode === 'forecast' && <span className="day-forecast-badge"> · Forecast</span>}</span>
            </button>
          </h2>
          {relative && <time dateTime={date}>{dateText}</time>}
        </div>
        <button type="button" className="day-step" aria-label="Next day" title="Next day" disabled={next == null} onClick={() => {
          if (next) setSelectedDate(next === today ? null : next);
        }}>
          <span className="day-step-text">Next day</span><ChevronRight size={18} aria-hidden="true" />
        </button>
      </nav>
      {calendarOpen && <DayCalendar key={stationId} earliest={earliest} selected={date} today={today} latest={lastForecast ?? today}
        onDismiss={() => setCalendarOpen(false)}
        onSelect={value => {
          setCalendarOpen(false);
          setSelectedDate(value === today ? null : value);
        }} />}
      {isToday ? children : mode === 'forecast' && renderForecast ? renderForecast(date) : (
        <HistoricalObservations airportId={airportId} nearby={!!recentDays?.some(row => row.date === date &&
          Object.values(row).some(field => field != null && typeof field === 'object' && 'status' in field && field.status === 'nearby' && field.value != null))} key={`${stationId}:${airportId}:${date}`} stationId={stationId} date={date} render={renderHistorical} />
      )}
    </section>
  );
}
