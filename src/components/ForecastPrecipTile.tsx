import { useEffect, useState } from 'react';
import { CloudRain, Snowflake } from 'lucide-react';
import { getForecastPrecip } from '../api/forecast';
import { afterPaint } from '../sky/flag';
import { precipHeadline, precipMeta, precipTileLabel, type ForecastPrecipDay } from '../utils/forecastPrecip';
import './Snowfall.css';

/** Expected snow or rain for a forecast day (or the rest of today), in the snowfall tile's style.
 *  Loads after the first paint so it never delays the hero; renders nothing when nothing
 *  meaningful is expected or the forecast can't be had. */
export default function ForecastPrecipTile({ stationId, date, darkMode, onOpen }: {
  stationId: string; date: string; darkMode: boolean;
  onOpen?: (kind: 'precip' | 'snow') => void;   // opens the forecast precipitation or snowfall modal
}) {
  const [result, setResult] = useState<{ key: string; day: ForecastPrecipDay | null } | null>(null);
  const key = `${stationId}|${date}`;
  useEffect(() => {
    let active = true;
    const cancel = afterPaint(() => {
      getForecastPrecip(stationId)
        .then(days => { if (active) setResult({ key, day: days[date] ?? null }); })
        .catch(() => { if (active) setResult({ key, day: null }); });
    });
    return () => { active = false; cancel(); };
  }, [stationId, date, key]);

  const day = result?.key === key ? result.day : null;
  const headline = day ? precipHeadline(day) : null;
  if (!day || !headline) return null;
  const snowy = day.type === 'snow' || day.type === 'mix' || day.tile === 'snow';
  const Icon = snowy ? Snowflake : CloudRain;
  const Tile = onOpen ? 'button' : 'div';
  return (
    <div className={`summary-card snowfall-card forecast-precip-card ${darkMode ? 'dark' : ''}`} role="group" aria-label="Forecast precipitation">
      <Tile {...(onOpen ? { type: 'button' as const, onClick: () => onOpen(day.tile === 'snow' ? 'snow' : 'precip'), 'aria-haspopup': 'dialog' as const, title: 'View the forecast by period' } : {})}
        className={`snowfall-tile forecast-precip-tile${onOpen ? ' forecast-precip-open' : ''}`}>
        <div className="section-label snowfall-label"><Icon size={13} aria-hidden="true" /> {precipTileLabel(day)}</div>
        <div className="snowfall-main">
          <span className={`snowfall-amount${day.tile === 'chance' ? ' forecast-precip-chance' : ''}`}>{headline.main}</span>
          {headline.unit && <span className="snowfall-range">{headline.unit}</span>}
        </div>
        <div className="snowfall-meta"><span>{precipMeta(day)}</span></div>
      </Tile>
    </div>
  );
}
