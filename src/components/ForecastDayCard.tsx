import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Cloud, Droplets, Snowflake, Thermometer, Waves, Wind } from 'lucide-react';
import { fetchForecastDay, ForecastUnavailableError, getForecastDetail } from '../api/forecast';
import type { ForecastDetail } from '../utils/forecastRows';
import { forecastIconCodes, type ForecastDayData } from '../utils/forecast';
import { formatStationClock } from '../utils/metarTime';
import { getWeatherIcon } from '../utils/weatherIcons';
import { daytimeSecondary } from '../utils/daytimeCondition';
import './StationSummaryCard.css';
import './Forecast.css';
import { afterPaint, skyFlag } from '../sky/flag';
import type { ScrubSample } from '../sky/SkyLayer';
import { FeelsLikeMeter } from './FeelsLike';
import ForecastPrecipTile from './ForecastPrecipTile';
import { forecastPrecipTile } from '../utils/dayTiles';

const SkyLayer = lazy(() => import('../sky/SkyLayer'));
// The observed-day modals, fed the forecast grid's hours (labelled Forecast); loaded on first open.
const HourlyChartModal = lazy(() => import('./HourlyChartModal'));
const WindModal = lazy(() => import('./WindModal'));
const CloudCoverModal = lazy(() => import('./CloudCoverModal'));
const HumidityModal = lazy(() => import('./HumidityModal'));
const DewPointModal = lazy(() => import('./DewPointModal'));
const ConditionSummary24HModal = lazy(() => import('./ConditionSummary24HModal'));
const ForecastAmountsModal = lazy(() => import('./ForecastAmountsModal'));

type ModalKind = 'temp' | 'feels' | 'conditions' | 'wind' | 'precip' | 'snow' | 'clouds' | 'humidity' | 'dewpoint';

const deg = (value: number | null) => (value != null ? `${Math.round(value)}°` : '--');

// A future day in the Today layout, filled from the NWS forecast grid. Only
// forecast quantities are shown; observation-only parts are left out.
export function ForecastDayCard({ day, stationId, stationName, source, darkMode = false }: {
  day: ForecastDayData;
  stationId: string;
  stationName?: string;
  source?: string | null;
  darkMode?: boolean;
}) {
  // Every hero element and tile opens a modal built from the day's NWS grid hours.
  const [modal, setModal] = useState<ModalKind | null>(null);
  const [detail, setDetail] = useState<{ key: string; data: ForecastDetail | null } | null>(null);
  const detailKey = `${stationId}|${day.date}`;
  useEffect(() => {
    let active = true;
    getForecastDetail(stationId, day.date)
      .then(data => { if (active) setDetail({ key: detailKey, data }); })
      .catch(() => { if (active) setDetail({ key: detailKey, data: null }); });
    return () => { active = false; };
  }, [stationId, day.date, detailKey]);
  const forecast = detail?.key === detailKey ? detail.data : null;
  const close = useCallback(() => setModal(null), []);
  const name = stationName || stationId;
  const openProps = (kind: ModalKind, title: string) => ({
    role: 'button' as const, tabIndex: 0, title,
    onClick: () => setModal(kind),
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setModal(kind); } },
  });
  // Sky (default; ?sky=0 off): the forecast day's sky (faded) loads after paint; the hero follows the scrubber.
  const sky = skyFlag();
  const [skyReady, setSkyReady] = useState(false);
  const [scrub, setScrub] = useState<ScrubSample | null>(null);
  useEffect(() => (sky.on ? afterPaint(() => setSkyReady(true)) : undefined), [sky.on]);
  const daytime = day.daytime_condition?.label ? day.daytime_condition : null;
  const codes = daytime ? { sky: daytime.sky_code, wx: daytime.wx_code } : forecastIconCodes(day.condition);
  const conditionLabel = daytime?.label ?? day.condition;
  const secondary = daytimeSecondary(daytime);
  const clouds = daytime?.cloud_cover_pct ?? day.cloud_cover_avg_pct;
  const issued = day.issued_at ? formatStationClock(Date.parse(day.issued_at), day.timezone) : null;
  const partial = day.hours_covered < day.hours_in_day;
  const feelsLike = day.feels_like_low_f != null && day.feels_like_high_f != null
    ? Math.round(day.feels_like_low_f) === Math.round(day.feels_like_high_f) ? deg(day.feels_like_high_f) : `${deg(day.feels_like_low_f)}–${deg(day.feels_like_high_f)}`
    : '--';
  const precip = forecastPrecipTile(day.precip_in, day.precip_probability_max);

  return (
    <div className={`summary-cards-wrapper forecast-day-view ${darkMode ? 'dark' : ''}`}>
      <div className={`summary-card current-card ${darkMode ? 'dark' : ''}`}>
        <div className={source ? "summary-header place-header" : "summary-header"}>
          <h2 className="station-name">{stationName || stationId}</h2>
          {source && <div className="station-source">Forecast for {source}</div>}
        </div>
        <div className="forecast-badge-row">
          <span className="forecast-badge">Forecast</span>
          {issued && <span className="forecast-issued">issued {issued}</span>}
          {partial && <span className="forecast-issued">· partial forecast</span>}
        </div>
        <div className="current-content">
          <div className="current-left">
            <div className="current-temp clickable" {...openProps('temp', 'View the hourly temperature forecast')}>
              {scrub ? deg(scrub.tempF) : deg(day.high_f)}
            </div>
            <div className="sky-scrub-time">{scrub ? scrub.caption : 'Forecast high'}</div>
            <div className="feels-like" style={{ marginTop: 0, whiteSpace: 'pre' }}>H: {deg(day.high_f)}{'  '}L: {deg(day.low_f)}</div>
          </div>
          <div className="current-right">
            <div className="weather-icon-container clickable" {...openProps('conditions', 'View the forecast conditions hour by hour')}>
              {scrub
                ? getWeatherIcon(scrub.skyCode, scrub.wxCode, 56, scrub.isDay, 'weather-icon')
                : getWeatherIcon(codes.sky, codes.wx, 56, daytime ? true : day.condition_is_daytime ?? true, 'weather-icon')}
              {(scrub ? scrub.label : conditionLabel) && <span className="condition-label">{scrub ? scrub.label : conditionLabel}</span>}
              {!scrub && secondary && <span className="condition-note">{secondary}</span>}
            </div>
            <div className="wind-display clickable" {...openProps('wind', 'View the hourly wind forecast')}>
              <Wind size={14} className="wind-icon" />
              {scrub ? <span className="wind-speed">{scrub.windMph != null ? Math.round(scrub.windMph) : '--'} mph{scrub.windDir ? ` ${scrub.windDir}` : ''}</span> : <>
                <span className="wind-speed">{day.max_wind_mph != null ? `${Math.round(day.max_wind_mph)} mph` : '-- mph'}</span>
                <span>{day.max_wind_direction ? `MAX ${day.max_wind_direction}` : 'MAX'}</span>
              </>}
            </div>
          </div>
        </div>
        {/* Feels-like line with the comfort pill (no thermometer on forecast days): the scrubbed
            hour, else the day's range with the pill for its warmest feels-like (as on the 7-day strip). */}
        <FeelsLikeMeter thermometer={false} feelsLikeF={scrub ? scrub.feelsLikeF : day.feels_like_high_f}
          valueText={scrub ? deg(scrub.feelsLikeF) : feelsLike}
          onOpen={() => setModal('feels')} openTitle="View feels-like through the day" />
      </div>

      {sky.on && skyReady && <Suspense fallback={null}>
        <SkyLayer mode="forecast" stationId={stationId} date={day.date} condition={conditionLabel} style={sky.style} onScrub={setScrub} />
      </Suspense>}

      {/* Expected amounts for the day, straight under the scrubber (no sunshine: NWS has no sunshine forecast). */}
      <div className={`summary-card history-card day-tiles-card ${darkMode ? 'dark' : ''}`}>
        <div className="stats-scroll-container">
          <div className="stats-row-horizontal">
            <div className="stat-item-vertical clickable" {...openProps('precip', day.precip_in == null ? 'Highest chance of precipitation. Tap for the forecast by period.' : 'Expected precipitation and the highest chance. Tap for the forecast by period.')}>
              <Droplets size={18} className="stat-icon precip-icon" />
              <span className="stat-value">{precip.value}</span>
              <span className="stat-label">{precip.label}</span>
            </div>
            {day.snow_in != null && day.snow_in > 0 && (
              <div className="stat-item-vertical clickable" {...openProps('snow', 'Expected snowfall. Tap for the forecast by period.')}>
                <Snowflake size={18} className="stat-icon" style={{ color: '#38bdf8' }} />
                <span className="stat-value">{day.snow_in.toFixed(1)}<span style={{ fontSize: '0.7em', marginLeft: '1px' }}>in</span></span>
                <span className="stat-label">SNOW</span>
              </div>
            )}
            <div className="stat-item-vertical clickable" {...openProps('wind', 'Strongest sustained wind and gust. Tap for the hourly wind.')}>
              <Wind size={18} className="stat-icon" style={{ color: '#0891b2' }} />
              <span className="stat-value">{day.max_wind_mph != null ? <>{Math.round(day.max_wind_mph)}<span style={{ fontSize: '0.7em', marginLeft: '1px' }}>mph</span></> : '--'}</span>
              <span className="stat-label">{day.max_gust_mph != null ? `GUSTS ${Math.round(day.max_gust_mph)}` : 'MAX WIND'}</span>
            </div>
          </div>
        </div>
      </div>

      <ForecastPrecipTile stationId={stationId} date={day.date} darkMode={darkMode} onOpen={kind => setModal(kind)} />

      <div className={`summary-card history-card day-tiles-card ${darkMode ? 'dark' : ''}`}>
        <div className="stats-scroll-container">
          <div className="stats-row-horizontal">
            <div className="stat-item-vertical clickable" {...openProps('clouds', daytime ? 'Average sky cover, 8 AM to 6 PM. Tap for the hourly forecast.' : 'Average sky cover. Tap for the hourly forecast.')}>
              <Cloud size={18} className="stat-icon cloud-icon" />
              <span className="stat-value">{clouds != null ? `${Math.round(clouds)}%` : '--'}</span>
              <span className="stat-label">{daytime ? 'CLOUDS 8–6' : 'CLOUDS'}</span>
            </div>
            <div className="stat-item-vertical clickable" {...openProps('humidity', 'Average humidity for the day. Tap for the hourly forecast.')}>
              <Waves size={18} className="stat-icon humidity-icon" />
              <span className="stat-value">{day.humidity_avg_pct != null ? `${Math.round(day.humidity_avg_pct)}%` : '--'}</span>
              <span className="stat-label">HUMIDITY</span>
            </div>
            <div className="stat-item-vertical clickable" {...openProps('dewpoint', 'Average dew point for the day. Tap for the hourly forecast.')}>
              <Thermometer size={18} className="stat-icon dewpoint-icon" />
              <span className="stat-value">{day.dewpoint_avg_f != null ? `${Math.round(day.dewpoint_avg_f)}°` : '--'}</span>
              <span className="stat-label">DEW PT</span>
            </div>
          </div>
        </div>
      </div>
      {modal && forecast && <Suspense fallback={null}>
        {(modal === 'temp' || modal === 'feels') && <HourlyChartModal stationId={stationId} stationName={name} darkMode={darkMode}
          isOpen onClose={close} filterDate={day.date} timezone={forecast.timezone} forecast={forecast} initialFeelsLike={modal === 'feels'} />}
        {modal === 'conditions' && <ConditionSummary24HModal stationId={stationId} stationName={name} darkMode={darkMode}
          isOpen onClose={close} timezone={forecast.timezone} forecast={forecast} />}
        {modal === 'wind' && <WindModal stationId={stationId} stationName={name} darkMode={darkMode}
          isOpen onClose={close} filterDate={day.date} timezone={forecast.timezone} forecast={forecast} />}
        {(modal === 'precip' || modal === 'snow') && <ForecastAmountsModal source={source} kind={modal} detail={forecast} stationName={name}
          darkMode={darkMode} onClose={close} />}
        {modal === 'clouds' && <CloudCoverModal stationId={stationId} stationName={name} darkMode={darkMode}
          isOpen onClose={close} filterDate={day.date} timezone={forecast.timezone} forecast={forecast}
          windowDate={day.date} windowCloudPct={clouds} windowLabel={daytime ? '8 AM to 6 PM' : undefined} />}
        {modal === 'humidity' && <HumidityModal stationId={stationId} stationName={name} darkMode={darkMode}
          isOpen onClose={close} filterDate={day.date} timezone={forecast.timezone} forecast={forecast} />}
        {modal === 'dewpoint' && <DewPointModal stationId={stationId} stationName={name} darkMode={darkMode}
          isOpen onClose={close} filterDate={day.date} timezone={forecast.timezone} forecast={forecast} />}
      </Suspense>}
    </div>
  );
}

// Loads one forecast day for the navigation and renders it.
export default function ForecastDayView({ stationId, date, stationName, source, darkMode }: {
  stationId: string;
  date: string;
  stationName?: string;
  source?: string | null;
  darkMode?: boolean;
}) {
  const [result, setResult] = useState<{ key: string; day?: ForecastDayData; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${stationId}:${date}`;

  useEffect(() => {
    const controller = new AbortController();
    fetchForecastDay(stationId, date, controller.signal)
      .then(day => setResult({ key: `${stationId}:${date}`, day }))
      .catch(err => {
        if (controller.signal.aborted) return;
        setResult({ key: `${stationId}:${date}`, error: err instanceof ForecastUnavailableError ? 'No NWS forecast is available for this day.' : 'Forecast temporarily unavailable.' });
      });
    return () => controller.abort();
  }, [stationId, date, attempt]);

  const current = result?.key === key ? result : null;
  if (!current) return <div className="station-day-placeholder" role="status">Loading forecast…</div>;
  if (current.error || !current.day) {
    return <div className="station-day-placeholder" role="alert">
      <p>{current.error}</p>
      <button type="button" onClick={() => { setResult(null); setAttempt(value => value + 1); }}>Retry</button>
    </div>;
  }
  return <ForecastDayCard source={source} day={current.day} stationId={stationId} stationName={stationName} darkMode={darkMode} />;
}
