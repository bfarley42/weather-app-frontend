// src/components/SunshineModal.tsx
/**
 * Modal for displaying hourly sunshine breakdown
 * - Bar chart showing sunshine factor per hour
 * - Divider between yesterday and today
 * - Toggle for 24h vs Today only view
 * - Nighttime hours shown in gray
 */
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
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
  const [showTodayOnly, setShowTodayOnly] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [historicalEstimate, setHistoricalEstimate] = useState<HistoricalSunshine | null>(null);
  const [historicalContext, setHistoricalContext] = useState<HistoricalDay | null>(null);

  // Fetch hourly data when modal opens
  useEffect(() => {
    if (!isOpen || !stationId) return;
    const controller = new AbortController();

    async function fetchData() {
      setLoading(true);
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
        if (!controller.signal.aborted) setHourlyData(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    fetchData();
    return () => controller.abort();
  }, [isOpen, stationId, filterDate, historicalDay, attempt, windowDate, windowEnd]);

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

  // Filter data for today only if toggle is on
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const filteredData = !filterDate && showTodayOnly
    ? hourlyData.filter(h => {
        const hourDate = new Date(h.ts_local);
        hourDate.setHours(0, 0, 0, 0);
        return hourDate.getTime() === today.getTime();
      })
    : hourlyData;

  // Calculate summary stats
  const calculateSummary = (data: HourlyData[]) => {
    if (!data.length || !sunTimes?.sunrise || !sunTimes?.sunset) {
      return { sunshineHours: 0, sunshinePct: 0, daylightHours: 0 };
    }

    const parseTimeToHour = (timeStr: string): number => {
      const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
      if (!match) return 0;
      let hour = parseInt(match[1]);
      const minutes = parseInt(match[2]);
      const period = match[3].toUpperCase();
      if (period === 'PM' && hour !== 12) hour += 12;
      if (period === 'AM' && hour === 12) hour = 0;
      return hour + minutes / 60;
    };

    const sunriseHour = parseTimeToHour(sunTimes.sunrise);
    const sunsetHour = parseTimeToHour(sunTimes.sunset);

    const skyToSunshineFactor = (skyCode: string | null): number => {
      if (!skyCode) return 0.5;
      const code = skyCode.toUpperCase();
      switch (code) {
        case 'CLR':
        case 'SKC': return 1.0;
        case 'FEW': return 0.90;
        case 'SCT': return 0.55;
        case 'BKN': return 0.25;
        case 'OVC':
        case 'VV': return 0.05;
        default: return 0.5;
      }
    };

    const wxToAttenuation = (wxCode: string | null): number => {
      if (!wxCode) return 1.0;
      const wx = wxCode.toLowerCase();
      if (wx.includes('ts')) return 0.0;
      if (wx.includes('+ra')) return 0.05;
      if (wx.includes('ra')) return 0.10;
      if (wx.includes('-ra')) return 0.15;
      if (wx.includes('sn')) return 0.05;
      if (wx.includes('fz')) return 0.05;
      if (wx.includes('dz')) return 0.20;
      if (wx.includes('fg')) return 0.15;
      if (wx.includes('br')) return 0.70;
      if (wx.includes('hz')) return 0.75;
      return 1.0;
    };

    let totalSunshine = 0;
    let daylightObservations = 0;

    data.forEach(hour => {
      const hourDate = new Date(hour.ts_local);
      const hourNum = hourDate.getHours();
      const isDaylight = hourNum >= Math.floor(sunriseHour) && hourNum < Math.ceil(sunsetHour);
      
      if (isDaylight) {
        const sunshineFactor = skyToSunshineFactor(hour.skyc1);
        const attenuation = wxToAttenuation(hour.wxcodes);
        totalSunshine += sunshineFactor * attenuation;
        daylightObservations++;
      }
    });

    const sunshinePct = daylightObservations > 0 
      ? (totalSunshine / daylightObservations) * 100 
      : 0;

    return {
      sunshineHours: Math.round(totalSunshine * 10) / 10,
      sunshinePct: Math.round(sunshinePct),
      daylightHours: Math.round((sunsetHour - sunriseHour) * 10) / 10,
    };
  };

  // With a window (as the tile), the headline is the tile's value.
  const summary = windowStats ? {
    sunshineHours: windowStats.sunshineHours == null ? null : Number(windowStats.sunshineHours.toFixed(1)),
    sunshinePct: windowStats.sunshinePct == null ? null : Math.round(windowStats.sunshinePct),
    daylightHours: (() => {
      const hours = windowStats.daylightHours ?? historicalEstimate?.coveredDaylightHours ?? null;
      return hours == null ? '--' : Number(hours.toFixed(1));
    })(),
  } : filterDate && historicalEstimate ? {
    sunshineHours: historicalEstimate.estimatedHours == null ? null : Number(historicalEstimate.estimatedHours.toFixed(2)),
    sunshinePct: historicalEstimate.estimatedPct == null ? null : Number(historicalEstimate.estimatedPct.toFixed(1)),
    daylightHours: Number(historicalEstimate.daylightHours.toFixed(2)),
  } : calculateSummary(filteredData);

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
          {loading ? (
            <div className="sunshine-modal-loading">
              <div className="loading-spinner" />
              <span>Loading sunshine data...</span>
            </div>
          ) : error ? (
            <div className="sunshine-modal-error">
              <span>⚠️ {error}</span>
              {filterDate && <button onClick={() => setAttempt(value => value + 1)}>Retry</button>}
            </div>
          ) : hourlyData.length === 0 ? (
            <div className="sunshine-modal-loading">
              <span>No data available</span>
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="sunshine-header">
                <h2 className="sunshine-title">{stationName}</h2>
                <div className="sunshine-subtitle">
                  {filterDate ? `${filterDate} (${historicalContext?.timezone}) Estimated Sunshine` : showTodayOnly ? "Today's Sunshine" : 'Last 24 Hours Sunshine'}
                </div>
              </div>

              {/* Summary Stats */}
              <div className="sunshine-summary">
                <div className="sunshine-stat-main">
                  <FaSun className="sunshine-icon" aria-label="Sunshine" />
                  <span className="sunshine-hours">{summary.sunshineHours ?? '--'}</span>
                  <span className="sunshine-hours-label">hrs</span>
                </div>
                <div className="sunshine-stat-secondary">
                  <span className="sunshine-pct">{summary.sunshinePct ?? '--'}%</span>
<span className="sunshine-pct-label">
  {windowStats
    ? `of ${summary.daylightHours} daylight hours with known sky, ${windowLabel ?? '8 AM to 6 PM'}`
    : filterDate && historicalEstimate
    ? `of ${historicalEstimate.coveredDaylightHours.toFixed(2)} hours with known sky cover`
    : `of ${summary.daylightHours} daylight hours`}
  {filterDate && <><br />About estimate </>}
  <button
    type="button"
    className="sunshine-info-btn"
    aria-label="How sunshine is calculated"
  > 
    <span aria-hidden="true"><IoMdInformationCircleOutline /></span>
    <span className="sunshine-tooltip" role="tooltip">
      Sunshine hours and % sunshine are modeled from METAR sky cover (the most-covered
      layer) and weather codes (wx_codes) during daylight{windowStats ? ' between 8 AM and 6 PM (the shaded bars)' : ' (sunrise to sunset)'}. 
      These are estimates and may differ from instrument-measured sunshine duration.
      {filterDate && ' Partial daylight is weighted; unknown sky is excluded. Gray night bars are display markers, not sunshine. This proxy is uncalibrated.'}
    </span>
  </button>
</span>
                </div>
              </div>

              {filterDate && historicalEstimate && historicalContext && <p className="sunshine-subtitle" role="status">
                Astronomical daylight: {historicalEstimate.daylightHours.toFixed(2)} hours.
                {' Sunrise '}{new Intl.DateTimeFormat('en-US', { timeZone: historicalContext.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(historicalContext.sunrise!))}
                {'; sunset '}{new Intl.DateTimeFormat('en-US', { timeZone: historicalContext.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(historicalContext.sunset!))}.
                {' Sky/weather estimate, not measured sunshine. Missing sky is excluded; observation completeness is not guaranteed.'}
              </p>}


              {/* Chart */}
              <SunshineChart
                data={filteredData}
                darkMode={darkMode}
                sunTimes={sunTimes}
                showTodayOnly={showTodayOnly}
                historicalEstimate={filterDate ? historicalEstimate : null}
                filterDate={filterDate}
                timezone={historicalContext?.timezone}
                windowDate={windowDate}
                windowEnd={windowEnd}
              />

              {/* Toggle */}
              <div className="sunshine-toggle-container">
                <button
                  className={`sunshine-toggle-btn ${showTodayOnly ? 'active' : ''}`}
                  onClick={() => setShowTodayOnly(!showTodayOnly)}
                  disabled={!!filterDate}
                >
                  <span className="toggle-label">{filterDate ? 'Selected day' : 'Today Only'}</span>
                  <div className={`toggle-switch ${showTodayOnly ? 'on' : ''}`}>
                    <div className="toggle-knob" />
                  </div>
                </button>
              </div>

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
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
