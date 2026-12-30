import ReportDisclaimer from './ReportDisclaimer';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchForecast } from '../api/forecast';
import { forecastDayLabel, forecastHourLabel, forecastIconCodes, type Forecast } from '../utils/forecast';
import { getWeatherIcon } from '../utils/weatherIcons';
import './Forecast.css';

interface ForecastHourlyModalProps {
  stationId: string;
  darkMode?: boolean;
  date?: string; // limit to one station-local date (a forecast day)
  onClose: () => void;
}

type Result = { stationId: string; forecast?: Forecast; error?: string };

export default function ForecastHourlyModal({ stationId, darkMode = false, date, onClose }: ForecastHourlyModalProps) {
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchForecast(stationId, 'hourly', controller.signal)
      .then(forecast => setResult({ stationId, forecast }))
      .catch(err => { if (!controller.signal.aborted) setResult({ stationId, error: err instanceof Error ? err.message : 'Forecast unavailable' }); });
    return () => controller.abort();
  }, [stationId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose]);

  const current = result?.stationId === stationId ? result : null;
  const periods = (current?.forecast?.periods ?? []).filter(period => !date || period.start_time.slice(0, 10) === date);

  return createPortal(
    <div className={`forecast-modal-overlay ${darkMode ? 'dark' : ''}`} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="forecast-modal" role="dialog" aria-modal="true" aria-label="Hourly forecast">
        <div className="forecast-modal-header">
          <div>
            <div className="forecast-modal-title">Hourly Forecast</div>
            <div className="forecast-modal-subtitle">{stationId}{current?.forecast?.timezone ? ` · ${current.forecast.timezone}` : ''}</div>
          </div>
          <button type="button" className="forecast-modal-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {!current && <div className="forecast-status">Loading hourly forecast…</div>}
        {current?.error && <div className="forecast-status">Hourly forecast temporarily unavailable.</div>}
        {periods.length > 0 && (
          <div className="forecast-hourly-list">
            {periods.map((period, index) => {
              const codes = forecastIconCodes(period.short_forecast);
              const newDay = index === 0 || period.start_time.slice(0, 10) !== periods[index - 1].start_time.slice(0, 10);
              return (
                <div key={period.start_time} className="forecast-hour-group">
                  {newDay && <div className="forecast-hour-day">{forecastDayLabel(period.start_time)}</div>}
                  <div className="forecast-hour-row">
                    <span className="forecast-hour-time">{forecastHourLabel(period.start_time)}</span>
                    <span className="forecast-hour-icon">{getWeatherIcon(codes.sky, codes.wx, 20, period.is_daytime, 'forecast-icon')}</span>
                    <span className="forecast-hour-temp">{period.temperature != null ? `${Math.round(period.temperature)}°` : '—'}</span>
                    <span className="forecast-hour-precip">{period.precip_probability != null ? `${Math.round(period.precip_probability)}%` : '—'}</span>
                    <span className="forecast-hour-wind">{[period.wind_direction, period.wind_speed].filter(Boolean).join(' ')}</span>
                    <span className="forecast-hour-summary">{period.short_forecast}</span>
                  </div>
                </div>
              );
            })}
            <ReportDisclaimer />
          </div>
        )}
        <div className="forecast-footnote">National Weather Service hourly forecast{current?.forecast?.stale ? ' · showing last available forecast' : ''}</div>
      </div>
    </div>,
    document.body,
  );
}
