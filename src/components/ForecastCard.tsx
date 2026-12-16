import { useEffect, useState } from 'react';
import { getDailyForecast, getForecastDaytime, getForecastPrecip, ForecastUnavailableError, type ForecastDaytimeDay } from '../api/forecast';
import { stripLabel, type ForecastPrecipDay } from '../utils/forecastPrecip';
import { dailyForecastDays, forecastIconCodes, type Forecast } from '../utils/forecast';
import { getWeatherIcon } from '../utils/weatherIcons';
import ForecastHourlyModal from './ForecastHourlyModal';
import { ComfortChip } from './FeelsLike';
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
  const [daytime, setDaytime] = useState<{ stationId: string; days: Record<string, ForecastDaytimeDay> } | null>(null);

  // Optional: without it the strip keeps NWS's own period icons.
  useEffect(() => {
    let active = true;
    getForecastDaytime(stationId).then(days => { if (active) setDaytime({ stationId, days }); }).catch(() => {});
    return () => { active = false; };
  }, [stationId]);

  // Optional: expected snow/rain amounts under the icons.
  const [precip, setPrecip] = useState<{ stationId: string; days: Record<string, ForecastPrecipDay> } | null>(null);
  useEffect(() => {
    let active = true;
    getForecastPrecip(stationId).then(days => { if (active) setPrecip({ stationId, days }); }).catch(() => {});
    return () => { active = false; };
  }, [stationId]);

  useEffect(() => {
    let active = true;
    getDailyForecast(stationId)
      .then(forecast => { if (active) setResult({ stationId, forecast }); })
      .catch(err => {
        if (!active) return;
        setResult({ stationId, error: err instanceof Error ? err.message : 'Forecast unavailable', unavailable: err instanceof ForecastUnavailableError });
      });
    return () => { active = false; };
  }, [stationId, attempt]);

  const current = result?.stationId === stationId ? result : null;
  const days = current?.forecast ? dailyForecastDays(current.forecast.periods) : [];
  const amounts = Object.fromEntries(days.map(day => [day.date, precip?.stationId === stationId ? stripLabel(precip.days[day.date]) : null]));
  const anyAmount = Object.values(amounts).some(Boolean);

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
              // Daytime tiles use the same 8 AM-6 PM rules as observed days; a night-only
              // first tile ("Tonight") keeps NWS's night icon.
              const dayCondition = day.iconPeriod.is_daytime && daytime?.stationId === stationId ? daytime.days[day.date] : undefined;
              const codes = dayCondition ? { sky: dayCondition.sky_code, wx: dayCondition.wx_code } : forecastIconCodes(day.iconPeriod.short_forecast);
              const dayText = dayCondition?.label ?? day.day?.short_forecast;
              return (
                <button type="button" role="listitem" key={day.date} className="forecast-day" onClick={() => setShowHourly(true)}
                  title={[dayText, day.night && `Night: ${day.night.short_forecast}`].filter(Boolean).join(' · ')}>
                  <span className="forecast-day-label">{day.label}</span>
                  <span className="forecast-day-icon">{getWeatherIcon(codes.sky, codes.wx, 28, day.iconPeriod.is_daytime, 'forecast-icon')}</span>
                  {/* Expected amount (meaningful snow or rain, ~3 days out); the slot keeps rows aligned. */}
                  {anyAmount && <span className={`forecast-amount${amounts[day.date]?.snow ? ' snow' : ''}`}
                    title={amounts[day.date] ? `Expected ${amounts[day.date]?.snow ? 'snow' : 'rain'}` : undefined}>
                    {amounts[day.date]?.text ?? ''}</span>}
                  <span className="forecast-temps">
                    <span className="forecast-high">{day.high != null ? `${Math.round(day.high)}°` : '—'}</span>
                    <span className="forecast-low">{day.low != null ? `${Math.round(day.low)}°` : '—'}</span>
                  </span>
                  {/* Comfort at the day's warmest feels-like; daytime tiles only (not a night-only "Tonight"). */}
                  <ComfortChip feelsLikeF={dayCondition?.feels_like_high_f} prefix="Feels" />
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
