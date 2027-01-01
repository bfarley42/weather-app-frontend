import { rainSources, reportedTotal } from '../utils/estimates';
import ReportDisclaimer from './ReportDisclaimer';
// src/components/ConditionHistoryModal.tsx
/**
 * Modal showing the "Weather Story of the Day"
 * - Timeline strip showing hourly conditions
 * - Duration bars showing time spent in each condition
 * - Algorithmic narrative describing the day
 * - Notable stats (precip, wind, visibility)
 * 
 * Clicking any hour on the timeline opens MetarModal for that hour's details
 */
import { rowsForStationDate } from '../utils/stationDayRows';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { formatDayLabel } from '../utils/dayTiles';
import { Droplets, Wind, Thermometer } from 'lucide-react';
import MetarModal from './MetarModal';
import { API_URL } from '../config';
import { withTotalSky } from '../utils/skyWindow';
import './ConditionSummary24HModal.css';
import ForecastIssued from './ForecastIssued';
import type { ForecastDetail } from '../utils/forecastRows';
import type { HistoricalDay } from '../api/historicalDay';
import { getWeatherIcon } from '../utils/weatherIcons';
import { conditionStyles, getConditionStyle, timelineConditionColor } from '../utils/conditionPresentation';
import { observationClock } from '../utils/observationClock';
import { parseConditions, conditionTimeline, conditionBreakdown, historicalCondition, conditionPrecipitation, historicalNarrative, forecastNarrative, conditionIsDay } from '../utils/historicalConditions';

// ============================================================================
// Types
// ============================================================================
interface HourlyCondition {
  ts_local: string;
  tmpf: number | null;
  dwpf: number | null;
  skyc1: string | null;
  wxcodes: string | null;
  precip_from?: string | null;
  precip_in: number | null;
  avg_wspd_mph: number | null;
  max_gust_mph: number | null;
  relh_pct: number | null;
  feelslike_f?: number | null;
  vsby_mi?: number | null;
  drct_deg?: number | null;
}

interface ConditionHistoryModalProps {
  stationId: string;
  stationName: string;
  darkMode?: boolean;
  isOpen: boolean;
  onClose: () => void;
  stationDate?: string | null;
  timezone?: string;
  rainSource?: string;
  historicalDay?: HistoricalDay;
  forecast?: ForecastDetail;   // a forecast day: NWS grid hours, no observation details
}

interface ConditionSummary {
  condition: string;
  hours: number;
  percentage: number;
  color: string;
  icon: string;
}

// ============================================================================
// Color & Icon Mapping
// ============================================================================
function getConditionLabel(skyCode: string | null, wxCode: string | null): string {
  // Check weather codes first
  if (wxCode) {
    const wx = wxCode.toLowerCase();
    if (wx.includes('ts')) return 'Thunderstorm';
    if (wx.includes('+ra')) return 'Heavy Rain';
    if (wx.includes('-ra')) return 'Light Rain';
    if (wx.includes('ra')) return 'Rain';
    if (wx.includes('fzra')) return 'Freezing Rain';
    if (wx.includes('+sn')) return 'Heavy Snow';
    if (wx.includes('-sn')) return 'Light Snow';
    if (wx.includes('sn')) return 'Snow';
    if (wx.includes('dz')) return 'Drizzle';
    if (wx.includes('fg')) return 'Fog';
    if (wx.includes('br')) return 'Mist';
    if (wx.includes('hz')) return 'Haze';
  }
  
  if (skyCode) {
    const sky = skyCode.toUpperCase();
    if (sky === 'CLR' || sky === 'SKC') return 'Clear';
    if (sky === 'FEW') return 'Mostly Clear';
    if (sky === 'SCT') return 'Partly Cloudy';
    if (sky === 'BKN') return 'Mostly Cloudy';
    if (sky === 'OVC') return 'Overcast';
  }
  
  return 'Unknown';
}

// ============================================================================
// Narrative Generator (No AI needed!)
// ============================================================================
function generateDayNarrative(hourlyData: HourlyCondition[]): string {
  if (!hourlyData || hourlyData.length === 0) return '';
  
  const parts: string[] = [];
  
  // Helper to get hour from timestamp
  const getHour = (ts: string) => new Date(ts).getHours();
  
  // Helper for temperature description
  const getTempDesc = (temp: number | null): string => {
    if (temp === null) return '';
    if (temp <= 20) return 'frigid';
    if (temp <= 32) return 'cold';
    if (temp <= 45) return 'chilly';
    if (temp <= 55) return 'cool';
    if (temp <= 68) return 'mild';
    if (temp <= 78) return 'warm';
    if (temp <= 88) return 'hot';
    return 'very hot';
  };
  
  // Find morning observation (closest to 7am)
  const morningObs = hourlyData.find(h => getHour(h.ts_local) >= 6 && getHour(h.ts_local) <= 8);
  if (morningObs && morningObs.tmpf !== null) {
    const condition = getConditionLabel(morningObs.skyc1, morningObs.wxcodes).toLowerCase();
    const tempDesc = getTempDesc(morningObs.tmpf);
    parts.push(`The day started ${condition} and ${tempDesc} at ${Math.round(morningObs.tmpf)}°F.`);
  }
  
  // Find condition transitions
  const transitions: { hour: number; from: string; to: string }[] = [];
  for (let i = 1; i < hourlyData.length; i++) {
    const prevCondition = getConditionLabel(hourlyData[i-1].skyc1, hourlyData[i-1].wxcodes);
    const currCondition = getConditionLabel(hourlyData[i].skyc1, hourlyData[i].wxcodes);
    
    if (prevCondition !== currCondition) {
      transitions.push({
        hour: getHour(hourlyData[i].ts_local),
        from: prevCondition,
        to: currCondition
      });
    }
  }
  
  // Describe key transitions (limit to 2-3)
  const keyTransitions = transitions.slice(0, 3);
  keyTransitions.forEach(t => {
    const timeStr = t.hour === 0 ? 'midnight' : 
                    t.hour === 12 ? 'noon' :
                    t.hour < 12 ? `${t.hour}am` : `${t.hour - 12}pm`;
    
    // Describe the change
    if (t.to.includes('Rain') || t.to.includes('Snow') || t.to.includes('Drizzle')) {
      parts.push(`${t.to} began around ${timeStr}.`);
    } else if (t.from.includes('Rain') || t.from.includes('Snow')) {
      parts.push(`Precipitation ended around ${timeStr}, becoming ${t.to.toLowerCase()}.`);
    } else if (t.to === 'Clear' || t.to === 'Mostly Clear') {
      parts.push(`Skies cleared around ${timeStr}.`);
    } else if (t.to.includes('Cloudy') && !t.from.includes('Cloudy')) {
      parts.push(`Clouds moved in around ${timeStr}.`);
    }
  });
  
  // Precipitation total
  const totalPrecip = reportedTotal(hourlyData.map(h => h.precip_in));
  if (totalPrecip != null && totalPrecip >= 0.01) {
    parts.push(`Total precipitation: ${totalPrecip.toFixed(2)} inches.`);
  }
  
  // Notable wind
  const maxGust = Math.max(...hourlyData.map(h => h.max_gust_mph || 0));
  const avgWind = hourlyData.reduce((sum, h) => sum + (h.avg_wspd_mph || 0), 0) / hourlyData.length;
  if (maxGust >= 25) {
    parts.push(`Winds gusted up to ${Math.round(maxGust)} mph.`);
  } else if (avgWind >= 15) {
    parts.push(`It was breezy with winds averaging ${Math.round(avgWind)} mph.`);
  }
  
  // Temperature range
  const temps = hourlyData.map(h => h.tmpf).filter((t): t is number => t !== null);
  if (temps.length > 0) {
    const high = Math.max(...temps);
    const low = Math.min(...temps);
    if (high - low >= 15) {
      parts.push(`Temperatures ranged from ${Math.round(low)}°F to ${Math.round(high)}°F.`);
    }
  }
  
  return parts.join(' ');
}

// ============================================================================
// Duration Summary Calculator
// ============================================================================
function calculateConditionDurations(hourlyData: HourlyCondition[], darkMode: boolean): ConditionSummary[] {
  const conditionCounts: Record<string, { count: number; style: { color: string; colorDark: string; icon: string } }> = {};
  
  hourlyData.forEach(h => {
    const label = getConditionLabel(h.skyc1, h.wxcodes);
    const style = getConditionStyle(h.skyc1, h.wxcodes, darkMode);
    
    if (!conditionCounts[label]) {
      conditionCounts[label] = { count: 0, style };
    }
    conditionCounts[label].count++;
  });
  
  const total = hourlyData.length;
  const summaries: ConditionSummary[] = Object.entries(conditionCounts)
    .map(([condition, data]) => ({
      condition,
      hours: data.count,
      percentage: Math.round((data.count / total) * 100),
      color: darkMode ? data.style.colorDark : data.style.color,
      icon: data.style.icon
    }))
    .sort((a, b) => b.hours - a.hours);
  
  return summaries;
}

// ============================================================================
// Main Component
// ============================================================================
export default function ConditionHistoryModal({
  stationId,
  stationDate,
  stationName,
  darkMode = false,
  isOpen,
  onClose,
  timezone,
  historicalDay, rainSource,
  forecast,
}: ConditionHistoryModalProps) {
  const [hourlyData, setHourlyData] = useState<HourlyCondition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<HourlyCondition | null>(null);
  const [showMetarModal, setShowMetarModal] = useState(false);

  const [attempt, setAttempt] = useState(0);
  const date = historicalDay?.local_date ?? forecast?.date;
  // The day's clock: a past day's, or a forecast day's (sun times from the forecast grid request).
  const zone = historicalDay?.timezone ?? forecast?.timezone ?? timezone ?? 'America/New_York';
  const sunrise = historicalDay ? historicalDay.sunrise : forecast?.sunrise;
  const sunset = historicalDay ? historicalDay.sunset : forecast?.sunset;
  const nestedHistoricalOpen = !!date && showMetarModal;

  // Fetch hourly data
  useEffect(() => {
    if (!isOpen || !stationId) return;

    const controller = new AbortController();
    setSelectedHour(null);
    setShowMetarModal(false);
    async function fetchData() {
      setLoading(true);
      setError(null);

      try {
        if (forecast) {
          setHourlyData(parseConditions(forecast.rows, forecast.date));
          return;
        }
        const response = await fetch(
          date ? `${API_URL}/api/weather/hourly-day?station=${encodeURIComponent(stationId)}&date=${date}` : `${API_URL}/api/weather/hourly-hours?station=${stationId}&hours=24`,
          { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error(`Failed to fetch data: ${response.status}`);
        }

        // Label each hour by total cover (the most-covered layer), as the day's condition does.
        const raw = await response.json();
        const data = Array.isArray(raw) ? withTotalSky(raw) : raw;
        const rows = date ? parseConditions(data, date) : rowsForStationDate<HourlyCondition>(data, stationDate);
        if (!controller.signal.aborted) setHourlyData(rows);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load data');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    fetchData();
    return () => controller.abort();
  }, [isOpen, stationId, date, stationDate, attempt, forecast]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (!date || !showMetarModal)) onClose();
    };
    
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose, showMetarModal, date]);

  // Prevent body scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen, nestedHistoricalOpen]);

  // Handle hour click
  const handleHourClick = (hour: HourlyCondition) => {
    setSelectedHour(hour);
    setShowMetarModal(true);
  };

  if (!isOpen) return null;

  // Calculate stats
  const historicalRows = date ? parseConditions(hourlyData, date) : [];
  const conditionDurations = date ? conditionBreakdown(historicalRows).map(item => {
    const sample = historicalRows.find(row => historicalCondition(row.skyc1, row.wxcodes) === item.condition)!;
    const style = getConditionStyle(sample.skyc1, sample.wxcodes, darkMode);
    return {condition:item.condition,hours:item.count,percentage:item.percentage,color:darkMode?style.colorDark:style.color,icon:style.icon};
  }) : calculateConditionDurations(hourlyData, darkMode);
  const narrative = forecast ? forecastNarrative(historicalRows) : date ? historicalNarrative(historicalRows) : generateDayNarrative(hourlyData);
  const historicalPrecip = conditionPrecipitation(historicalRows);
  const dayClock = { timezone: date ? zone : undefined, calendarDayHours: historicalDay?.coverage.calendar_day_hours };
  const historicalGusts = historicalRows.map(row=>row.max_gust_mph).filter((v):v is number=>v!=null);
  const historicalIsDay = (timestamp: string) => conditionIsDay(timestamp, zone, sunrise, sunset);
  
  // Notable stats
  const totalPrecip = reportedTotal(hourlyData.map(h => h.precip_in));
  const maxGust = Math.max(...hourlyData.map(h => h.max_gust_mph || 0), 0);
  const temps = hourlyData.map(h => h.tmpf).filter((t): t is number => t !== null);
  const highTemp = temps.length > 0 ? Math.max(...temps) : null;
  const lowTemp = temps.length > 0 ? Math.min(...temps) : null;

  // Format hour for display
  const formatHour = (ts: string): string => {
    if (date) return observationClock(ts, zone).time;
    const hour = new Date(ts).getHours();
    if (hour === 0) return '12a';
    if (hour === 12) return '12p';
    return hour < 12 ? `${hour}a` : `${hour - 12}p`;
  };
  // The repeated fall-back hour reads "1:00 AM EDT" / "1:00 AM EST".
  const hourLabel = (hour: { ts_local: string; clockZone?: string }) => formatHour(hour.ts_local) + (hour.clockZone ? ` ${hour.clockZone}` : '');

  const modalContent = (
    <div 
      className={`condition-modal-overlay ${darkMode ? 'dark' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="condition-modal">
        <button 
          className="condition-modal-close"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>

        <div className="condition-modal-handle" />

        <div className="condition-modal-content">
          {loading ? (
            <div className="condition-modal-loading">
              <div className="loading-spinner" />
              <span>Loading weather story...</span>
            </div>
          ) : error ? (
            <div className="condition-modal-error">
              <span>⚠️ {error}</span>
              {date && <button onClick={() => setAttempt(value=>value+1)}>Retry</button>}
            </div>
          ) : hourlyData.length === 0 ? (
            <div className="condition-modal-loading">
              <span>No data available</span>
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="condition-header">
                <h2 className="condition-title">{stationName}</h2>
                <span className="condition-subtitle">{date ? formatDayLabel(date) : 'Today'}</span>
                {historicalDay && <p className="condition-subtitle">{historicalDay.dominant_condition ?? 'Unknown'}</p>}
                {forecast && <ForecastIssued issuedAt={forecast.issuedAt} timezone={forecast.timezone} />}
              </div>

              {/* Timeline Strip */}
              <div className="timeline-section">
                <div className="section-label">HOURLY CONDITIONS</div>
                <div className="timeline-strip">
                  {(date ? conditionTimeline(historicalRows, date, dayClock) : hourlyData).map((hour, idx) => {
                    if ('missing' in hour) return <div key={`missing-${hour.slot}`} className="timeline-hour" aria-disabled="true" title={`${hourLabel(hour)}: Missing observation`}><div className="timeline-bar" /><span className="timeline-icon">--</span><span className="timeline-label">{hourLabel(hour)}</span></div>;
                    const style = date && historicalCondition(hour.skyc1,hour.wxcodes)==='Unknown' ? conditionStyles.unknown : getConditionStyle(hour.skyc1, hour.wxcodes, darkMode);
                    return (
                      <div
                        key={idx}
                        className="timeline-hour"
                        onClick={forecast ? undefined : () => handleHourClick(hour)}
                        title={`${hourLabel(hour)}: ${date ? historicalCondition(hour.skyc1, hour.wxcodes) : getConditionLabel(hour.skyc1, hour.wxcodes)}`}
                      >
                        <div 
                          className="timeline-bar"
                          style={{ backgroundColor: date ? timelineConditionColor(historicalCondition(hour.skyc1, hour.wxcodes), darkMode ? style.colorDark : style.color, darkMode, historicalIsDay(hour.ts_local)) : darkMode ? style.colorDark : style.color }}
                        />
                        <span className="timeline-icon">{date ? historicalCondition(hour.skyc1, hour.wxcodes) === 'Unknown' ? '?' : getWeatherIcon(hour.skyc1, hour.wxcodes, 20, historicalIsDay(hour.ts_local) ?? true, "timeline-weather-icon") : style.icon}</span>
                        {(idx % 3 === 0 || ('clockZone' in hour && hour.clockZone)) && (
                          <span className="timeline-label">{hourLabel(hour)}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="timeline-hint">{forecast ? 'Scroll for more hours' : date ? 'Scroll for more hours; tap an observation for details' : 'Tap any hour for details'}</div>
              </div>

              {/* Duration Bars */}
              <div className="duration-section">
                <div className="section-label">CONDITION BREAKDOWN</div>
                <div className="duration-bars">
                  {conditionDurations.map((cd, idx) => (
                    <div key={idx} className="duration-row">
                      <div className="duration-info">
                        <span className="duration-icon">{date ? (()=>{const row=historicalRows.find(row=>historicalCondition(row.skyc1,row.wxcodes)===cd.condition)!;return getWeatherIcon(row.skyc1,row.wxcodes,20,historicalIsDay(row.ts_local) ?? true, "timeline-weather-icon");})() : cd.icon}</span>
                        <span className="duration-condition">{cd.condition}</span>
                      </div>
                      <div className="duration-bar-container">
                        <div 
                          className="duration-bar-fill"
                          style={{ 
                            width: `${cd.percentage}%`,
                            backgroundColor: cd.color
                          }}
                        />
                      </div>
                      <div className="duration-stats">
                        <span className="duration-hours">{cd.hours} {date && !forecast ? cd.hours === 1 ? 'observation' : 'observations' : cd.hours === 1 ? 'hr' : 'hrs'}</span>
                        <span className="duration-pct">{cd.percentage}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Narrative */}
              <div className="narrative-section">
                <div className="section-label">{forecast ? 'THE DAY AHEAD' : 'THE DAY IN BRIEF'}</div>
                <p className="narrative-text">{narrative}</p>
              </div>

              {/* Notable Stats */}
              <div className="stats-section">
                <div className="section-label">NOTABLE STATS</div>
                <div className="stats-grid">
                  <div className="stat-card">
                    <Thermometer size={18} className="stat-icon temp-icon" />
                    <div className="stat-values">
                      <span className="stat-high">{highTemp !== null ? `${Math.round(highTemp)}°` : '--'}</span>
                      <span className="stat-separator">/</span>
                      <span className="stat-low">{lowTemp !== null ? `${Math.round(lowTemp)}°` : '--'}</span>
                    </div>
                    <span className="stat-label">Hourly High / Low</span>
                  </div>
                  
                  <div className="stat-card">
                    <Droplets size={18} className="stat-icon precip-icon" />
                    <span className="stat-value">{date ? historicalPrecip.amount == null ? '--' : historicalPrecip.trace && historicalPrecip.amount === 0 ? 'Trace' : historicalPrecip.amount.toFixed(2) + '"' + (historicalPrecip.trace ? ' + Trace' : '') : totalPrecip == null ? '—' : totalPrecip.toFixed(2) + '"'}</span>
                    {rainSources(hourlyData, rainSource) && <small className="reading-reason">{rainSources(hourlyData, rainSource)}</small>}
                    <span className="stat-label">{forecast ? 'EXPECTED' : date ? 'OBSERVED HOURLY SUM' : 'PRECIP'}</span>
                  </div>
                  
                  <div className="stat-card">
                    <Wind size={18} className="stat-icon wind-icon" />
                    <span className="stat-value">{date ? historicalGusts.length ? Math.round(Math.max(...historicalGusts)) : '--' : maxGust > 0 ? `${Math.round(maxGust)}` : '--'}</span>
                    <span className="stat-label">MAX GUST</span>
                  </div>
                </div>
              </div>
            </>
          )}
          <ReportDisclaimer />
        </div>
      </div>

      {/* MetarModal for selected hour */}
      {selectedHour && (
        <MetarModal
          stationId={stationId}
          stationName={stationName}
          darkMode={darkMode}
          isOpen={showMetarModal}
          onClose={() => {
            setShowMetarModal(false);
            setSelectedHour(null);
          }}
          isDay={date ? historicalIsDay(selectedHour.ts_local) ?? true : true}
          timezone={date ? zone : undefined}
          conditionLabel={date ? historicalCondition(selectedHour.skyc1, selectedHour.wxcodes) : undefined}
          initialData={{
            station_id: stationId,
            observed_at: selectedHour.ts_local,
            metar_raw: null,
            temp_f: selectedHour.tmpf,
            dewpoint_f: selectedHour.dwpf,
            humidity_pct: selectedHour.relh_pct,
            pressure_in: null,
            pressure_trend: null,
            wind_speed_mph: selectedHour.avg_wspd_mph,
            wind_gust_mph: selectedHour.max_gust_mph,
            wind_direction_deg: date ? selectedHour.drct_deg ?? null : null,
            sky_code: selectedHour.skyc1,
            wx_code: selectedHour.wxcodes,
            visibility_mi: selectedHour.vsby_mi ?? null,
            precip_in: selectedHour.precip_in,
          }}
        />
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
}
