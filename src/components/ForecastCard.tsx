import { useEffect, useState } from 'react';
import { fetchForecast, ForecastUnavailableError } from '../api/forecast';
import { dailyForecastDays, forecastIconCodes, type Forecast } from '../utils/forecast';
import { getWeatherIcon } from '../utils/weatherIcons';
import ForecastHourlyModal from './ForecastHourlyModal';
import './Forecast.css';

interface ForecastCardProps {
  stationId: string;
  darkMode?: boolean;
}

type Result = { stationId: string; forecast?: Forecast; error?: string; unavailable?: boolean };

// 7-day NWS forecast strip for the Today view: day high / night low, icon, precip chance.
export default function ForecastCard({ stationId, darkMode = false }: ForecastCardProps) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showHourly, setShowHourly] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchForecast(stationId, 'daily', controller.signal)
      .then(forecast => setResult({ stationId, forecast }))
      .catch(err => {
        if (controller.signal.aborted) return;
        setResult({ stationId, error: err instanceof Error ? err.message : 'Forecast unavailable', unavailable: err instanceof ForecastUnavailableError });
      });
    return () => controller.abort();
  }, [stationId, attempt]);

  const current = result?.stationId === stationId ? result : null;
  const days = current?.forecast ? dailyForecastDays(current.forecast.periods) : [];

  return (
    <div className={`summary-card forecast-card ${darkMode ? 'dark' : ''}`}>
      <div className="forecast-header">
        <div className="section-label">7-DAY FORECAST</div>
        {days.length > 0 && <button type="button" className="forecast-hourly-button" onClick={() => setShowHourly(true)}>Hourly</button>}
      </div>
      {!current && <div className="forecast-status">Loading forecast…</div>}
      {current?.error && (
        <div className="forecast-status">
          {current.unavailable ? 'No NWS forecast is available for this station.' : 'Forecast temporarily unavailable.'}
          {!current.unavailable && <button type="button" className="forecast-retry" onClick={() => { setResult(null); setAttempt(a => a + 1); }}>Retry</button>}
        </div>
      )}
      {days.length > 0 && (
        <>
          <div className="forecast-strip" role="list">
            {days.map(day => {
              const codes = forecastIconCodes(day.iconPeriod.short_forecast);
              return (
                <button type="button" role="listitem" key={day.date} className="forecast-day" onClick={() => setShowHourly(true)}
                  title={[day.day?.short_forecast, day.night && `Night: ${day.night.short_forecast}`].filter(Boolean).join(' · ')}>
                  <span className="forecast-day-label">{day.label}</span>
                  <span className="forecast-day-icon">{getWeatherIcon(codes.sky, codes.wx, 28, day.iconPeriod.is_daytime, 'forecast-icon')}</span>
                  <span className="forecast-temps">
                    <span className="forecast-high">{day.high != null ? `${Math.round(day.high)}°` : '—'}</span>
                    <span className="forecast-low">{day.low != null ? `${Math.round(day.low)}°` : '—'}</span>
                  </span>
                  <span className="forecast-precip">{day.precip != null && day.precip > 0 ? `${Math.round(day.precip)}%` : ' '}</span>
                </button>
              );
            })}
          </div>
          <div className="forecast-footnote">
            National Weather Service{current?.forecast?.office ? ` (${current.forecast.office})` : ''}
            {current?.forecast?.stale ? ' · showing last available forecast' : ''}
          </div>
        </>
      )}
      {showHourly && <ForecastHourlyModal stationId={stationId} darkMode={darkMode} onClose={() => setShowHourly(false)} />}
    </div>
  );
}
