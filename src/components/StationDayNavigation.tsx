import { useEffect, useState, type ReactNode } from 'react';
import './StationDayNavigation.css';
import { fetchHistoricalDay, type HistoricalDay } from '../api/historicalDay';
import { getDailyForecast } from '../api/forecast';
import { dailyForecastDays } from '../utils/forecast';
import { dayMode, lastForecastDate, nextDate, prevDate, resolveDate, shiftDate } from '../utils/dayNavigation';

function HistoricalObservations({ stationId, date, render }: {
  stationId: string;
  date: string;
  render: (day: HistoricalDay) => ReactNode;
}) {
  const [day, setDay] = useState<HistoricalDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetchHistoricalDay(stationId, date).then(value => {
      if (active) setDay(value);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load historical observations');
    });
    return () => { active = false; };
  }, [stationId, date, attempt]);
  if (error) return <div className="station-day-placeholder" role="alert">
    <p>{error}</p>
    <button type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>Retry</button>
  </div>;
  if (!day) return <div className="station-day-placeholder" role="status">Loading historical observations…</div>;
  return <>
    <div className="summary-cards-wrapper"><p className="section-label history-card" role="status">{day.has_observations
      ? `${day.coverage.hourly_observation_count} hourly records. Observation completeness is not guaranteed.`
      : 'No observations available for this date.'} Historical temperature, wind, precipitation, cloud, humidity, dew point, and estimated sunshine details are available; other detail modals are not connected yet.</p></div>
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

export default function StationDayNavigation({ timezone, darkMode, children, stationId, renderHistorical, renderForecast }: {
  timezone: string | null;
  darkMode: boolean;
  children: ReactNode;
  stationId: string;
  renderHistorical: (day: HistoricalDay) => ReactNode;
  renderForecast?: (date: string) => ReactNode;
}) {
  const [now, setNow] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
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
  const date = resolveDate(selectedDate, today, lastForecast);
  const mode = dayMode(date, today);
  const isToday = mode === 'today';
  const next = nextDate(date, today, lastForecast);
  const formattedDate = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric', year: 'numeric',
  }).format(new Date(`${date}T12:00:00Z`));
  const heading = isToday ? 'Today' : date === shiftDate(today, -1) ? 'Yesterday' : date === shiftDate(today, 1) ? 'Tomorrow' : formattedDate;

  return (
    <section className={`station-day-navigation ${darkMode ? 'dark' : ''}`}>
      <nav className="station-day-controls" aria-label="Dashboard date">
        <button type="button" onClick={() => { const previous = prevDate(date); setSelectedDate(previous === today ? null : previous); }}>Previous day</button>
        <div aria-live="polite">
          <h2>{heading}{mode === 'forecast' && <span className="day-forecast-badge"> · Forecast</span>}</h2>
          {heading !== formattedDate && <time dateTime={date}>{formattedDate}</time>}
        </div>
        <button type="button" disabled={next == null} onClick={() => {
          if (next) setSelectedDate(next === today ? null : next);
        }}>Next day</button>
      </nav>
      {isToday ? children : mode === 'forecast' && renderForecast ? renderForecast(date) : (
        <HistoricalObservations key={`${stationId}:${date}`} stationId={stationId} date={date} render={renderHistorical} />
      )}
    </section>
  );
}
