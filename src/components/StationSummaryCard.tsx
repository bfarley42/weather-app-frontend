// src/components/StationSummaryCard.tsx
/**
 * Apple Weather-inspired summary cards showing current conditions
 * and 24-hour historical overview for a weather station.
 * 
 * Card 1: Current conditions (temp + icon)
 * Card 2: Last 24 hours (temp band + 5 stats)
 */
import { getWeatherIcon, getHistoricalConditionIcon } from '../utils/weatherIcons';
import { parseDaytimeCondition, daytimeSecondary } from '../utils/daytimeCondition';
import { windowPhrase } from '../utils/skyWindow';
import ForecastCard from './ForecastCard';
import TemperatureBand from './TemperatureBand';
import ForecastDayView from './ForecastDayCard';
import { fetchLatestObservation, getDailyForecast, getForecastDaytime } from '../api/forecast';
import { heroWind, type LatestObservation } from '../utils/forecast';
import { estimateNow, heroFooter, isUsableLiveObservation } from '../utils/currentEstimate';
import { formatStationClock, metarObservedAt } from '../utils/metarTime';
import StationDayNavigation from './StationDayNavigation';
import { temperatureLabels } from '../utils/locationResolution';
import type { HistoricalDay } from '../api/historicalDay';
import { fetchHistoricalMoisture } from '../api/historicalMoisture';
import { moistureStatistics, type HourlyMoisture } from '../utils/historicalMoisture';
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';

import { 
  Droplets, 
  Wind, 
  CloudRain,
  Snowflake,
  Waves,
} from 'lucide-react';

import { 
  FaThermometerHalf, 
  // FaArrowUp,
  // FaArrowDown
} from 'react-icons/fa';
import { Sun, Cloud, /* ...other icons you already have */ } from 'lucide-react';
// import { IoSpeedometerOutline } from 'react-icons/io5';
import { API_URL } from '../config';
import { afterPaint, skyFlag } from '../sky/flag';
import type { ScrubSample } from '../sky/SkyLayer';
import { FeelsLikeMeter } from './FeelsLike';
import SnowfallTile from './SnowfallTile';
import ForecastPrecipTile from './ForecastPrecipTile';
import { fetchSnowfall } from '../api/snowfall';
import { addDays, hasSnowfall, hasSnowToShow, localDate, type SnowfallResponse } from '../utils/snowfall';
import type { HourKind } from '../sky/scene';
// The animated sky (default; ?sky=0 turns it off) loads after the cards have painted.
const SkyLayer = lazy(() => import('../sky/SkyLayer'));
// Detail modals (and their charts) load on first open, keeping them out of the Today bundle.
const HourlyChartModal = lazy(() => import('./HourlyChartModal'));
const ConditionHistoryModal = lazy(() => import('./ConditionHistoryModal'));
const ConditionSummary24HModal = lazy(() => import('./ConditionSummary24HModal'));
const SunshineModal = lazy(() => import('./SunshineModal'));
const CloudCoverModal = lazy(() => import('./CloudCoverModal'));
const HourlyPrecipModal = lazy(() => import('./HourlyPrecipModal'));
const MetarModal = lazy(() => import('./MetarModal'));
const WindModal = lazy(() => import('./WindModal'));
const HumidityModal = lazy(() => import('./HumidityModal'));
const DewPointModal = lazy(() => import('./DewPointModal'));
const DailySummaryModal = lazy(() => import('./DailySummaryModal'));
const SnowfallModal = lazy(() => import('./SnowfallModal'));
import './StationSummaryCard.css';
// import { PiThermometerColdFill, PiThermometerHotFill, PiThermometerFill  } from "react-icons/pi";
import { LuTrendingUp, LuTrendingDown } from 'react-icons/lu';
import { WiThermometer, WiRaindrop } from 'react-icons/wi';
// ============================================================================
// Types
// ============================================================================

interface CurrentConditions {
  temp_f: number | null;
  feels_like_f: number | null;
  humidity_pct: number | null;
  wind_mph: number | null;
  wind_gust_mph: number | null;
  condition: string | null;
  sky_code: string | null;
  wx_code: string | null;
  observed_at: string | null;
  hours_ago: number | null;
  pressure_in?: number | null;
  pressure_trend?: string | null;
  wind_direction_deg?: number | null;
  dewpoint_f?: number | null;        // ADD if not already there
  // ADD these two for METAR modal:
  metar_raw?: string | null;
  visibility_mi?: number | null;
}

interface Last24hStats {
  high_f: number | null;
  low_f: number | null;
  avg_temp_f: number | null;
  precip_in: number | null;
  avg_humidity_pct: number | null;
  avg_wind_mph: number | null;
  max_gust_mph: number | null;
  dominant_condition: string | null;
  condition_hours: number | null;
  observation_count: number;
  avg_dewpoint_f: number | null;
  daytime_condition?: unknown;  // Latest 8 AM-6 PM window: today's so far, else yesterday's
  condition_date?: string | null;  // Station-local date of that window

}

interface SunshineStats {
  sunshineHours: number;
  sunshinePct: number;
  cloudCoverPct: number;
  daylightHours: number;
}

interface HourlyDataPoint {
  hour: string;
  ts_local: string | null;  // NEW
  temp_f: number | null;
  sky_code: string | null;
  wx_code: string | null;
  dewpoint_f: number | null;  // NEW
  humidity_pct: number | null;  // NEW
  wind_speed_mph: number | null;  // NEW
  wind_gust_mph: number | null;  // NEW
  wind_direction_deg: number | null;  // NEW
  visibility_mi: number | null;  // NEW
  pressure_in: number | null;  // NEW
  precip_in: number | null;  // NEW
  metar_raw: string | null;  // NEW
}

interface Comparison {
  temp_diff_f: number | null;
  precip_diff_in: number | null;
  label: string;
}

interface StationSummary {
  measurement_period?: 'current_and_rolling';
  rolling_window_hours?: number;
  station_id: string;
  station_name: string | null;
  timezone: string | null;
  current: CurrentConditions;
  last_24h: Last24hStats;
  hourly_history: HourlyDataPoint[];  // <-- ADD THIS
  vs_yesterday: Comparison | null;
  vs_normal: Comparison | null;
  data_freshness_minutes: number | null;
  generated_at: string;
  sun_times: SunTimes | null;
  daily_history?: DailyHistoryPoint[];  // Optional with ?
  normal_snow_7day?: number | null;
  local_date?: string;       // Station-local today
  today_daytime?: unknown;   // Today's 8 AM-6 PM condition and window cloud/sunshine so far
}

interface StationSummaryCardProps {
  stationId: string;
  stationName?: string;
  darkMode?: boolean;
  historicalDay?: HistoricalDay;
  historicalStationId?: string;
  publishedStationId?: string;
  locationCalendarView?: boolean;
}

interface SunTimes {
  sunrise: string | null;
  sunset: string | null;
  is_day: boolean;
}

interface DailyHistoryPoint {
  date: string;
  day_label: string;
  high_f: number | null;
  low_f: number | null;
  normal_high_f: number | null;
  normal_low_f: number | null;
  avg_temp_f: number | null;
  temp_diff_f: number | null;
  dominant_condition: string | null;
  precip_in: number | null;
  snow_in: number | null;  // <-- ADD THIS
  sky_code: string | null;
  wx_code?: string | null;
  daytime_condition?: unknown;   // 8 AM-6 PM condition (Today: so far)
}

// ============================================================================
// Daily Temperature Bar Component (Ghost Bar with Normal comparison)
// ============================================================================

interface TempBarProps {
  low: number | null;
  high: number | null;
  normalLow: number | null;
  normalHigh: number | null;
  currentTemp: number | null | undefined;  // Only for "Today" row
  globalMin: number;
  globalMax: number;
}

interface DailyRecords {
  record_high_f: number | null;
  record_high_year: number | null;
  record_low_f: number | null;
  record_low_year: number | null;
  record_precip_in: number | null;
  record_precip_year: number | null;
  record_snow_in: number | null;
  record_snow_year: number | null;
}

interface MonthlyRecords {
  record_high_f: number | null;
  record_high_year: number | null;
  record_low_f: number | null;
  record_low_year: number | null;
  record_precip_in: number | null;
  record_precip_year: number | null;
  record_snow_in: number | null;
  record_snow_year: number | null;
  record_monthly_total_prcp_in: number | null;
  record_monthly_total_prcp_year: number | null;
  record_monthly_total_snow_in: number | null;
  record_monthly_total_snow_year: number | null;
}

interface StationRecords {
  station_id: string;
  date_label: string;
  month_label: string;
  daily: DailyRecords;
  monthly: MonthlyRecords;
}


function DailyTempBar({ low, high, normalLow, normalHigh, currentTemp, globalMin, globalMax }: TempBarProps) {
  if (low === null || high === null) {
    return <div className="temp-bar-empty">--</div>;
  }
  
  const totalRange = globalMax - globalMin;
  
  // Calculate positions as percentages
  const getPosition = (temp: number) => ((temp - globalMin) / totalRange) * 100;
  
  const actualLeft = getPosition(low);
  const actualWidth = getPosition(high) - actualLeft;
  
  // Normal range (for whisker marks)
  const normalLowPos = normalLow !== null ? getPosition(normalLow) : null;
  const normalHighPos = normalHigh !== null ? getPosition(normalHigh) : null;
  
  // Current temp marker position
  const currentPos = (currentTemp !== null && currentTemp !== undefined) ? getPosition(currentTemp) : null;
  
  // Gradient color based on temps
  const getGradientColors = () => {
    const getTempColor = (temp: number): string => {
      const t = Math.max(0, Math.min(100, temp));
      const pct = (t - 10) / 80;
      
      const colors = [
        // { pct: 0.00, r: 49,  g: 34,  b: 221 },
        // { pct: 0.25, r: 59,  g: 130, b: 246 },
        { pct: 0.2, r: 6,   g: 164, b: 212 },
        { pct: .8, r: 6,   g: 212, b: 150 },
        // { pct: 0.50, r: 34,  g: 197, b: 94  },
        // { pct: 0.65, r: 234, g: 179, b: 8   },
        // { pct: 0.80, r: 249, g: 115, b: 22  },
        // { pct: 1.00, r: 214, g: 41,  b: 42  },
      ];
      
      let lower = colors[0];
      let upper = colors[colors.length - 1];
      
      for (let i = 0; i < colors.length - 1; i++) {
        if (pct >= colors[i].pct && pct <= colors[i + 1].pct) {
          lower = colors[i];
          upper = colors[i + 1];
          break;
        }
      }
      
      const range = upper.pct - lower.pct;
      const rangePct = range === 0 ? 0 : (pct - lower.pct) / range;
      
      const r = Math.round(lower.r + (upper.r - lower.r) * rangePct);
      const g = Math.round(lower.g + (upper.g - lower.g) * rangePct);
      const b = Math.round(lower.b + (upper.b - lower.b) * rangePct);
      // return 'rgba(6, 164, 212, 0.75)' ;
      return `rgb(${r}, ${g}, ${b})`;
    };
    
    return `linear-gradient(90deg, ${getTempColor(low)} 0%, ${getTempColor(high)} 100%)`;
  };
  
  return (
    <div className="daily-temp-bar-container">
      {/* Low temp label */}
      <span className="daily-temp-label daily-temp-low">{Math.round(low)}°</span>
      
      {/* Bar track */}
      <div className="daily-temp-track">
        {/* Normal range whiskers */}
        {normalLowPos !== null && (
          <div className="normal-whisker normal-whisker-low" style={{ left: `${normalLowPos}%` }} />
        )}
        {normalHighPos !== null && (
          <div className="normal-whisker normal-whisker-high" style={{ left: `${normalHighPos}%` }} />
        )}
        
        {/* Actual temperature bar */}
        <div 
          className="daily-temp-bar-actual"
          style={{
            left: `${actualLeft}%`,
            width: `${actualWidth}%`,
            background: getGradientColors()
          }}
        />
        
        {/* Current temp marker (only for Today) */}
        {currentPos !== null && (
          <div className="current-temp-marker" style={{ left: `${currentPos}%` }} />
        )}
      </div>
      
      {/* High temp label */}
      <span className="daily-temp-label daily-temp-high">{Math.round(high)}°</span>
    </div>
  );
}

function calculateSunshineStats(
  hourlyHistory: HourlyDataPoint[],
  sunTimes: SunTimes | null
): SunshineStats | null {

  if (!hourlyHistory || hourlyHistory.length === 0 || !sunTimes?.sunrise || !sunTimes?.sunset) {
    
    return null;
  }

  // Parse sunrise/sunset times to get hour values
  const parseTimeToHour = (timeStr: string): number => {
    // Expects format like "7:15 AM" or "5:30 PM"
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
  const daylightHours = sunsetHour - sunriseHour;

 
  // Sky code to cloud cover percentage
  const skyToCloudPct = (skyCode: string | null): number => {
    if (!skyCode) return 50; // Unknown - assume 50%
    const code = skyCode.toUpperCase();
    switch (code) {
      case 'CLR':
      case 'SKC': return 0;
      case 'FEW': return 18;
      case 'SCT': return 44;
      case 'BKN': return 75;
      case 'OVC': return 100;
      default: return 50;
    }
  };

  // Sky code to sunshine factor (inverse of cloud cover, but not linear)
  const skyToSunshineFactor = (skyCode: string | null): number => {
    if (!skyCode) return 0.5;
    const code = skyCode.toUpperCase();
    switch (code) {
      case 'CLR':
      case 'SKC': return 1.0;
      case 'FEW': return 0.90;
      case 'SCT': return 0.55;
      case 'BKN': return 0.25;
      case 'OVC': return 0.05;
      default: return 0.5;
    }
  };

  // Precipitation/visibility attenuation factor
  const wxToAttenuation = (wxCode: string | null): number => {
    if (!wxCode) return 1.0;
    const wx = wxCode.toLowerCase();
    if (wx.includes('ts')) return 0.0;   // Thunderstorm
    if (wx.includes('+ra')) return 0.05; // Heavy rain
    if (wx.includes('ra')) return 0.10;  // Rain
    if (wx.includes('-ra')) return 0.15; // Light rain
    if (wx.includes('sn')) return 0.05;  // Snow
    if (wx.includes('fz')) return 0.05;  // Freezing precip
    if (wx.includes('dz')) return 0.20;  // Drizzle
    if (wx.includes('fg')) return 0.15;  // Fog
    if (wx.includes('br')) return 0.70;  // Mist
    if (wx.includes('hz')) return 0.75;  // Haze
    return 1.0;
  };

// Parse hour string to numeric hour (e.g., "6am" -> 6, "1 PM" -> 13, "2pm" -> 14)
const parseHourLabel = (hourStr: string): number => {
  const match = hourStr.match(/(\d+)\s*(AM|PM|am|pm)/i);
  if (!match) {
    
    return -1;
  }
  let hour = parseInt(match[1]);
  const period = match[2].toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour;
};

  let totalSunshine = 0;
  let totalCloudCover = 0;
  let daylightObservations = 0;
  

  hourlyHistory.forEach(hour => {
    const hourNum = parseHourLabel(hour.hour);
    if (hourNum < 0) return;

    // Only count daylight hours for sunshine
    const isDaylight = hourNum >= Math.floor(sunriseHour) && hourNum < Math.ceil(sunsetHour);

    if (isDaylight) {
      const sunshineFactor = skyToSunshineFactor(hour.sky_code);
      const attenuation = wxToAttenuation(hour.wx_code);
      totalSunshine += sunshineFactor * attenuation;
      daylightObservations++;
    }

    // Cloud cover counts all hours
    totalCloudCover += skyToCloudPct(hour.sky_code);
  });

  const avgCloudCover = hourlyHistory.length > 0 
    ? totalCloudCover / hourlyHistory.length 
    : 0;

const sunshinePct = daylightObservations > 0 
  ? (totalSunshine / daylightObservations) * 100 
  : 0;

  return {
    sunshineHours: Math.round(totalSunshine * 10) / 10, // Round to 1 decimal
    sunshinePct: Math.round(sunshinePct),
    cloudCoverPct: Math.round(avgCloudCover),
    daylightHours: Math.round(daylightHours * 10) / 10,
  };
}
// ============================================================================
// Unified Weather Icon Function
// ============================================================================


function getWindDirection(degrees: number): string {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 
                      'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(degrees / 22.5) % 16;
  return directions[index];
}

// ============================================================================
// Format timestamp to readable time
// ============================================================================

function formatObservedTime(isoString: string | null, hoursAgo: number | null): string {
  // Try to parse the ISO string for actual time
  if (hoursAgo !== null) {hoursAgo -= 53/60}  //most temps are recorded at 53 after hour
  if (isoString) {
    try {
      const date = new Date(isoString);
      if (!isNaN(date.getTime())) {
        return date.toLocaleTimeString('en-US', { 
          hour: 'numeric', 
          minute: '2-digit',
          hour12: true 
        });
      }
    } catch {
      // Fall through
    }
  }
  
  // Fallback to hours ago if no valid timestamp
  if (hoursAgo !== null) {
    if (hoursAgo < 1) {
      const mins = Math.round(hoursAgo * 60);
      return mins <= 1 ? 'just now' : `${mins} min ago`;
    } else if (hoursAgo < 24) {
      const hrs = Math.round(hoursAgo);
      const hrs2 = Math.round(hoursAgo*2)/2; //round to .5
      return hrs === 1 ? '1 hr ago' : `${hrs2} hrs ago`;
    }
  }
  
  return 'recently';
}

function isHourDaytime(hourStr: string, sunrise: string | null, sunset: string | null): boolean {
  if (!sunrise || !sunset) return true; // Default to day if no sun data
  
  // Parse time string to hour (handles both "10 PM" and "7:23 AM")
  const parseHour = (str: string): number => {
    // Match formats: "10 PM", "7:23 AM", "12:00 PM"
    const match = str.match(/(\d+)(?::\d+)?\s*(AM|PM)/i);
    if (!match) return 12;
    let hour = parseInt(match[1]);
    const isPM = match[2].toUpperCase() === 'PM';
    if (isPM && hour !== 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
    return hour;
  };
  
  const hour = parseHour(hourStr);
  const sunriseHour = parseHour(sunrise);
  const sunsetHour = parseHour(sunset);
  
  
  return hour >= sunriseHour && hour < sunsetHour;
}

// ============================================================================
// Main Component
// ============================================================================

export default function StationSummaryCard({ 
  stationId, 
  stationName,
  darkMode = false,
  historicalDay,
  historicalStationId,
  publishedStationId,
  locationCalendarView = false,
}: StationSummaryCardProps) {
  const [liveSummary, setSummary] = useState<StationSummary | null>(null);
  const [moistureRows, setMoistureRows] = useState<HourlyMoisture[]>([]);
  const [moistureError, setMoistureError] = useState<string | null>(null);
  const receiveMoisture = useCallback((rows: HourlyMoisture[]) => {
    setMoistureRows(rows);
    setMoistureError(null);
  }, []);
  useEffect(() => {
    if (!historicalDay) return;
    const controller = new AbortController();
    setMoistureRows([]);
    setMoistureError(null);
    fetchHistoricalMoisture(stationId, historicalDay.local_date, controller.signal).then(rows => {
      if (!controller.signal.aborted) receiveMoisture(rows);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setMoistureError(reason instanceof Error ? reason.message : 'Unable to load humidity and dew point');
    });
    return () => controller.abort();
  }, [stationId, historicalDay?.local_date, historicalDay, receiveMoisture]);
  const summary: StationSummary | null = historicalDay ? {
    station_id: historicalDay.station_id, station_name: historicalDay.station_name,
    timezone: historicalDay.timezone,
    current: {
      temp_f: null, feels_like_f: null, humidity_pct: null, wind_mph: null,
      wind_gust_mph: null, condition: null, sky_code: null, wx_code: null,
      observed_at: null, hours_ago: null,
    },
    last_24h: {
      high_f: historicalDay.high_f, low_f: historicalDay.low_f, avg_temp_f: null,
      precip_in: historicalDay.precip_in, avg_wind_mph: historicalDay.avg_wind_mph,
      avg_humidity_pct: moistureStatistics(moistureRows, 'relh_pct').average, max_gust_mph: null, dominant_condition: null,
      condition_hours: null, observation_count: historicalDay.coverage.hourly_observation_count,
      avg_dewpoint_f: moistureStatistics(moistureRows, 'dwpf').average,
    },
    hourly_history: [], vs_yesterday: null, vs_normal: null,
    data_freshness_minutes: null, generated_at: '', sun_times: null,
  } : liveSummary;
  const [loading, setLoading] = useState(!historicalDay);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<StationRecords | null>(null);
  const [showSnowRecords, setShowSnowRecords] = useState(false);
  const hourlyScrollRef = useRef<HTMLDivElement>(null);
  const [showHourlyChart, setShowHourlyChart] = useState(false);
  const [todayHero, setTodayHero] = useState(false);
  const [initialFeelsLike, setInitialFeelsLike] = useState(false);
  const [showConditionHistory, setShowConditionHistory] = useState(false);
  const [showMetarModal, setShowMetarModal] = useState(false);
  const [showPrecipModal, setShowPrecipModal] = useState(false);
  const [showConditionSummary24H, setShowConditionSummary24H] = useState(false);
  // Clouds and sunshine tiles cover 8 AM-6 PM from total cover (Today: so far). Before
  // Today's window has any sky reports they fall back to the rolling 24 hours.
  const pastDaytime = historicalDay ? parseDaytimeCondition(historicalDay.daytime_condition) : null;
  const todayDaytime = historicalDay ? null : parseDaytimeCondition(summary?.today_daytime);
  // Today: the latest window, as the 24-hour condition uses (yesterday's before today's has sky).
  const latestDaytime = historicalDay ? null : parseDaytimeCondition(summary?.last_24h?.daytime_condition);
  const todayTileDaytime = latestDaytime?.cloud_cover_pct != null ? latestDaytime
    : todayDaytime?.cloud_cover_pct != null ? todayDaytime : null;
  const windowTiles = !!historicalDay || todayTileDaytime != null;
  const tileDaytime = historicalDay ? pastDaytime : todayTileDaytime;
  const tileDate = historicalDay ? historicalDay.local_date
    : (todayTileDaytime === latestDaytime ? summary?.last_24h?.condition_date : summary?.local_date) ?? null;
  const tileIsYesterday = !historicalDay && !!tileDate && !!summary?.local_date && tileDate !== summary.local_date;
  const tileWindowEnd = tileDaytime?.window_end_hour ?? 18;
  const tileWindowLabel = windowPhrase(tileWindowEnd, !!tileDaytime?.partial, tileIsYesterday);
  const sunshineStats = historicalDay ? {
    sunshineHours: historicalDay.estimated_sunshine_hours,
    sunshinePct: historicalDay.estimated_sunshine_pct,
    cloudCoverPct: historicalDay.cloud_cover_pct,
  } : windowTiles && todayTileDaytime ? {
    sunshineHours: todayTileDaytime.sunshine_hours,
    sunshinePct: todayTileDaytime.sunshine_pct,
    cloudCoverPct: todayTileDaytime.cloud_cover_pct,
  } : summary?.hourly_history && summary?.sun_times
      ? calculateSunshineStats(summary.hourly_history, summary.sun_times)
      : null;
  const [showSunshineModal, setShowSunshineModal] = useState(false);
  const [showCloudCoverModal, setShowCloudCoverModal] = useState(false);
  const [showWindModal, setShowWindModal] = useState(false);
  const [showHumidityModal, setShowHumidityModal] = useState(false);
  const [showDewPointModal, setShowDewPointModal] = useState(false);
  const [metarModalData, setMetarModalData] = useState<any>(null);
  const [metarModalIsDay, setMetarModalIsDay] = useState<boolean>(true);
  const [showDailySummary, setShowDailySummary] = useState(false);
  const [selectedDay, setSelectedDay] = useState<DailyHistoryPoint | null>(null);

  // After the data loads, scroll to the right
useEffect(() => {
  if (hourlyScrollRef.current && summary?.hourly_history.length) {
    hourlyScrollRef.current.scrollLeft = hourlyScrollRef.current.scrollWidth;
  }
}, [summary?.hourly_history]);
  
useEffect(() => {
  if (historicalDay || !stationId) return;
  let active = true;

  // Start everything the Today view needs at once. The card renders as soon as the
  // summary arrives; records fill in when they land. The forecast strip and its
  // daytime icons reuse these shared cached requests when they mount.
  getDailyForecast(stationId).catch(() => {});
  getForecastDaytime(stationId).catch(() => {});

  const loadRecords = () => fetch(`${API_URL}/api/stations/${stationId}/records`)
    .then(async response => {
      if (!response.ok) throw new Error(`Failed to load records: ${response.status}`);
      const data = await response.json();
      if (active) setRecords(data);
    })
    .catch(err => {
      if (active) setRecords(null);
      console.error(err);
    });

  async function fetchSummary(initial: boolean) {
    // A refresh keeps showing the current card instead of the loading state.
    if (initial) {
      setLoading(true);
      setRecords(null);
    }
    setError(null);
    const recordsDone = loadRecords();
    try {
      const response = await fetch(`${API_URL}/api/stations/${stationId}/current-summary`);
      if (!response.ok) {
        throw new Error(`Failed to fetch summary: ${response.status}`);
      }
      const data = await response.json();
      if (active) setSummary(data);
    } catch (err) {
      if (active) setError(err instanceof Error ? err.message : 'Failed to load summary');
    } finally {
      if (active) setLoading(false);
    }
    await recordsDone;
  }

  fetchSummary(true);

  // Refresh every 5 minutes
  const interval = setInterval(() => fetchSummary(false), 5 * 60 * 1000);
  return () => { active = false; clearInterval(interval); };
}, [stationId, historicalDay]);

  // Sky on: mount the sky once the card has painted; past days scrub the hero temperature.
  const sky = skyFlag();
  const [skyReady, setSkyReady] = useState(false);
  const [scrub, setScrub] = useState<ScrubSample | null>(null);
  // Scrubber hour line -> the METAR modal for that observed hour (hourly-day row).
  const openSkyHour = useCallback((row: Record<string, unknown>, isDay: boolean) => {
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const str = (v: unknown) => (typeof v === 'string' ? v : null);
    const metar = str(row.metar);
    // The hour bucket's local time with the METAR's own minutes (13:00 bucket, 1853Z -> 1:53 PM).
    const issued = metar?.match(/\b\d{2}(\d{2})(\d{2})Z\b/);
    const local = str(row.ts_local);
    const observedAt = local && issued && str(row.ts_utc)?.slice(11, 13) === issued[1]
      ? `${local.slice(0, 14)}${issued[2]}:00` : local;
    const altimeter = metar?.split(' RMK')[0].match(/\bA(\d{4})\b/);
    setMetarModalData({
      station_id: stationId,
      observed_at: observedAt,
      metar_raw: metar,
      temp_f: num(row.tmpf),
      dewpoint_f: num(row.dwpf),
      humidity_pct: num(row.relh_pct),
      pressure_in: altimeter ? Number(altimeter[1]) / 100 : null,
      pressure_trend: null,
      wind_speed_mph: num(row.avg_wspd_mph),
      wind_gust_mph: num(row.max_gust_mph),
      wind_direction_deg: num(row.drct_deg),
      sky_code: str(row.sky_total) ?? str(row.skyc1),
      wx_code: str(row.wxcodes),
      visibility_mi: num(row.vsby_mi),
      precip_in: num(row.precip_in),
    });
    setMetarModalIsDay(isDay);
    setShowMetarModal(true);
  }, [stationId]);
  useEffect(() => (sky.on && !loading ? afterPaint(() => setSkyReady(true)) : undefined), [sky.on, loading]);

  // Live NWS observation for the Today hero (H/L and "Last 24 hours" stay on our data).
  const [liveObs, setLiveObs] = useState<{ stationId: string; obs: LatestObservation } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (historicalDay) return;
    let active = true;
    const load = () => fetchLatestObservation(stationId)
      .then(obs => { if (active) setLiveObs({ stationId, obs }); })
      .catch(() => { if (active) setLiveObs(null); });
    load();
    const refresh = setInterval(load, 5 * 60 * 1000);
    const tick = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => { active = false; clearInterval(refresh); clearInterval(tick); };
  }, [stationId, historicalDay]);

  // Snowfall (nearby observers + NOAA analysis) for the past day shown, or for yesterday on Today.
  const snowDate = historicalDay ? historicalDay.local_date
    : summary?.timezone ? addDays(localDate(summary.timezone), -1) : null;
  const [snowfall, setSnowfall] = useState<{ key: string; data: SnowfallResponse } | null>(null);
  const [showSnowfallModal, setShowSnowfallModal] = useState(false);
  const closeSnowfallModal = useCallback(() => setShowSnowfallModal(false), []);
  useEffect(() => {
    if (!snowDate || !stationId) return;
    let active = true;
    const key = `${stationId}|${snowDate}`;
    fetchSnowfall(stationId, snowDate)
      .then(data => { if (active) setSnowfall({ key, data }); })
      .catch(() => { if (active) setSnowfall(null); });
    return () => { active = false; };
  }, [stationId, snowDate]);
  const snowDay = snowfall && snowfall.key === `${stationId}|${snowDate}`
    ? snowfall.data.days.find(d => d.date === snowDate) ?? null : null;
  const showSnowTile = historicalDay ? hasSnowToShow(snowDay) : hasSnowfall(snowDay);

  
  // ----------------------------------------------------------------
  // Loading state
  // ----------------------------------------------------------------
  if (loading && !(locationCalendarView && summary)) {
    return (
      <div className={`summary-card summary-card-loading ${darkMode ? 'dark' : ''}`}>
        <div className="loading-pulse">
          <div className="pulse-circle"></div>
          <span>Loading conditions...</span>
        </div>
      </div>
    );
  }
  
  // ----------------------------------------------------------------
  // Error state
  // ----------------------------------------------------------------
  if (!summary || (error && !locationCalendarView)) {
    return (
      <div className={`summary-card summary-card-error ${darkMode ? 'dark' : ''}`}>
        <span>⚠️ {error || 'Unable to load weather summary'}</span>
      </div>
    );
  }
  
  const { current, last_24h } = summary;
  const displayName = stationName || summary.station_name || stationId;
  const temperatureLabel = temperatureLabels(!!historicalDay, historicalDay?.sources);
  const today = summary.daily_history?.find(day => day.day_label === 'Today');
  // Hero source: the live NWS observation when it is current, else our latest row.
  const live = !historicalDay && liveObs?.stationId === stationId && isUsableLiveObservation(liveObs.obs.observed_at, nowMs) ? liveObs.obs : null;
  const estimate = live ? estimateNow(live, live.hourly_context, nowMs) : null;
  const heroTemp = estimate ? estimate.temp_f : current.temp_f;
  const heroFeels = estimate ? estimate.feels_like_f : current.feels_like_f;
  const heroTempText = heroTemp != null ? `${Math.round(heroTemp)}°` : '--';
  const heroSky = live ? live.sky_code : current.sky_code;
  const heroWx = live ? live.wx_code : current.wx_code;
  const heroCondition = live ? live.condition : current.condition;
  const wind = heroWind(live, current);
  const heroWindMph = wind.mph;
  const heroWindDir = wind.directionDeg;
  // Sky on: the hero follows the scrubbed hour (Today's "Now" keeps the live values).
  const hourHero = sky.on && scrub && scrub.kind !== 'now' ? scrub : null;
  const deg = (v: number | null | undefined) => (v != null ? `${Math.round(v)}°` : '--');
  const dbObservedAt = historicalDay ? null : metarObservedAt(current.metar_raw, nowMs);
  const observedLine = heroFooter(estimate, nowMs, dbObservedAt, instant => formatStationClock(instant, summary.timezone))
    ?? `as of ${formatObservedTime(current.observed_at, current.hours_ago)}`;
  const openCurrentMetar = () => {
    setMetarModalData({
      station_id: stationId,
      observed_at: current.observed_at,
      metar_raw: current.metar_raw ?? null,
      temp_f: current.temp_f,
      dewpoint_f: current.dewpoint_f ?? null,
      humidity_pct: current.humidity_pct,
      pressure_in: current.pressure_in ?? null,
      pressure_trend: current.pressure_trend ?? null,
      wind_speed_mph: current.wind_mph,
      wind_gust_mph: current.wind_gust_mph,
      wind_direction_deg: current.wind_direction_deg ?? null,
      sky_code: current.sky_code,
      wx_code: current.wx_code,
      visibility_mi: current.visibility_mi ?? null,
      precip_in: null,
    });
    setMetarModalIsDay(summary.sun_times?.is_day ?? true);
    setShowMetarModal(true);
  };
  // Scrubber hour line: observed hour -> its METAR, now -> the current one, forecast -> hourly forecast.
  const openScrubHour = (row: Record<string, unknown>, isDay: boolean, kind: HourKind) => {
    if (kind === 'observed') openSkyHour(row, isDay);
    else if (kind === 'now') openCurrentMetar();
    else openTemperatureModal();
  };
  const openTemperatureModal = (feelsLike = false) => {
    setTodayHero(!historicalDay);
    setInitialFeelsLike(!historicalDay && feelsLike);
    setShowHourlyChart(true);
  };
  
  // ----------------------------------------------------------------
  // Render - Two Cards
  // ----------------------------------------------------------------
  const dashboard = (
    <div className={`summary-cards-wrapper ${darkMode ? 'dark' : ''}`}
      onClickCapture={historicalDay ? event => {
        if (!(event.target instanceof Element) || !event.target.closest('.sky-scrubber, .sky-motion, .snowfall-tile, .snowfall-modal-overlay, .current-temp, .temp-band-wrapper, [data-historical-modal="conditions"], .condition-modal-overlay, .metar-modal-overlay, .hourly-modal-overlay, [data-historical-modal="wind"], .wind-modal-overlay, [data-historical-modal="precip"], .precip-modal-overlay, [data-historical-modal="clouds"], .cloudcover-modal-overlay, [data-historical-modal="humidity"], .humidity-modal-overlay, [data-historical-modal="dewpoint"], .dewpoint-modal-overlay, [data-historical-modal="sunshine"], .sunshine-modal-overlay')) event.stopPropagation();
      } : undefined}
      onKeyDownCapture={historicalDay ? event => {
        if (event.target instanceof Element && event.target.closest('.sky-scrubber, .sky-motion, .snowfall-tile, .snowfall-modal-overlay, .condition-modal-overlay, .metar-modal-overlay, .hourly-modal-overlay, .wind-modal-overlay, .precip-modal-overlay, .cloudcover-modal-overlay, .humidity-modal-overlay, .dewpoint-modal-overlay, .sunshine-modal-overlay')) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); }
      } : undefined}>
      {error && locationCalendarView && <div className={`summary-card summary-card-error ${darkMode ? 'dark' : ''}`} role="alert">
        Current weather could not refresh; showing previous observations.
      </div>}
      {historicalDay && moistureError && <p className="section-label" role="alert">
        Humidity and dew point could not be loaded: {moistureError}. Open either statistic to retry.
      </p>}
      
      {/* ============================================================
          CARD 1: Current Conditions
          ============================================================ */}
      <div className={`summary-card current-card ${darkMode ? 'dark' : ''}`}>
        {/* Header: Station name + time */}
        <div className="summary-header">
          <h2 className="station-name" title={locationCalendarView ? displayName : undefined}>{displayName}</h2>
        </div>
        
        {/* Current conditions: Temp + Icon side by side */}
        <div className="current-content">
          
          {/* Left: Temp + Feels like */}
        <div className="current-left">
<div 
  className={`current-temp clickable${historicalDay ? '' : ' today-temperature-entry'}`}
  role={historicalDay ? undefined : 'button'}
  tabIndex={historicalDay ? undefined : 0}
  onKeyDown={historicalDay ? undefined : event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openTemperatureModal(); }
  }}
  onClick={() => openTemperatureModal()}
  style={{ cursor: 'pointer' }}
  title={historicalDay ? temperatureLabel.title : 'View hourly forecast'}
>
  {hourHero ? deg(hourHero.tempF)
    : historicalDay
      ? historicalDay.high_f !== null ? `${Math.round(historicalDay.high_f)}°` : '--'
      : heroTempText}
</div>
        {sky.on && scrub && <div className="sky-scrub-time">{scrub.caption}</div>}
        {!historicalDay && <div className="feels-like" data-observed-extrema
          style={{ marginTop: 0, whiteSpace: 'pre' }}>
          H: {today?.high_f != null ? `${Math.round(today.high_f)}°` : '--'}{'  '}
          L: {today?.low_f != null ? `${Math.round(today.low_f)}°` : '--'}
        </div>}
        {historicalDay ? <>
          <div className="feels-like" data-observed-extrema style={{ marginTop: 0, whiteSpace: 'pre' }}>
            H: {historicalDay.high_f !== null ? `${Math.round(historicalDay.high_f)}°` : '--'}{'  '}
            L: {historicalDay.low_f !== null ? `${Math.round(historicalDay.low_f)}°` : '--'}
          </div>
        </> : null}


        </div>

          
          {/* Right: Icon + Wind */}
          <div className="current-right">
{historicalDay?.dominant_condition && <div className="weather-icon-container clickable" data-historical-modal="conditions" onClick={() => setShowConditionSummary24H(true)} title="Weather between 8 AM and 6 PM. Tap for this day's conditions.">
  {hourHero
    ? getWeatherIcon(hourHero.skyCode, hourHero.wxCode, 56, hourHero.isDay, 'weather-icon')
    : historicalDay.daytime_condition
      ? getWeatherIcon(historicalDay.daytime_condition.sky_code, historicalDay.daytime_condition.wx_code, 56, true, 'weather-icon')
      : getHistoricalConditionIcon(historicalDay.dominant_condition)}
  <span className="condition-label">{hourHero ? hourHero.label ?? 'No report' : historicalDay.dominant_condition}</span>
  {!hourHero && daytimeSecondary(pastDaytime) && <span className="condition-note">{daytimeSecondary(pastDaytime)}</span>}
</div>}
{!historicalDay && <>
<div
  className="weather-icon-container clickable"
  onClick={() => openCurrentMetar()}
  style={{ cursor: 'pointer' }}
  title="View current observation details"
>
              {hourHero
                ? getWeatherIcon(hourHero.skyCode, hourHero.wxCode, 56, hourHero.isDay, "weather-icon")
                : getWeatherIcon(heroSky, heroWx, 56, summary.sun_times?.is_day ?? true, "weather-icon")}
              {(hourHero ? hourHero.label : heroCondition) && (
                <span className="condition-label">{hourHero ? hourHero.label : heroCondition}</span>
              )}
            </div>
 </>}
            <div className="wind-display" title={!hourHero && !historicalDay && wind.observedAt && live && wind.observedAt !== live.observed_at
                ? `Wind from the ${formatStationClock(Date.parse(wind.observedAt), summary.timezone)} report (the latest had none)` : undefined}>
              <Wind size={14} className="wind-icon" />
              <span className="wind-speed">
                {hourHero
                  ? `${hourHero.windMph != null ? Math.round(hourHero.windMph) : '--'} mph${hourHero.windDir ? ` ${hourHero.windDir}` : ''}`
                  : historicalDay
                    ? historicalDay.avg_wind_mph !== null ? `${Math.round(historicalDay.avg_wind_mph)} mph` : '-- mph'
                    : heroWindMph != null ? `${Math.round(heroWindMph)} mph` : '-- mph'}
              </span>
              {historicalDay && !hourHero && <span>AVG</span>}
            </div>
          </div>
                  {/* Centered timestamp */}
        
        </div>
        
        {/* Feels-like thermometer: Today always (follows the scrubber), past days for a scrubbed hour. */}
        {(!historicalDay || hourHero) && <FeelsLikeMeter feelsLikeF={hourHero ? hourHero.feelsLikeF : heroFeels}
          onOpen={historicalDay ? undefined : () => openTemperatureModal(true)} openTitle="View feels-like through the day" />}

        {/* Hidden, not removed, while another hour is scrubbed so the card keeps its height. */}
        {!historicalDay && <div className="observed-time" style={hourHero ? { visibility: 'hidden' } : undefined}
          aria-hidden={hourHero ? true : undefined}>
          {observedLine}
        </div>}
      </div>

      {sky.on && skyReady && <Suspense fallback={null}>
        {historicalDay
          ? <SkyLayer mode="past" stationId={stationId} date={historicalDay.local_date} sunrise={historicalDay.sunrise}
              sunset={historicalDay.sunset} condition={historicalDay.dominant_condition} style={sky.style} onScrub={setScrub}
              onOpenHour={openScrubHour} />
          : <SkyLayer mode="today" stationId={stationId} timezone={summary.timezone} nowMs={nowMs}
              live={{ skyCode: heroSky, wxCode: heroWx, condition: heroCondition ?? null, tempF: heroTemp, feelsLikeF: heroFeels,
                windMph: heroWindMph, windDirDeg: heroWindDir }}
              sunrise={summary.sun_times?.sunrise ?? null} sunset={summary.sun_times?.sunset ?? null}
              style={sky.style} onScrub={setScrub} onOpenHour={openScrubHour} />}
      </Suspense>}

      {showSnowTile && snowDay && <SnowfallTile day={snowDay} darkMode={darkMode}
        label={historicalDay ? 'Snowfall' : "Yesterday's snowfall"} onOpen={() => setShowSnowfallModal(true)} />}
      {/* Today: snow or rain still expected today (NWS); loads after paint, hidden when nothing meaningful. */}
      {!historicalDay && stationId && summary?.timezone && <ForecastPrecipTile stationId={stationId}
        date={localDate(summary.timezone)} darkMode={darkMode} />}
      
      {/* ============================================================
          CARD 2: Last 24 Hours
          ============================================================ */}
      <div className={`summary-card history-card ${darkMode ? 'dark' : ''}`}>
        <div className={historicalDay ? undefined : 'today-temperature-entry'}
          role={historicalDay ? undefined : 'button'} tabIndex={historicalDay ? undefined : 0}
          onClick={historicalDay ? undefined : () => openTemperatureModal()}
          onKeyDown={historicalDay ? undefined : event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openTemperatureModal(); }
          }}>
        <div className="section-label">{temperatureLabel.range} {!historicalDay && <small>— Preliminary</small>}</div>
        
        {/* Temperature band - centered */}
<div 
  className="temp-band-wrapper clickable"
  onClick={historicalDay ? () => { setTodayHero(false); setInitialFeelsLike(false); setShowHourlyChart(true); } : undefined}
  title="View hourly chart"
>
  <TemperatureBand 
    low={historicalDay ? historicalDay.low_f : today?.low_f ?? null}
    high={historicalDay ? historicalDay.high_f : today?.high_f ?? null}
    current={heroTemp}
  />
</div>
        </div>

            {/* Apple-style scroll indicator */}
        <div className="scroll-indicator"></div>    
<div className="section-label">{historicalDay ? 'DAILY OBSERVATIONS' : 'LAST 24 HOURS'}</div>
{/* Compact observation statistics */}
<div className="stats-scroll-container">
  <div className="stats-row-horizontal">

  {/* 1. Precip */}
  <div 
    className="stat-item-vertical clickable"
    onClick={() => setShowPrecipModal(true)}
    data-historical-modal="precip"
    title={historicalDay ? 'View daily precipitation' : 'View 24-hour precipitation'}
  >
    <Droplets size={18} className="stat-icon precip-icon" />
    <span className="stat-value">
      {historicalDay?.precip_is_trace || (historicalDay && last_24h.precip_in === 0.0001)
        ? 'Trace' : last_24h.precip_in !== null ? `${last_24h.precip_in.toFixed(2)}"` : '--'}
    </span>
    <span className="stat-label">PRECIP</span>
  </div>

{/* 2. Sunshine Hours */}
<div 
  className="stat-item-vertical clickable"
  onClick={() => setShowSunshineModal(true)}
  title={windowTiles ? `Estimated sunshine, ${tileWindowLabel}. Tap for the breakdown.` : 'View sunshine breakdown'}
  data-historical-modal="sunshine"
>
  <Sun size={18} className="stat-icon sunshine-icon" />
  <span className="stat-value">
    {sunshineStats?.sunshineHours != null
      ? <>{sunshineStats.sunshineHours}<span style={{ fontSize: '0.7em', marginLeft: '1px' }}>hrs</span></>
      : '--'}
  </span>
  <span className="stat-label">
    {windowTiles ? tileIsYesterday ? 'SUN YDAY' : 'SUN 8–6' : sunshineStats ? `${sunshineStats.sunshinePct}% SUN` : 'SUNSHINE'}
  </span>
</div>

{/* 3. Cloud Cover */}
<div 
  className="stat-item-vertical clickable"
  onClick={() => setShowCloudCoverModal(true)}
  data-historical-modal="clouds"
  title={windowTiles ? `Average cloud cover, ${tileWindowLabel}. Tap for the breakdown.` : 'View cloud cover breakdown'}
>
  <Cloud size={18} className="stat-icon cloud-icon" />
  <span className="stat-value">
    {sunshineStats?.cloudCoverPct != null ? `${Math.round(sunshineStats.cloudCoverPct)}%` : '--'}
  </span>
  <span className="stat-label">{windowTiles ? tileIsYesterday ? 'CLOUDS YDAY' : 'CLOUDS 8–6' : 'CLOUDS'}</span>
</div>

  {/* 4. Avg Wind */}
  <div 
    className="stat-item-vertical clickable"
    onClick={() => setShowWindModal(true)}
    data-historical-modal="wind"
    title="View wind details"
  >
    <Wind size={18} className="stat-icon" style={{ color: '#0891b2' }} />
    <span className="stat-value">
      {last_24h.avg_wind_mph !== null 
        ? <>{Math.round(last_24h.avg_wind_mph)}<span style={{ fontSize: '0.7em', marginLeft: '1px' }}>mph</span></>
        : '--'}
    </span>
    <span className="stat-label">WINDS</span>
  </div>

        {/* 6. Humidity (avg) */}
        <div 
          className="stat-item-vertical clickable"
          onClick={() => setShowHumidityModal(true)}
          data-historical-modal="humidity"
          title="View humidity details"
        >
          <Waves size={18} className="stat-icon humidity-icon" />
          <span className="stat-value">
            {last_24h.avg_humidity_pct !== null ? `${Math.round(last_24h.avg_humidity_pct)}%` : '--'}
          </span>
          <span className="stat-label">HUMIDITY</span>
        </div>

      {/* 7. Dew Point (avg) */}
      <div 
        className="stat-item-vertical clickable"
        onClick={() => setShowDewPointModal(true)}
        data-historical-modal="dewpoint"
        title="View dew point details"
      >
        <FaThermometerHalf size={18} className="stat-icon dewpoint-icon" />
        <span className="stat-value">
          {last_24h.avg_dewpoint_f !== null ? `${Math.round(last_24h.avg_dewpoint_f)}°` : '--'}
        </span>
        <span className="stat-label">DEW PT</span>
      </div>

  </div>
</div>

      
      {/* Data freshness warning (if stale) */}
      
      {current.hours_ago !== null && (current.hours_ago -53/60)  > 2 && (
        <div className="freshness-warning">
          ⚠️ Data is {Math.round(current.hours_ago -53/60)} hours old
        </div>
      )}
      
    </div>
      {/* NWS 7-day forecast (Today only) */}
      {!historicalDay && <ForecastCard stationId={stationId} darkMode={darkMode} />}
      {/* ============================================================
          CARD 3: Hourly History
          ============================================================ */}
      {!historicalDay && <div className={`summary-card hourly-card ${darkMode ? 'dark' : ''}`}>
        <div className="section-label">24-HOUR HISTORY</div>
        
        {/* Apple-style scroll indicator */}
        <div className="scroll-indicator"></div>
        
        <div className="hourly-scroll-container" ref={hourlyScrollRef}>
          <div className="hourly-scroll-row">
{summary.hourly_history.map((hour, index) => {
  const isDay = isHourDaytime(
    hour.hour, 
    summary.sun_times?.sunrise ?? null, 
    summary.sun_times?.sunset ?? null
  );
  
  return (
    <div 
      key={index} 
      className="hourly-item clickable"
      onClick={() => {
        setMetarModalData({
          station_id: stationId,
          observed_at: hour.ts_local,  // Use full timestamp
          metar_raw: hour.metar_raw,
          temp_f: hour.temp_f,
          dewpoint_f: hour.dewpoint_f,
          humidity_pct: hour.humidity_pct,
          pressure_in: hour.pressure_in,
          pressure_trend: null,
          wind_speed_mph: hour.wind_speed_mph,
          wind_gust_mph: hour.wind_gust_mph,
          wind_direction_deg: hour.wind_direction_deg,
          sky_code: hour.sky_code,
          wx_code: hour.wx_code,
          visibility_mi: hour.visibility_mi,
          precip_in: hour.precip_in,
        });
          setMetarModalIsDay(
          isHourDaytime(hour.hour, summary.sun_times?.sunrise ?? null, summary.sun_times?.sunset ?? null)
        );
        setShowMetarModal(true);
      }}
      title={`View details for ${hour.hour}`}
    >
      <span className="hourly-time">{hour.hour}</span>
      <div className="hourly-icon-wrapper">
        {getWeatherIcon(hour.sky_code, hour.wx_code, 24, isDay, "hourly-icon")}
      </div>
      <span className="hourly-temp">
        {hour.temp_f !== null ? `${Math.round(hour.temp_f)}°` : '--'}
      </span>
    </div>
  );
})}
          </div>
        </div>
        
      </div>}
    
        {/* ============================================================
          CARD 4: Daily History (7-day)
          ============================================================ */}
    {summary.daily_history && summary.daily_history.length > 0 && (() => {
  // Filter to only days with temperature data
  const daysWithData = summary.daily_history.filter(day => day.high_f !== null && day.low_f !== null);
  
  if (daysWithData.length === 0) return null;
  
  // Calculate global min/max from days WITH data
  const allTemps = daysWithData.flatMap(d => [
    d.low_f, d.high_f, d.normal_low_f, d.normal_high_f
  ]).filter((t): t is number => t !== null);
  
  const globalMin = Math.min(...allTemps) - 2;
  const globalMax = Math.max(...allTemps) + 2;
  
  return (
    <div className={`summary-card daily-card ${darkMode ? 'dark' : ''}`}>
      <div className="section-label">7-DAY HISTORY</div>
      
      <div className="daily-history-list">
        {daysWithData.map((day, index) => (
                <div
                      key={day.date}
                      className="daily-row clickable"
                      onClick={() => {
                        setSelectedDay(day);
                        setShowDailySummary(true);
                      }}
                      title={`View details for ${day.day_label}`}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedDay(day);
                          setShowDailySummary(true);
                        }
                      }}
                    >
                  {/* Column 1: Day label */}
                  <div className="daily-day-label">
                    {day.day_label}
                  </div>
                  
                  {/* Column 2: Condition + Precip */}
                  <div className="daily-condition">
                    {(() => {
                      // Same 8 AM-6 PM condition as the day view (Today: so far).
                      const daytime = parseDaytimeCondition(day.daytime_condition);
                      if (daytime?.label) return getWeatherIcon(daytime.sky_code, daytime.wx_code, 20, true, "daily-icon");
                      // Show snow icon if it snowed
                      if (day.snow_in !== null && day.snow_in >= 0.1) {
                        return <Snowflake size={20} className="daily-icon icon-snow" />;
                      }
                      // Show rain icon if it rained (but didn't snow)
                      if (day.precip_in !== null && day.precip_in >= 0.05) {
                        return <CloudRain size={20} className="daily-icon icon-rain" />;
                      }
                      // Otherwise show sky condition
                      return getWeatherIcon(day.sky_code, null, 20, true, "daily-icon");
                    })()}
                    {/* Show snow total if snowed */}
                    {day.snow_in !== null && day.snow_in >= 0.1 ? (
                      <span className="daily-precip daily-snow">{day.snow_in.toFixed(1)}"</span>
                    ) : day.precip_in !== null && day.precip_in >= 0.05 ? (
                      <span className="daily-precip">{day.precip_in.toFixed(2)}"</span>
                    ) : null}
                  </div>
                  
                  {/* Column 3: Temperature bar */}
                  <DailyTempBar
                    low={day.low_f}
                    high={day.high_f}
                    normalLow={day.normal_low_f}
                    normalHigh={day.normal_high_f}
                    currentTemp={index === 0 ? current.temp_f : null}
                    globalMin={globalMin}
                    globalMax={globalMax}
                  />
                  
                  {/* Optional: Deviation badge */}
                  {/* {day.temp_diff_f !== null && (
                    <span className={`daily-diff ${day.temp_diff_f > 0 ? 'warmer' : day.temp_diff_f < 0 ? 'colder' : 'neutral'}`}>
                      {day.temp_diff_f > 0 ? '+' : ''}{Math.round(day.temp_diff_f)}°
                    </span>
                  )} */}
                </div>
              ))}
            </div>
          </div>
        );
      })()}    

{/* ============================================================
    CARD 5 & 6: Half-width cards - Averages & Records
    NOTE: Add to imports at top of file: 
    import { LuTrendingUp, LuTrendingDown } from 'react-icons/lu';
    ============================================================ */}

{/* Half-width cards container */}
{!historicalDay && <>
<div className="half-cards-row">
  
  {/* CARD 5: Averages (vs Normal) */}
  <div className={`summary-card half-card averages-card ${darkMode ? 'dark' : ''}`}>
    
    {(() => {
      const today = summary.daily_history?.find(d => d.day_label === "Today");
      
      if (!today || today.normal_high_f === null || today.normal_low_f === null) {
        return <div className="no-data">Normal data unavailable</div>;
      }
      
      const actualAvg = today.avg_temp_f ?? 
        (today.high_f !== null && today.low_f !== null 
          ? (today.high_f + today.low_f) / 2 
          : null);
      const normalAvg = (today.normal_high_f + today.normal_low_f) / 2;
      const deviation = actualAvg !== null ? Math.round(actualAvg - normalAvg) : null;
      const isWarmer = deviation !== null && deviation > 0;
      const isColder = deviation !== null && deviation < 0;
      
      // Format today's date as "Jan 28"
      const todayDate = new Date();
      const dateStr = todayDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      
      return (
        <div className="averages-content">
          {/* Line 1: Icon + AVERAGES title */}
          <div className="averages-title-row">
            {isWarmer ? (
              <LuTrendingUp className="averages-title-icon warmer" />
            ) : isColder ? (
              <LuTrendingDown className="averages-title-icon colder" />
            ) : (
              <LuTrendingUp className="averages-title-icon neutral" />
            )}
            <span className="averages-title">AVERAGES</span>
          </div>
          
          {/* Line 2: Deviation value */}
          <div className={`averages-deviation ${isWarmer ? 'warmer' : isColder ? 'colder' : 'neutral'}`}>
            {deviation !== null 
              ? `${deviation > 0 ? '+' : ''}${deviation}°` 
              : '--'}
          </div>
          
          {/* Line 3: above/below average */}
          <div className="averages-label">
            {deviation === null ? 'average' : 
             deviation > 0 ? 'above average' : 
             deviation < 0 ? 'below average' : 
             'on average'}
          </div>
          
          {/* Line 4: Date + Normals */}
          <div className="averages-date">
            {dateStr} Normals
          </div>
          
          {/* Line 5: H and L temps */}
        <div className="averages-temps">
          <span className="avg-temp-item avg-temp-high">H:{Math.round(today.normal_high_f)}°</span>
          <span className="avg-temp-item avg-temp-low">L:{Math.round(today.normal_low_f)}°</span>
        </div>
        </div>
      );
    })()}
  </div>

{/* CARD 6: Precipitation */}
  <div className={`summary-card half-card precip-card ${darkMode ? 'dark' : ''}`}>
    
    {(() => {
      const today = summary.daily_history?.find(d => d.day_label === "Today");
      const todayPrecip = today?.precip_in ?? 0;
      
      // Sum precip for all days in daily_history (past 7 days)
      const sevenDayPrecip = summary.daily_history?.reduce((sum, day) => {
        return sum + (day.precip_in ?? 0);
      }, 0) ?? 0;
      
      const hasPrecipToday = todayPrecip >= 0.01;
      
      return (
        <div className="precip-content">
          {/* Line 1: Icon + PRECIPITATION title */}
          <div className="precip-title-row">
            <Droplets className={`precip-title-icon ${hasPrecipToday ? 'active' : ''}`} size={14} />
            <span className="precip-title">PRECIPITATION</span>
          </div>
          
          {/* Line 2: Today's precip value */}
          <div className={`precip-value ${hasPrecipToday ? 'active' : ''}`}>
            {todayPrecip.toFixed(2)}"
          </div>
          
          {/* Line 3: "today" label */}
          <div className="precip-label">
            today
          </div>
          
          {/* Line 4: 7-day label */}
          <div className="precip-date">
            Past 7 Days
          </div>
          
          {/* Line 5: 7-day total */}
          <div className="precip-total">
            {sevenDayPrecip.toFixed(2)}"
          </div>
        </div>
      );
    })()}
  </div>

</div>
{/* ============================================================
    CARDS 7 & 8: Snowfall (conditional) + Wind - Side by Side
    ============================================================ */}

{(() => {
  // Calculate snow card visibility once for both cards
  const hasRecentSnow = summary.daily_history?.some(d => d.snow_in !== null && d.snow_in > 0) ?? false;
  const normalSnowExpected = (summary.normal_snow_7day ?? 0) > 0;
  const showSnowCard = normalSnowExpected || hasRecentSnow;
  
  // Snow card data (only if showing)
  const yesterday = summary.daily_history?.find(d => d.day_label === "Yesterday");
  const yesterdaySnow = yesterday?.snow_in ?? 0;
  const hasSnowYesterday = yesterdaySnow >= 0.1;
  const sevenDaySnow = summary.daily_history?.reduce((sum, day) => sum + (day.snow_in ?? 0), 0) ?? 0;
  
  return (
    <div className="half-cards-row">
      
      {/* Snow Card - conditional */}
      {showSnowCard && (
        <div className={`summary-card half-card snow-card ${darkMode ? 'dark' : ''}`}>
          <div className="snow-content">
            <div className="snow-title-row">
              <Snowflake className={`snow-title-icon ${hasSnowYesterday ? 'active' : ''}`} size={14} />
              <span className="snow-title">SNOWFALL</span>
            </div>
            
            <div className={`snow-value ${hasSnowYesterday ? 'active' : ''}`}>
              {yesterdaySnow.toFixed(1)}"
            </div>
            
            <div className="snow-label">
              yesterday
            </div>
            
            <div className="snow-date">
              Past 7 Days
            </div>
            
            <div className="snow-total">
              {sevenDaySnow.toFixed(1)}"
            </div>
          </div>
        </div>
      )}

{/* Wind Card */}
<div className={`summary-card half-card wind-card ${!showSnowCard ? 'wind-card-expanded' : ''} ${darkMode ? 'dark' : ''}`}>
  
  {/* Top section: speed + compass side by side */}
  <div className="wind-content">
    <div className="wind-info">
      <div className="wind-title-row">
        <Wind className="wind-title-icon" size={14} />
        <span className="wind-title">WIND</span>
      </div>
      
      <div className="wind-speed-main">
        {current.wind_mph !== null ? (
          <>
            {Math.round(current.wind_mph)}
            <span className="wind-unit">mph</span>
          </>
        ) : '--'}
      </div>
    </div>
    
    <div className="wind-compass-container">
      <div className="wind-compass">
        <div className="compass-ring">
          <span className="compass-dir compass-n">N</span>
          <span className="compass-dir compass-e">E</span>
          <span className="compass-dir compass-s">S</span>
          <span className="compass-dir compass-w">W</span>
          
          <div className="compass-ticks">
            {[...Array(12)].map((_, i) => (
              <div 
                key={i} 
                className="compass-tick"
                style={{ transform: `rotate(${i * 30}deg)` }}
              />
            ))}
          </div>
          
        {current.wind_direction_deg !== null && current.wind_direction_deg !== undefined ? (
          <div 
            className="compass-pointer"
            style={{ transform: `rotate(${current.wind_direction_deg + 0}deg)` }}
          >
            <div className="pointer-arrow">
              <div className="pointer-tail" />
            </div>
            <div className="pointer-pin" />
          </div>
        ) : (
          <div className="compass-center-dot" />
        )}
        </div>
      </div>
      
      <div className="wind-direction-label">
        {current.wind_direction_deg !== null && current.wind_direction_deg !== undefined
          ? getWindDirection(current.wind_direction_deg)
          : '--'}
      </div>
    </div>
  </div>
  
  {/* Bottom section: gusts summary */}
  <div className="wind-gusts-summary">
    <div className="wind-gusts">
      gusts {current.wind_gust_mph !== null && current.wind_gust_mph > 0 
        ? `${Math.round(current.wind_gust_mph)} mph` 
        : '--'}
    </div>
    <div className="wind-max-gusts">
      max gusts {last_24h.max_gust_mph !== null && last_24h.max_gust_mph > 0 
        ? `${Math.round(last_24h.max_gust_mph)} mph` 
        : '--'}
    </div>
  </div>
  
</div>
      
    </div>
  );
})()}

{/* ============================================================================
   CARDS 9 & 10: Records - Temperature & Precipitation/Snow
   Add after the Snow/Wind cards row
   ============================================================================ */}

{/* Records Cards Row */}
{records && (
  <div className="half-cards-row">
    
    {/* CARD: Temperature Records */}
    <div className={`summary-card half-card records-card records-temp-card ${darkMode ? 'dark' : ''}`}>
      <div className="records-header">
        <WiThermometer className="records-icon temp" />
        <span className="records-label">RECORDS</span>
      </div>
      
      <div className="records-body">
        {/* Daily Record Row */}
        <div className="records-row">
          <div className="records-row-label">{records.date_label}</div>
          <div className="records-values">
            <div className="record-item high">
              <span className="record-value">
                {records.daily.record_high_f !== null ? `${Math.round(records.daily.record_high_f)}°` : '--'}
              </span>
              {records.daily.record_high_year && (
                <span className="record-year">{records.daily.record_high_year}</span>
              )}
            </div>
            <span className="record-separator">/</span>
            <div className="record-item low">
              <span className="record-value">
                {records.daily.record_low_f !== null ? `${Math.round(records.daily.record_low_f)}°` : '--'}
              </span>
              {records.daily.record_low_year && (
                <span className="record-year">{records.daily.record_low_year}</span>
              )}
            </div>
          </div>
        </div>
        
        <div className="records-divider" />
        
        {/* Monthly Record Row */}
        <div className="records-row">
          <div className="records-row-label">{records.month_label}</div>
          <div className="records-values">
            <div className="record-item high">
              <span className="record-value">
                {records.monthly.record_high_f !== null ? `${Math.round(records.monthly.record_high_f)}°` : '--'}
              </span>
              {records.monthly.record_high_year && (
                <span className="record-year">{records.monthly.record_high_year}</span>
              )}
            </div>
            <span className="record-separator">/</span>
            <div className="record-item low">
              <span className="record-value">
                {records.monthly.record_low_f !== null ? `${Math.round(records.monthly.record_low_f)}°` : '--'}
              </span>
              {records.monthly.record_low_year && (
                <span className="record-year">{records.monthly.record_low_year}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    
{/* CARD: Precipitation/Snow Records */}
<div className={`summary-card half-card records-card records-precip-card ${darkMode ? 'dark' : ''}`}>
  <div className="records-header">
    {showSnowRecords ? (
      <Snowflake className="records-icon snow" />
    ) : (
      <WiRaindrop className="records-icon precip" />
    )}
    {/* Two-line label that changes based on toggle */}
    <div className="records-label-stack">
      <span className="records-label">{showSnowRecords ? 'SNOW' : 'PRECIP'}</span>
      <span className="records-label">RECORDS</span>
    </div>
    
    {/* Toggle - removed the icon */}
    <button 
      className={`records-toggle ${showSnowRecords ? 'active' : ''}`}
      onClick={() => setShowSnowRecords(!showSnowRecords)}
      title={showSnowRecords ? 'Show precipitation' : 'Show snowfall'}
    >
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
    </button>
  </div>
      
      <div className="records-body">
        {/* Daily Record Row - single day max (keeping for context) */}
        <div className="records-row">
          <div className="records-row-label">{records.date_label}</div>
          <div className="records-values single">
            <div className="record-item">
              <span className="record-value">
                {showSnowRecords ? (
                  records.daily.record_snow_in !== null ? `${records.daily.record_snow_in}"` : '--'
                ) : (
                  records.daily.record_precip_in !== null ? `${records.daily.record_precip_in}"` : '--'
                )}
              </span>
              <span className="record-year">
                {showSnowRecords 
                  ? records.daily.record_snow_year 
                  : records.daily.record_precip_year}
              </span>
            </div>
          </div>
        </div>
        
        <div className="records-divider" />
        
        {/* Monthly TOTAL Record Row - THIS IS THE KEY CHANGE */}
        <div className="records-row">
          <div className="records-row-label">{records.month_label}</div>
          <div className="records-values single">
            <div className="record-item">
              <span className="record-value">
                {showSnowRecords ? (
                  records.monthly.record_monthly_total_snow_in !== null 
                    ? `${records.monthly.record_monthly_total_snow_in}"` 
                    : '--'
                ) : (
                  records.monthly.record_monthly_total_prcp_in !== null 
                    ? `${records.monthly.record_monthly_total_prcp_in}"` 
                    : '--'
                )}
              </span>
              <span className="record-year">
                {showSnowRecords 
                  ? records.monthly.record_monthly_total_snow_year 
                  : records.monthly.record_monthly_total_prcp_year}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
    
  </div>
  
)}

 </>}
      {/* Hourly Chart Modal */}
      {showHourlyChart && <Suspense fallback={null}><HourlyChartModal
        filterDate={historicalDay?.local_date}
        publishedStationId={publishedStationId}
        timezone={historicalDay?.timezone ?? summary.timezone ?? undefined}
        todayHero={todayHero && !historicalDay}
        initialFeelsLike={initialFeelsLike && !historicalDay}
        stationId={stationId}
        stationName={displayName}
        darkMode={darkMode}
        isOpen={showHourlyChart}
        onClose={() => setShowHourlyChart(false)}
      /></Suspense>}

      {/* Condition History Modal */}
      {showConditionHistory && <Suspense fallback={null}><ConditionHistoryModal
        stationId={stationId}
        darkMode={darkMode}
        isOpen={showConditionHistory}
        onClose={() => setShowConditionHistory(false)}
        getWeatherIcon={getWeatherIcon}
        sunTimes={summary.sun_times}
      /></Suspense>}

      {/* METAR Modal */}
    {showMetarModal && <Suspense fallback={null}><MetarModal
      stationId={stationId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showMetarModal}
              onClose={() => {
          setShowMetarModal(false);
          setMetarModalData(null);
        }}
      isDay={metarModalIsDay}
      initialData={metarModalData}  // <-- USE THE STATE HERE
      // initialData={{
      //   station_id: stationId,
      //   observed_at: current.observed_at,
      //   metar_raw: current.metar_raw ?? null,
      //   temp_f: current.temp_f,
      //   dewpoint_f: current.dewpoint_f ?? null,
      //   humidity_pct: current.humidity_pct,
      //   pressure_in: current.pressure_in ?? null,
      //   pressure_trend: current.pressure_trend ?? null,
      //   wind_speed_mph: current.wind_mph,
      //   wind_gust_mph: current.wind_gust_mph,
      //   wind_direction_deg: current.wind_direction_deg ?? null,
      //   sky_code: current.sky_code,
      //   wx_code: current.wx_code,
      //   visibility_mi: current.visibility_mi ?? null,
      //   precip_in: null,  // Not in current, but rarely needed
      // }}
    /></Suspense>}
    {/* Hourly Precipitation Modal */}
    {showPrecipModal && <Suspense fallback={null}><HourlyPrecipModal
      stationId={stationId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showPrecipModal}
      onClose={() => setShowPrecipModal(false)}
      totalPrecip24h={last_24h.precip_in}
      filterDate={historicalDay?.local_date}
      historicalDay={historicalDay}
    /></Suspense>}

    {/* Condition Summary 24H Modal */}
    {showConditionSummary24H && <Suspense fallback={null}><ConditionSummary24HModal
      key={historicalDay ? `${stationId}:${historicalDay.local_date}` : 'live-conditions'}
      stationId={stationId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showConditionSummary24H}   // <-- Change this
      onClose={() => setShowConditionSummary24H(false)}
      timezone={summary.timezone ?? 'America/New_York'}
      historicalDay={historicalDay}
    /></Suspense>}

    {/* Sunshine Modal */}
    {showSunshineModal && <Suspense fallback={null}><SunshineModal
      stationId={stationId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showSunshineModal}
      onClose={() => setShowSunshineModal(false)}
      sunTimes={summary.sun_times}
      filterDate={historicalDay?.local_date}
      historicalDay={historicalDay}
      windowDate={windowTiles ? tileDate : null}
      windowEnd={tileWindowEnd}
      windowLabel={tileWindowLabel}
      windowStats={windowTiles && sunshineStats ? {
        sunshineHours: sunshineStats.sunshineHours ?? null,
        sunshinePct: sunshineStats.sunshinePct ?? null,
        daylightHours: tileDaytime?.sunshine_daylight_hours ?? null,
      } : null}
    /></Suspense>}

    {/* Cloud Cover Modal */}
    {showCloudCoverModal && <Suspense fallback={null}><CloudCoverModal
      stationId={stationId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showCloudCoverModal}
      onClose={() => setShowCloudCoverModal(false)}
      filterDate={historicalDay?.local_date}
      timezone={historicalDay?.timezone}
      windowDate={windowTiles ? tileDate : null}
      windowEnd={tileWindowEnd}
      windowLabel={tileWindowLabel}
      windowCloudPct={windowTiles ? sunshineStats?.cloudCoverPct ?? null : null}
    /></Suspense>}

    {/* Wind Modal */}
  {showWindModal && <Suspense fallback={null}><WindModal
  stationId={stationId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showWindModal}
  onClose={() => setShowWindModal(false)}
  currentWind={current.wind_mph}
  currentGust={current.wind_gust_mph}
  filterDate={historicalDay?.local_date}
  timezone={historicalDay?.timezone}
/></Suspense>}

{/* Humidity Modal */}
{showHumidityModal && <Suspense fallback={null}><HumidityModal
  stationId={stationId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showHumidityModal}
  onClose={() => setShowHumidityModal(false)}
  currentHumidity={current.humidity_pct}
  filterDate={historicalDay?.local_date}
  timezone={historicalDay?.timezone}
  onHistoricalData={receiveMoisture}
/></Suspense>}

{/* Dew Point Modal */}
{showDewPointModal && <Suspense fallback={null}><DewPointModal
  stationId={stationId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showDewPointModal}
  onClose={() => setShowDewPointModal(false)}
  currentDewPoint={current.dewpoint_f}
  filterDate={historicalDay?.local_date}
  timezone={historicalDay?.timezone}
  onHistoricalData={receiveMoisture}
/></Suspense>}

{showDailySummary && <Suspense fallback={null}><DailySummaryModal
  stationId={stationId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showDailySummary}
  onClose={() => {
    setShowDailySummary(false);
    setSelectedDay(null);
  }}
  dayData={selectedDay}
  sunTimes={summary.sun_times}
/></Suspense>}

{showSnowfallModal && snowDay && snowfall && <Suspense fallback={null}><SnowfallModal
  day={snowDay}
  credits={snowfall.data.credits}
  note={snowfall.data.note}
  stationName={displayName}
  dateLabel={new Date(`${snowDay.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
  darkMode={darkMode}
  onClose={closeSnowfallModal}
/></Suspense>}

    </div>
    
  );
  if (historicalDay) return dashboard;
  return <StationDayNavigation timezone={summary.timezone} darkMode={darkMode}
    stationId={historicalStationId || stationId}
    renderForecast={date => <ForecastDayView key={date} stationId={stationId} date={date} stationName={displayName} darkMode={darkMode} />}
    renderHistorical={day => <StationSummaryCard key={day.local_date} stationId={historicalStationId || stationId}
      stationName={stationName} darkMode={darkMode} historicalDay={day} publishedStationId={publishedStationId} locationCalendarView={locationCalendarView} />}>
    {dashboard}
  </StationDayNavigation>;
}
