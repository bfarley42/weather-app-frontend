import ReportDisclaimer from './ReportDisclaimer';
// src/components/SunshineModal.tsx
/**
 * Modal for displaying hourly sunshine breakdown
 * - Bar chart showing sunshine factor per hour
 * - Nighttime hours shown in gray
 */
import { rowsForStationDate } from '../utils/stationDayRows';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { formatDayLabel } from '../utils/dayTiles';
import { formatSunshineHours, sunshineHeadline } from '../utils/sunshineDisplay';
import type { Daylight, daylightText } from '../utils/daylight';
import LegacySunshineChart from './LegacySunshineChart';
import SunshineChart from './SunshineChart';
import { API_URL } from '../config';
import { fetchHistoricalDay, type HistoricalDay } from '../api/historicalDay';
import { historicalSunshine, type HistoricalSunshine } from '../utils/historicalSunshine';
import { withTotalSky, WINDOW_END_HOUR } from '../utils/skyWindow';
import './SunshineModal.css';
import { FaSun } from "react-icons/fa6";
import { IoMdInformationCircleOutline } from "react-icons/io";


interface HourlyData {
  ts_local: string;
  tmpf: number | null;
  skyc1: string | null;
  wxcodes: string | null;
  precip_in: number | null;
}

interface SunshineModalProps {
  waitNote?: string;
  daylight?: Daylight | null;
  sunText?: ReturnType<typeof daylightText> | null;
  stationId: string;
  stationName: string;
  darkMode?: boolean;
  isOpen: boolean;
  onClose: () => void;
  sunTimes?: {
    sunrise: string | null;
    sunset: string | null;
  } | null;
  filterDate?: string;  // NEW - optional date like "2026-02-08"
  historicalDay?: HistoricalDay;
  // The tile's 8 AM-6 PM window: its station-local date, end hour, values and wording.
  windowDate?: string | null;
  windowEnd?: number;
  windowStats?: { sunshineHours: number | null; sunshinePct: number | null; daylightHours: number | null } | null;
  windowLabel?: string;
}

export default function SunshineModal({
  daylight, sunText, waitNote,
  stationId,
  stationName,
  darkMode = false,
  isOpen,
  onClose,
  sunTimes,
  filterDate,
  historicalDay,
  windowDate,
  windowEnd = WINDOW_END_HOUR,
  windowStats,
  windowLabel,
}: SunshineModalProps) {
  const [hourlyData, setHourlyData] = useState<HourlyData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [historicalEstimate, setHistoricalEstimate] = useState<HistoricalSunshine | null>(null);
  const [historicalContext, setHistoricalContext] = useState<HistoricalDay | null>(null);

  const loadedDay = useRef<string | undefined>(undefined);
  // Only legacy responses need a separate hourly fetch.
  useEffect(() => {
    if (waitNote || daylight || !isOpen || !stationId) return;
    const controller = new AbortController();

    async function fetchData() {
      const requestDay = [stationId, filterDate, windowDate].join('|');
      if (loadedDay.current !== requestDay) setLoading(true);
      setError(null);

      try {
      // Use date-specific endpoint if filterDate provided
      const url = filterDate
        ? `${API_URL}/api/weather/hourly-day?station=${stationId}&date=${filterDate}`
        : `${API_URL}/api/weather/hourly-hours?station=${stationId}&hours=24`;
        
        const response = await fetch(
          url, { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error(`Failed to fetch data: ${response.status}`);
        }

        const data = withTotalSky<HourlyData>(await response.json());
        if (filterDate) {
          const day = historicalDay ?? await fetchHistoricalDay(stationId, filterDate);
          if (day.station_id !== stationId || day.local_date !== filterDate) throw new Error('Sunshine summary does not match the selected station and date');
          const estimate = historicalSunshine(data, day, windowDate ? { windowEnd } : undefined);
          if (!controller.signal.aborted) {
            setHistoricalEstimate(estimate);
            setHistoricalContext(day);
          }
        }
        if (!controller.signal.aborted) {
          loadedDay.current = requestDay;
          setHourlyData(data);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    fetchData();
    return () => controller.abort();
  }, [waitNote, daylight, isOpen, stationId, filterDate, historicalDay, attempt, windowDate, windowEnd]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  // Prevent body scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredData = daylight ? [] : rowsForStationDate(hourlyData, filterDate ?? windowDate);

  // With a window (as the tile), the headline is the tile's value.
  const summary = !daylight && windowStats ? {
    sunshineHours: windowStats.sunshineHours,
    sunshinePct: windowStats.sunshinePct == null ? null : windowStats.sunshinePct.toFixed(1),
    daylightHours: (() => {
      const hours = windowStats.daylightHours ?? historicalEstimate?.coveredDaylightHours ?? null;
      return formatSunshineHours(hours);
    })(),
  } : !daylight && filterDate && historicalEstimate ? {
    sunshineHours: historicalEstimate.estimatedHours,
    sunshinePct: historicalEstimate.estimatedPct == null ? null : historicalEstimate.estimatedPct.toFixed(1),
    daylightHours: formatSunshineHours(historicalEstimate.daylightHours),
  } : { sunshineHours: null, sunshinePct: null, daylightHours: null };

  const headline = sunshineHeadline(daylight ? sunText?.total : windowStats === null ? null : summary.sunshineHours);
  const modalContent = (
    <div 
      className={`sunshine-modal-overlay ${darkMode ? 'dark' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sunshine-modal">
        <button 
          className="sunshine-modal-close"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>

        <div className="sunshine-modal-handle" />

        <div className="sunshine-modal-content">
          {waitNote ? (
            <div className="sunshine-summary daylight-summary" role="status">
              <FaSun className="sunshine-icon" aria-hidden />
              <strong>{waitNote}</strong>
            </div>
          ) : daylight && sunText ? (
            <>
              <div className="sunshine-header">
                <h2 className="sunshine-title">{stationName}</h2>
                <div className="sunshine-subtitle">{filterDate ? formatDayLabel(filterDate) : 'Today'} · Estimated sunshine</div>
              </div>
              <div className="sunshine-summary daylight-summary">
                {sunText.total != null && <div className="sunshine-stat-main">
                  <FaSun className="sunshine-icon" aria-hidden />
                  <span className="sunshine-hours">{headline.value}</span>
                  <span className="sunshine-hours-label">{headline.unit}</span>
                </div>}
                <strong>{sunText.note}</strong>
                {sunText.interval && <small>{sunText.interval}{sunText.cutoff && <> · {sunText.cutoff}</>}</small>}
              </div>
              {daylight.hours.length > 0 && daylight.status !== 'no_daylight' && daylight.status !== 'unavailable' &&
                <SunshineChart day={daylight} historical={!!filterDate} showCutoff={!!sunText.cutoff} />}
            </>
          ) : loading ? (
            <div className="sunshine-modal-loading">
              <div className="loading-spinner" />
              <span>Loading sunshine data...</span>
            </div>
          ) : error ? (
            <div className="sunshine-modal-error">
              <span>⚠️ {error}</span>
              {filterDate && <button onClick={() => setAttempt(value => value + 1)}>Retry</button>}
            </div>
          ) : filteredData.length === 0 ? (
            <div className="sunshine-modal-loading">
              <span>No data available</span>
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="sunshine-header">
                <h2 className="sunshine-title">{stationName}</h2>
                <div className="sunshine-subtitle">
                  {filterDate ? `${formatDayLabel(filterDate)} · Sunshine` : "Today's Sunshine"}
                </div>
              </div>

              {/* Summary Stats */}
              <div className="sunshine-summary">
                <div className="sunshine-stat-main">
                  <FaSun className="sunshine-icon" aria-label="Sunshine" />
                  <span className="sunshine-hours">{headline.value}</span>
                  <span className="sunshine-hours-label">{headline.unit}</span>
                </div>
                <div className="sunshine-stat-secondary">
                  <span className="sunshine-pct">{summary.sunshinePct ?? '--'}%</span>
<span className="sunshine-pct-label">
  {windowStats
    ? `of ${summary.daylightHours} daylight hours, ${windowLabel ?? '8 AM to 6 PM'}`
    : `of ${summary.daylightHours} daylight hours`}
  <button
    type="button"
    className="sunshine-info-btn"
    aria-label="How sunshine is calculated"
  > 
    <span aria-hidden="true"><IoMdInformationCircleOutline /></span>
    <span className="sunshine-tooltip" role="tooltip">
      Estimated from the reported clouds and weather during daylight{windowStats ? ' between 8 AM and 6 PM' : ''}.
      Sunshine isn't measured here, so this is an estimate.
    </span>
  </button>
</span>
                </div>
              </div>

              {filterDate && historicalEstimate && historicalContext && <p className="sunshine-subtitle" role="status">
                {'Sunrise '}{new Intl.DateTimeFormat('en-US', { timeZone: historicalContext.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(historicalContext.sunrise!))}
                {' · Sunset '}{new Intl.DateTimeFormat('en-US', { timeZone: historicalContext.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(historicalContext.sunset!))}
              </p>}


              {/* Chart */}
              <LegacySunshineChart
                data={filteredData}
                darkMode={darkMode}
                sunTimes={sunTimes}
                historicalEstimate={filterDate ? historicalEstimate : null}
                filterDate={filterDate}
                timezone={historicalContext?.timezone}
                windowDate={windowDate}
                windowEnd={windowEnd}
              />

              {/* Legend */}
              <div className="sunshine-legend">
                <div className="legend-item">
                  <div className="legend-color sunshine-color" />
                  <span>Sunshine</span>
                </div>
                <div className="legend-item">
                  <div className="legend-color night-color" />
                  <span>Night</span>
                </div>
              </div>
            </>
          )}
          <ReportDisclaimer />
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
