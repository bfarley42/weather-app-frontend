import { forecastHigh, sunshineWait } from '../utils/earlyDay';
import { useWeatherSection, SectionStatus } from './WeatherSection';
import { EstimateLabel } from './EstimateLabel';
import { sources as estimateSources, snowGaps, type HistoryNotes, type Estimated } from '../utils/estimates';
import { displayField, loadRecent, nearbyNote, reading, sunshineDetail, type RecentDay } from '../utils/recent';
// src/components/StationSummaryCard.tsx
/**
 * Apple Weather-inspired summary cards showing current conditions
 * and 24-hour historical overview for a weather station.
 * 
 * Card 1: Current conditions (temp + icon)
 * Tiles for the shown calendar day: precip/sun/wind under the scrubber, clouds/humidity/dew point lower down
 */
import { getWeatherIcon, getHistoricalConditionIcon } from '../utils/weatherIcons';
import { parseDaytimeCondition, daytimeSecondary } from '../utils/daytimeCondition';
import { precipLabel } from '../utils/historicalPrecipitation';
import { sunshineHeadline } from '../utils/sunshineDisplay';
import { windowPhrase } from '../utils/skyWindow';
import ForecastCard from './ForecastCard';
import ForecastDayView from './ForecastDayCard';
import { fetchLatestObservation, getDailyForecast, getForecastDetail } from '../api/forecast';
import type { ForecastDetail } from '../utils/forecastRows';
import { estLabel } from '../utils/estimated';
import { historicalTileDetails, precipitationContext, stationNotice } from '../utils/historicalTileDetails';
import { daylightText, selectDaylight } from '../utils/daylight';
import { hourlyNotice, currentGust, weekPrecip } from '../utils/hourlyNotice';
import { heroWind } from '../utils/forecast';
import { estimateNow, heroFooter } from '../utils/currentEstimate';
import { nowConditions, preferLiveReport, skyLabel, stationLocalIso, stationReport, stationReportTime } from '../utils/nowConditions';
import { gridCoverAt, metarSkySensorLimited, SKY_ANALYSIS_NOTE, skyNoteFor, withAllLevelSky } from '../utils/allLevelSky';
import { formatStationClock, metarObservedAt } from '../utils/metarTime';
import { dayRecordBadge, threadedRecord, type RecordSource } from '../utils/recordSource';
import StationDayNavigation from './StationDayNavigation';
import { calendarDayAverages } from '../utils/dayTiles';
import { showPublishedSnow } from '../utils/pastDay';
import type { HistoricalDay } from '../api/historicalDay';
import { fetchHistoricalMoisture } from '../api/historicalMoisture';
import { moistureStatistics, type HourlyMoisture } from '../utils/historicalMoisture';
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';

import { 
  Droplets, 
  Wind, 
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
import ForecastVsMeasuredTile from './ForecastVsMeasuredTile';
import { useSnowEvidence } from '../api/useSnowEvidence';
import { fetchSnowSoFar } from '../api/snowSoFar';
import { fetchRadarNow } from '../api/radarNow';
import { currentSummaryPath, hourlyStationId, nowStationLabel, placeSource, stationCaption, type Place, type NowStation } from '../utils/locationSelection';
import type { RadarNow } from '../utils/nowConditions';
import { recentSnowCard, todaySnowCard, type SnowSoFar } from '../utils/snowSoFar';
import { addDays, localDate, snowTotalText, snowAmount } from '../utils/snowfall';
import { JUDGMENT_HOUR, stationHour, todayHighLow, windText } from '../utils/todayRange';
// The animated sky (default; ?sky=0 turns it off) loads after the cards have painted.
const SkyLayer = lazy(() => import('../sky/SkyLayer'));
// Detail modals (and their charts) load on first open, keeping them out of the Today bundle.
const HourlyChartModal = lazy(() => import('./HourlyChartModal'));
const ConditionHistoryModal = lazy(() => import('./ConditionHistoryModal'));
const ConditionSummary24HModal = lazy(() => import('./ConditionSummary24HModal'));
const SunshineModal = lazy(() => import('./SunshineModal'));
const CloudCoverModal = lazy(() => import('./CloudCoverModal'));
const HourlyPrecipModal = lazy(() => import('./HourlyPrecipModal'));
const HighPanel = lazy(() => import('./HighPanel'));
const Conditions = lazy(() => import('./Conditions'));
const MetarModal = lazy(() => import('./MetarModal'));
const WindModal = lazy(() => import('./WindModal'));
const HumidityModal = lazy(() => import('./HumidityModal'));
const DewPointModal = lazy(() => import('./DewPointModal'));
const SnowfallModal = lazy(() => import('./SnowfallModal'));
const ForecastAmountsModal = lazy(() => import('./ForecastAmountsModal'));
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
  estimated?: Estimated | null;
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
  feels_like_f?: number | null;
  estimated?: boolean;       // a single missing hour filled from its neighbours (backend)
  // 'nws_grid' / 'era5': the hour's sky was raised to the NWS all-level analysis or ERA5 reanalysis
  // (backend api/hour_rows.py).
  sky_source?: string | null;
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
  now_station?: NowStation | null;   // set when the server used ?now_station=
  generated_at: string;
  sun_times: SunTimes | null;
  daily_history?: DailyHistoryPoint[];  // Optional with ?
  normal_snow_7day?: number | null;
  local_date?: string;       // Station-local today
  sunshine?: unknown;
  today_daytime?: unknown;   // Today's 8 AM-6 PM condition and window cloud/sunshine so far
}

export type Sources = (day?: RecentDay, current?: NowStation | null) => React.ReactNode;
interface StationSummaryCardProps {
  recentKey?: string;
  recentDay?: RecentDay;
  sources?: Sources;
  place?: Place;
  stationId: string;
  stationName?: string;
  darkMode?: boolean;
  historicalDay?: HistoricalDay;
  historicalStationId?: string;
  publishedStationId?: string;
  locationCalendarView?: boolean;
  // Live ASOS station for Today's hourly data when stationId has none (e.g. a COOP observer).
  nowStation?: NowStation | null;
}

interface SunTimes {
  sunrise: string | null;
  sunset: string | null;
  is_day: boolean;
}

interface DailyHistoryPoint {
  estimated?: Estimated | null;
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
  note?: string;
  not_enough_history?: HistoryNotes;
  record_source?: RecordSource | null;
  station_id: string;
  date_label: string;
  month_label: string;
  daily: DailyRecords;
  monthly: MonthlyRecords;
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
  place,
  darkMode = false,
  historicalDay,
  historicalStationId,
  publishedStationId,
  locationCalendarView = false,
  sources, recentKey, recentDay,
  nowStation = null,
}: StationSummaryCardProps) {
  // Today's hourly data (hero, last 24 hours, hourly strip, sky, radar and the hourly modals)
  // comes from hourlyId; daily history, normals, records, snowfall and the forecast from stationId.
  const hourlyId = historicalDay?.station_id ?? hourlyStationId(stationId, nowStation, false);
  const enabled = !historicalDay && !!stationId;
  const summaryRequest = useWeatherSection(useCallback(async (signal: AbortSignal) => {
    const response = await fetch(API_URL + currentSummaryPath(stationId, hourlyId), { signal });
    if (!response.ok) throw Error('Summary unavailable');
    const data: StationSummary = await response.json();
    if (!data?.current || !data.last_24h || !Array.isArray(data.hourly_history)) throw Error('Invalid summary');
    return data;
  }, [stationId, hourlyId]), enabled, 300000);
  const recordsRequest = useWeatherSection(useCallback(async (signal: AbortSignal) => {
    const response = await fetch(API_URL + '/api/stations/' + encodeURIComponent(stationId) + '/records', { signal });
    if (!response.ok) throw Error('Records unavailable');
    const data: StationRecords = await response.json();
    if (!data?.note && !(data?.daily && data.monthly)) throw Error('Invalid records');
    return data;
  }, [stationId]), enabled, 300000);
  const observationRequest = useWeatherSection(useCallback((signal: AbortSignal) =>
    fetchLatestObservation(hourlyId, signal), [hourlyId]), enabled, 300000);
  const forecastRequest = useWeatherSection(useCallback((signal: AbortSignal) =>
    getDailyForecast(stationId, signal), [stationId]), enabled);
  const recentRequest = useWeatherSection(useCallback(async (signal: AbortSignal) => {
    return recentKey ? loadRecent(API_URL, recentKey, signal) : null;
  }, [recentKey]), enabled && !!recentKey, 600000);
  const recent = recentRequest.data;
  const records = recordsRequest.data;
  const liveSummary = summaryRequest.data;
  const hasSummary = !!historicalDay || !!liveSummary;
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
    fetchHistoricalMoisture(hourlyId, historicalDay.local_date, controller.signal).then(rows => {
      if (!controller.signal.aborted) receiveMoisture(rows);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setMoistureError(reason instanceof Error ? reason.message : 'Unable to load humidity and dew point');
    });
    return () => controller.abort();
  }, [hourlyId, historicalDay?.local_date, historicalDay, receiveMoisture]);
  const summary: StationSummary = liveSummary ?? {
    station_id: historicalDay?.station_id ?? stationId, station_name: historicalDay?.station_name ?? stationName ?? null,
    timezone: historicalDay?.timezone ?? recent?.timezone ?? forecastRequest.data?.timezone ?? null,
    current: {
      temp_f: null, feels_like_f: null, humidity_pct: null, wind_mph: null,
      wind_gust_mph: null, condition: null, sky_code: null, wx_code: null,
      observed_at: null, hours_ago: null,
    },
    last_24h: {
      high_f: historicalDay?.high_f ?? null, low_f: historicalDay?.low_f ?? null, avg_temp_f: null,
      precip_in: historicalDay?.precip_in ?? null, avg_wind_mph: historicalDay?.avg_wind_mph ?? null,
      avg_humidity_pct: moistureStatistics(moistureRows, 'relh_pct').average, max_gust_mph: null, dominant_condition: null,
      condition_hours: null, observation_count: historicalDay?.coverage.hourly_observation_count ?? 0,
      avg_dewpoint_f: moistureStatistics(moistureRows, 'dwpf').average,
    },
    hourly_history: [], vs_yesterday: null, vs_normal: null,
    data_freshness_minutes: null, generated_at: '', sun_times: null,
  };
  const [showSnowRecords, setShowSnowRecords] = useState(false);
  const hourlyScrollRef = useRef<HTMLDivElement>(null);
  const [showHourlyChart, setShowHourlyChart] = useState(false);
  const [todayHero, setTodayHero] = useState(false);
  const [initialFeelsLike, setInitialFeelsLike] = useState(false);
  const [showConditionHistory, setShowConditionHistory] = useState(false);
  const [showConditions, setShowConditions] = useState(false);
  const [showMetarModal, setShowMetarModal] = useState(false);
  const [showPrecipModal, setShowPrecipModal] = useState(false);
  const [showConditionSummary24H, setShowConditionSummary24H] = useState(false);
  // Tiles cover the shown calendar day only. Clouds and sunshine use that day's 8 AM-6 PM
  // window from total cover (Today: so far; empty until the 8 AM hour is complete).
  const pastDaytime = historicalDay ? parseDaytimeCondition(historicalDay.daytime_condition) : null;
  const todayDaytime = historicalDay ? null : parseDaytimeCondition(summary?.today_daytime);
  const tileDaytime = historicalDay ? pastDaytime : todayDaytime;
  const tileDate = historicalDay ? historicalDay.local_date : summary?.local_date ?? null;
  const tileWindowEnd = tileDaytime?.window_end_hour ?? 18;
  const tileWindowLabel = windowPhrase(tileWindowEnd, !!tileDaytime?.partial, false);
  const sunshineStats = historicalDay ? {
    sunshineHours: historicalDay.estimated_sunshine_hours,
    sunshinePct: historicalDay.estimated_sunshine_pct,
    cloudCoverPct: historicalDay.cloud_cover_pct,
  } : todayDaytime ? {
    sunshineHours: todayDaytime.sunshine_hours,
    sunshinePct: todayDaytime.sunshine_pct,
    cloudCoverPct: todayDaytime.cloud_cover_pct,
  } : null;
  // Today's wind, humidity and dew point from midnight to now (the summary's hourly rows).
  const todayAverages = calendarDayAverages(historicalDay ? null : summary?.hourly_history, summary?.local_date);
  const [showSunshineModal, setShowSunshineModal] = useState(false);
  const [showCloudCoverModal, setShowCloudCoverModal] = useState(false);
  const [showWindModal, setShowWindModal] = useState(false);
  const [showHumidityModal, setShowHumidityModal] = useState(false);
  const [showDewPointModal, setShowDewPointModal] = useState(false);
  const [metarModalData, setMetarModalData] = useState<any>(null);
  const [metarModalIsDay, setMetarModalIsDay] = useState<boolean>(true);
  const [metarModalLabel, setMetarModalLabel] = useState<string | undefined>(undefined);
  const [metarModalSkyNote, setMetarModalSkyNote] = useState<string | null>(null);

  // After the data loads, scroll to the right
useEffect(() => {
  if (hourlyScrollRef.current && summary?.hourly_history.length) {
    hourlyScrollRef.current.scrollLeft = hourlyScrollRef.current.scrollWidth;
  }
}, [summary?.hourly_history]);
  
  const loading = !hasSummary && !observationRequest.data && !recent?.today.now?.value;
  // Sky on: mount the sky once the card has painted; past days scrub the hero temperature.
  const sky = skyFlag();
  const [skyReady, setSkyReady] = useState(false);
  const [scrub, setScrub] = useState<ScrubSample | null>(null);
  useEffect(() => (sky.on && !loading ? afterPaint(() => setSkyReady(true)) : undefined), [sky.on, loading]);

  // Live NWS observation for the Today hero (H/L and the day tiles stay on our data).
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Radar at the station's grid cell (NOAA MRMS); it only adjusts the one "now" below.
  const [radarNow, setRadarNow] = useState<{ stationId: string; radar: RadarNow } | null>(null);
  useEffect(() => {
    if (historicalDay) return;
    let active = true;
    const loadRadar = () => fetchRadarNow(hourlyId).then(radar => { if (active) setRadarNow({ stationId: hourlyId, radar }); });
    loadRadar();
    const radarRefresh = setInterval(loadRadar, 2 * 60 * 1000);
    const tick = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => { active = false; clearInterval(tick); clearInterval(radarRefresh); };
  }, [hourlyId, historicalDay]);

  // Snowfall (nearby observers + NOAA analysis) for the past day shown, or for yesterday on Today.
  const todayDate = !historicalDay && summary?.timezone ? localDate(summary.timezone) : null;
  const combined = recent?.local_date === todayDate ? recent : null;
  // Combined readings can fill gaps, but never replace the selected day's observations.
  const shown = historicalDay && recentDay ? {
    ...recentDay,
    ...(historicalDay.high_f != null && !historicalDay.estimated?.high && { high_f: undefined, high_so_far_f: undefined }),
    ...(historicalDay.low_f != null && !historicalDay.estimated?.low && { low_f: undefined, low_so_far_f: undefined }),
    ...(historicalDay.precip_in != null && !historicalDay.estimated?.rain && { precip_in: undefined, precip_so_far_in: undefined }),
    ...(historicalDay.dominant_condition && { condition: undefined }),
    ...(historicalDay.avg_wind_mph != null && { wind_mph: undefined }),
  } : historicalDay ? undefined : combined?.today;
  const snowEnd = historicalDay?.local_date ?? todayDate ?? undefined;
  const snowDate = historicalDay?.local_date ?? (todayDate && addDays(todayDate, -1));
  const evidence = useSnowEvidence(stationId, hourlyId, snowEnd && addDays(snowEnd, -13), snowEnd, !historicalDay);
  // A recent station observation may arrive before the daily analysis is refreshed.
  const reported = shown?.snow_in;
  const stationSnow = reported?.status === 'measured' && (!reported.source || reported.source.station_id === stationId)
    ? reported : null;
  const snowfall = evidence?.snowfall;
  const preferReport = stationSnow && (stationSnow.trace || stationSnow.value != null) &&
    snowfall?.days.some(day => day.date === snowEnd && (day.source === 'nohrsc' || day.source === 'observers'));
  const [showSnowfallModal, setShowSnowfallModal] = useState(false);
  const closeSnowfallModal = useCallback(() => setShowSnowfallModal(false), []);
  const [todayAmounts, setTodayAmounts] = useState<{ kind: 'precip' | 'snow'; detail: ForecastDetail } | null>(null);
  const closeTodayAmounts = useCallback(() => setTodayAmounts(null), []);
  const snowLoaded = !!snowfall;
  const snowDay = snowfall?.days.find(d => d.date === snowDate) ?? null;

  // Today: snow so far (estimated, computed on read), and yesterday's estimate until its measured value is in.
  const [soFarToday, setSoFarToday] = useState<SnowSoFar | null>(null);
  // Reuse the NWS grid cache for all three Today modals.
  const [todayForecast, setTodayForecast] = useState<{ key: string; detail: ForecastDetail } | null>(null);
  const nowHourLocal = summary?.timezone ? stationHour(nowMs, summary.timezone) : null;
  useEffect(() => {
    if (!todayDate || !stationId) return;
    let active = true;
    const key = `${stationId}|${todayDate}`;
    getForecastDetail(stationId, todayDate)
      .then(detail => {
        if (!active) return;
        setTodayForecast({ key, detail });
      })
      .catch(() => { if (active) setTodayForecast(null); });
    return () => { active = false; };
  }, [stationId, todayDate, nowHourLocal]);
  const [soFarYesterday, setSoFarYesterday] = useState<SnowSoFar | null>(null);
  useEffect(() => {
    if (!todayDate || !stationId) return;
    let active = true;
    const load = () => fetchSnowSoFar(stationId)
      .then(data => { if (active) setSoFarToday(data); })
      .catch(() => { if (active) setSoFarToday(null); });
    load();
    const refresh = setInterval(load, 10 * 60 * 1000);
    return () => { active = false; clearInterval(refresh); };
  }, [stationId, todayDate]);
  const needYesterdayEstimate = !historicalDay && snowLoaded && !snowDay;
  useEffect(() => {
    if (!needYesterdayEstimate || !snowDate || !stationId) return;
    let active = true;
    fetchSnowSoFar(stationId, snowDate)
      .then(data => { if (active) setSoFarYesterday(data); })
      .catch(() => { if (active) setSoFarYesterday(null); });
    return () => { active = false; };
  }, [needYesterdayEstimate, stationId, snowDate]);
  const yesterdaySoFar = soFarYesterday?.station_id === stationId && soFarYesterday.date === snowDate ? soFarYesterday : null;
  const todaySoFar = soFarToday?.station_id === stationId && soFarToday.date === todayDate ? soFarToday : null;

  
  const { current, last_24h } = summary;
  const displayName = place?.label || stationName || summary.station_name || stationId;
  const station = historicalDay ? historicalDay.station_name : stationName || summary.station_name;
  const past = historicalDay?.pastSources;
  const historyLabel = stationCaption(stationId, past?.historyName ?? stationName);
  const source = historicalDay ? historyLabel : place ? stationCaption(stationId, station) : null;
  const liveSource = nowStation?.station_id === hourlyId ? nowStation : null;
  const observation = place && placeSource(place, hourlyId,
    liveSource?.name || (hourlyId === stationId ? station : summary.now_station?.name),
    liveSource, !!historicalDay);
  const nowLabel = historicalDay ? null : nowStationLabel(nowStation ?? summary.now_station);
  const today = summary.daily_history?.find(day => day.day_label === 'Today');
  // Tile values for the shown calendar day (Today: midnight to now).
  const supplied = historicalDay ? historicalDay.estimated : today?.estimated;
  const storedSnow = snowDay?.trace || snowDay?.snowfall_in != null;
  const combinedHigh = shown?.high_f ?? shown?.high_so_far_f;
  const combinedLow = shown?.low_f ?? shown?.low_so_far_f;
  const combinedRain = shown?.precip_in ?? shown?.precip_so_far_in;
  const estimates = supplied ? { ...supplied } : null;
  if (estimates) {
    if (reading(combinedHigh) != null) delete estimates.high;
    if (reading(combinedLow) != null) delete estimates.low;
    if (reading(combinedRain) != null || combinedRain?.trace) delete estimates.rain;
    if (!evidence || (historicalDay && storedSnow) || reading(shown?.snow_in) != null || shown?.snow_in?.trace) delete estimates.snow;
  }
  const rainSource = estimates?.rain;
  const hourlyRain = !historicalDay ? last_24h.estimated?.rain?.text : undefined;
  const precipContext = historicalDay && precipitationContext(historicalDay);
  const pastTiles = historicalDay && historicalTileDetails(historicalDay);
  const high = estimates?.high ? undefined : combinedHigh;
  const low = estimates?.low ? undefined : combinedLow;
  const rain = rainSource ? undefined : combinedRain;
  const pastCondition = shown?.condition?.status ? displayField(shown.condition, '') : historicalDay?.dominant_condition;
  // Do not credit a different combined observation when displaying a labelled day value.
  const firstHour = !historicalDay && nowHourLocal === 0;
  const beforeCloudAverage = !historicalDay && nowHourLocal != null && nowHourLocal < 9;
  const daylight = selectDaylight(historicalDay ? historicalDay.sunshine : summary.sunshine,
    historicalDay?.station_id ?? hourlyId, tileDate);
  const sunWait = historicalDay ? null : sunshineWait(daylight, nowMs, summary.timezone, summary.sun_times?.sunrise);
  const reportedDay = estimates && Object.keys(estimates).length && tileDate ? { ...shown, date: tileDate, estimates,
    ...(estimates.high && {high_f:undefined, high_so_far_f:undefined}),
    ...(estimates.low && {low_f:undefined, low_so_far_f:undefined}),
    ...(estimates.rain && {precip_in:undefined, precip_so_far_in:undefined}),
    ...(estimates.snow && {snow_in:undefined}),
  } : shown;
  const effectiveDay = reportedDay && {
    ...reportedDay,
    ...(firstHour && {wind_mph: undefined, humidity_pct: undefined}),
    ...((sunWait || !hasSummary) && {sunshine: undefined}),
  };
  const note = effectiveDay && nearbyNote(effectiveDay);
  const reportingNotice = historicalDay && !historicalDay.has_observations && !storedSnow && pastTiles && reading(high) == null && reading(low) == null && stationNotice(historicalDay, pastTiles.noTemperature);
  const precipText = pastTiles ? pastTiles.precipText
    : precipLabel(today?.precip_in, !!todayDate && evidence?.precipTraces.has(todayDate));
  const dayWindMph = historicalDay ? historicalDay.avg_wind_mph : todayAverages.windMph;
  const dayHumidity = historicalDay ? last_24h.avg_humidity_pct : todayAverages.humidityPct;
  const dayDewPoint = historicalDay ? last_24h.avg_dewpoint_f : todayAverages.dewpointF;  // Hero source: the live NWS observation when it is current, else our latest row.
  // One "now" for Today: the hero, the scrubber's Now hour, the sky and the snowfall card all read
  // this one report (the live NWS one unless our own latest report is newer). Same report, same time.
  const liveCandidate = observationRequest.data ?? null;
  const live = liveCandidate && preferLiveReport(liveCandidate, current, nowMs) ? liveCandidate : null;
  const radar = radarNow?.stationId === hourlyId ? radarNow.radar : null;
  // NWS grid sky cover (all levels) for the current hour, from the live observation's context: an
  // ASOS report's CLR/FEW/SCT can miss cloud above the ceilometer's 12,000 ft (allLevelSky.ts).
  const gridSkyPct = liveCandidate ? gridCoverAt(liveCandidate.hourly_context, nowMs) : null;
  const now = historicalDay ? null : nowConditions(live, current, nowMs, radar,
    instant => formatStationClock(instant, summary.timezone), gridSkyPct);
  const estimate = live ? estimateNow(live, live.hourly_context, nowMs) : null;
  // A combined report fills a missing current observation without replacing a fresher live report.
  const fallback = !live && !historicalDay && current.temp_f == null ? reading(shown?.now) : null;
  const fallbackSource = fallback && shown?.now?.source;
  const heroTemp = fallback ? fallback.temp_f : estimate ? estimate.temp_f : current.temp_f;
  const heroFeels = fallback ? fallback.feels_like_f : estimate ? estimate.feels_like_f : current.feels_like_f;
  const heroTempText = heroTemp != null ? `${Math.round(heroTemp)}°` : 'N/A';
  const todayScope = todayDate && summary.timezone && !historicalDay ? {
    date: todayDate, timezone: summary.timezone, now: nowMs,
    detail: todayForecast?.key === stationId + '|' + todayDate ? todayForecast.detail : null,
  } : undefined;
  // Only a same-day observation can extend the measured range. The hero may be an estimate.
  const reportTime = live ? Date.parse(live.observed_at) : stationReportTime(current, nowMs);
  const latestMeasured = reportTime != null && Number.isFinite(reportTime) &&
    stationLocalIso(reportTime, summary.timezone).slice(0, 10) === todayDate
    ? live?.temp_f ?? current.temp_f : null;
  const todayRange = todayHighLow(today?.high_f, today?.low_f, latestMeasured, []);
  if (!historicalDay && estimates?.high) todayRange.high = today?.high_f ?? null;
  if (!historicalDay && estimates?.low) todayRange.low = today?.low_f ?? null;
  const gaugeNote = rainSource?.method === 'low_gauge' ? rainSource.text : null;
  const shownRain = gaugeNote ? '—' : rain?.status ? displayField(rain, '″') : precipText;
  const snowRow = historicalDay ?? summary.daily_history?.find(d=>d.date===snowDate);
  const forecastSnow = preferReport ? (stationSnow.trace ? 0 : stationSnow.value) : snowDay?.trace ? 0 : snowDay?.snowfall_in ??
    (supplied?.snow ? reading(shown?.snow_in) : null) ??
    (estimates?.snow ? historicalDay?.snow_in ?? null : null);
  const labelledSnow = !evidence || storedSnow ? undefined : historicalDay ? estimates?.snow : snowRow?.estimated?.snow;
  const heroSky = fallback ? fallback.sky_code : now ? now.skyCode : current.sky_code;
  const heroWx = fallback ? fallback.wx_code : now ? now.wxCode : current.wx_code;
  const heroCondition = fallback ? fallback.condition : now ? now.label : current.condition;
  const liveCard = historicalDay ? null : todaySnowCard(snowDay, yesterdaySoFar, todaySoFar);
  const snowCard = snowEnd && snowfall && recentSnowCard(snowEnd, snowfall.days, !!historicalDay, liveCard);
  // The independent forecast tile below still shows forecast snow, even in the tropics.
  const rareSnow = shown?.snow_in?.status === 'almost_never_snows';
  const showObservedSnow = !rareSnow || snowDay?.trace || (snowDay?.snowfall_in ?? 0) > 0 ||
    (snowRow?.snow_in ?? 0) > 0 || (soFarToday?.nohrsc_in ?? 0) >= 0.1;
  const publishedSnow = evidence && historicalDay && showPublishedSnow(historicalDay, !!storedSnow);
  const samePastStation = hourlyId === stationId && historicalDay?.has_observations;
  const publishedFields = past?.published.filter(field => field !== 'snow' || publishedSnow);
  const useCombinedSnow = shown?.snow_in?.status && snowCard && (
    historicalDay
      ? !(storedSnow && (snowDay?.source === 'station' || snowDay?.source === 'nohrsc' || snowDay?.source === 'observers' || supplied?.snow))
      : !snowCard.estimate && snowCard.amount === 'Not reported yet'
  );
  const wind = heroWind(live, current);
  const gust = currentGust(live, wind.mph, current.wind_gust_mph);
  const heroWindMph = fallback ? fallback.wind_mph : wind.mph;
  const heroWindDir = fallback ? fallback.wind_direction_deg : wind.directionDeg;
  // Sky on: the hero follows the scrubbed hour (Today's "Now" keeps the live values).
  const hourHero = sky.on && scrub && scrub.kind !== 'now' ? scrub : null;
  const deg = (v: number | null | undefined) => (v != null ? `${Math.round(v)}°` : '--');
  const dbObservedAt = historicalDay ? null : metarObservedAt(current.metar_raw, nowMs);
  const sunText = daylight && daylightText(daylight, !historicalDay, nowMs);
  const missingSun = summaryRequest.phase === 'failed' ? 'Unavailable' : 'Pending';
  const sunDetail = !hasSummary ? '' : sunWait ? (sunWait.before ? 'Not up yet' : 'Check back') : shown?.sunshine?.status ? sunshineDetail(shown.sunshine) : sunText?.detail;
  const sunHours = sunText ? sunText.total : sunshineStats?.sunshineHours;
  const sunHeadline = sunshineHeadline(sunHours);
  const notice = historicalDay ? null : hourlyNotice(nowMs, dbObservedAt, current.hours_ago,
    live?.observed_at, summary.timezone, summary.today_daytime, !!daylight);
  const noReading = !fallback && reportTime == null && current.hours_ago == null;
  const observedLine = fallback && Number.isFinite(Date.parse(fallback.observed_at))
    ? 'as of ' + formatStationClock(Date.parse(fallback.observed_at), summary.timezone)
    : noReading ? 'No current reading from this station' : heroFooter(estimate, nowMs, dbObservedAt, instant => formatStationClock(instant, summary.timezone))
    ?? `as of ${formatObservedTime(current.observed_at, current.hours_ago)}`;
  const openCurrentMetar = () => {
    if (fallback && fallbackSource) {
      setMetarModalLabel(fallback.condition ?? undefined);
      setMetarModalSkyNote(null);
      setMetarModalData({
        ...fallback, station_id: fallbackSource.station_id,
        observed_at: stationLocalIso(Date.parse(fallback.observed_at), summary.timezone),
        wind_speed_mph: fallback.wind_mph, metar_raw: null, pressure_in: null, pressure_trend: null, precip_in: null,
      });
      setMetarModalIsDay(summary.sun_times?.is_day ?? true);
      setShowConditions(true);
      return;
    }
    // Our latest report as one observation: codes, label and time from its own METAR (the row's
    // hour-combined codes can describe an earlier special), matching the hero when it is the same report.
    // Its sky with the same all-level analysis as the hero (noted in the modal when it applies).
    const own = withAllLevelSky(stationReport(current, nowMs), metarSkySensorLimited(current.metar_raw), gridSkyPct, skyLabel);
    setMetarModalLabel(own.label ?? undefined);
    setMetarModalSkyNote(own.skyAnalysis ? SKY_ANALYSIS_NOTE : null);
    setMetarModalData({
      station_id: hourlyId,
      observed_at: own.observedAt != null ? stationLocalIso(own.observedAt, summary.timezone) : current.observed_at,
      metar_raw: current.metar_raw ?? null,
      temp_f: current.temp_f,
      dewpoint_f: current.dewpoint_f ?? null,
      humidity_pct: current.humidity_pct,
      pressure_in: current.pressure_in ?? null,
      pressure_trend: current.pressure_trend ?? null,
      wind_speed_mph: current.wind_mph,
      wind_gust_mph: current.wind_gust_mph,
      wind_direction_deg: current.wind_direction_deg ?? null,
      sky_code: own.skyCode,
      wx_code: own.wxCode,
      visibility_mi: current.visibility_mi ?? null,
      precip_in: null,
    });
    setMetarModalIsDay(summary.sun_times?.is_day ?? true);
    setShowConditions(true);
  };
  const openTemperatureModal = (feelsLike = false) => {
    setTodayHero(!historicalDay);
    setInitialFeelsLike(feelsLike);
    setShowHourlyChart(true);
  };
  // Today's forecast precipitation tile: the rest of today by NWS period.
  const openTodayAmounts = (kind: 'precip' | 'snow') => {
    if (!summary.timezone) return;
    getForecastDetail(stationId, localDate(summary.timezone))
      .then(detail => setTodayAmounts({ kind, detail }))
      .catch(() => setTodayAmounts(null));
  };
  // Half-cards and other tiles that open a modal: button semantics on a card.
  const opens = (open: () => void, title: string) => ({
    role: 'button' as const, tabIndex: 0, title, onClick: open,
    onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } },
  });
  
  // ----------------------------------------------------------------
  // Render - Two Cards
  // ----------------------------------------------------------------
  const thread = records?.station_id === stationId ? threadedRecord(records.record_source) : null;
  const sameStation = !historicalDay && !fallback && observation && hourlyId === stationId && records?.station_id === hourlyId;
  const credit = sameStation
    ? observation.replace(/^Observed at /, 'Weather and records from ').replace('Burbank Glendale Pasadena (KBUR)', 'Burbank (KBUR)')
    : observation;
  const badge = historicalDay && dayRecordBadge(historicalDay.record_source, historicalDay.local_date);
  const dashboard = (
    <div className={`summary-cards-wrapper ${darkMode ? 'dark' : ''}`}
      data-recent={recentKey ? true : undefined}
      onClickCapture={historicalDay ? event => {
        if (!(event.target instanceof Element) || !event.target.closest('.reading-est, .sources-open, .weather-sources, .sky-scrubber, .sky-motion, .snowfall-tile, .snowfall-modal-overlay, .current-temp, .feels-meter-value, .temp-band-wrapper, [data-historical-modal="conditions"], .condition-modal-overlay, .metar-modal-overlay, .hourly-modal-overlay, [data-historical-modal="wind"], .wind-modal-overlay, [data-historical-modal="precip"], .precip-modal-overlay, [data-historical-modal="clouds"], .cloudcover-modal-overlay, [data-historical-modal="humidity"], .humidity-modal-overlay, [data-historical-modal="dewpoint"], .dewpoint-modal-overlay, [data-historical-modal="sunshine"], .sunshine-modal-overlay')) event.stopPropagation();
      } : undefined}
      onKeyDownCapture={historicalDay ? event => {
        if (event.target instanceof Element && event.target.closest('.reading-est, .sources-open, .weather-sources, .sky-scrubber, .sky-motion, .snowfall-tile, .snowfall-modal-overlay, .feels-meter-value, [data-historical-modal], .condition-modal-overlay, .metar-modal-overlay, .hourly-modal-overlay, .wind-modal-overlay, .precip-modal-overlay, .cloudcover-modal-overlay, .humidity-modal-overlay, .dewpoint-modal-overlay, .sunshine-modal-overlay')) return;
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); }
      } : undefined}>
      {historicalDay && moistureError && <p className="section-label" role="alert">
        Humidity and dew point could not be loaded: {moistureError}. Open either statistic to retry.
      </p>}
      
      {/* ============================================================
          CARD 1: Current Conditions
          ============================================================ */}
      <div className={`summary-card current-card ${darkMode ? 'dark' : ''}`}>
        {/* Header: Station name + time */}
        <div className={past ? "summary-header place-header" : badge ? "summary-header with-record-source" : place || nowLabel || recentKey || shown ? "summary-header place-header" : "summary-header"}>
          <h2 className="station-name" title={locationCalendarView ? displayName : undefined}>{displayName}</h2>
          {badge && <span className="day-record-source">{badge}</span>}
          {past && <>
            {!samePastStation && historicalDay?.has_observations && (!publishedFields?.length || hourlyId !== stationId || historicalDay.coverage.hourly_observation_count > 0) &&
              <div className="station-source">Observations from {stationCaption(hourlyId, station)}.</div>}
            {!!publishedFields?.length && <div className="station-source">24-hour reading from {historyLabel} for {publishedFields.join(', ')}.</div>}
            {!!past.calendar.length && <div className="station-source">From {historyLabel} for {past.calendar.join(', ')}.</div>}
            <div className="station-source">{samePastStation ? 'Weather, records' : snowDay?.source === 'station' ? 'Snowfall, records' : 'Records'} and normals from {historyLabel}.</div>
          </>}
          {!past && !badge && (fallbackSource ? <div className="station-source">{nowStationLabel(fallbackSource)}</div> : credit ? <div className="station-source">{credit}</div> : nowLabel && <div className="now-station-note" style={{ fontSize: '0.8em', opacity: 0.8 }}>{nowLabel}</div>)}
          {sources?.(effectiveDay, fallbackSource ?? nowStation ?? summary.now_station)}
          {(note || recentKey) && <small className="station-source recent-note">{note}</small>}
        </div>
        
        {!historicalDay && <SectionStatus section={observationRequest} name="live conditions" quiet={!noReading} />}
        {/* Current conditions: Temp + Icon side by side */}
        {!hasSummary && noReading ? null : reportingNotice && hourHero?.tempF == null ? (
          <p className="day-no-observations">{reportingNotice}</p>
        ) : (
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
  title={historicalDay ? "View the day's temperatures" : 'View hourly forecast'}
>
  {hourHero ? deg(hourHero.tempF)
    : historicalDay
      ? high?.status ? displayField(high, '°') : historicalDay.high_f !== null ? `${Math.round(historicalDay.high_f)}°` : '--'
      : heroTempText}
</div>
        {sky.on && scrub ? <div className="sky-scrub-time">{scrub.caption}</div>
          : historicalDay ? <div className="sky-scrub-time" style={estimates?.high ? {color:"inherit"} : undefined}>Day high <EstimateLabel source={estimates?.high}/></div> : null}
        {!historicalDay && <div className="feels-like" data-observed-extrema
          style={{ marginTop: 0, whiteSpace: 'normal' }}
          title="Today's high and low so far">
          H: {high?.status ? displayField(high, '°') : todayRange.high != null ? `${Math.round(todayRange.high)}°` : '--'}<EstimateLabel source={estimates?.high}/>{'  '}
          L: {low?.status ? displayField(low, '°') : todayRange.low != null ? `${Math.round(todayRange.low)}°` : '--'}<EstimateLabel source={estimates?.low}/>
        </div>}
        {historicalDay ? <>
          <div className="feels-like" data-observed-extrema style={{ marginTop: 0, whiteSpace: 'pre' }}>
            H: {high?.status ? displayField(high, '°') : historicalDay.high_f !== null ? `${Math.round(historicalDay.high_f)}°` : '--'}<EstimateLabel source={estimates?.high}/>{'  '}
            L: {low?.status ? displayField(low, '°') : historicalDay.low_f !== null ? `${Math.round(historicalDay.low_f)}°` : '--'}<EstimateLabel source={estimates?.low}/>
          </div>
        </> : null}


        </div>

          
          {/* Right: Icon + Wind */}
          <div className="current-right">
{historicalDay && pastCondition && <div className="weather-icon-container clickable" data-historical-modal="conditions" onClick={() => setShowConditionSummary24H(true)} title="Weather between 8 AM and 6 PM. Tap for this day's conditions.">
  {hourHero
    ? getWeatherIcon(hourHero.skyCode, hourHero.wxCode, 56, hourHero.isDay, 'weather-icon')
    : shown?.condition?.status ? getHistoricalConditionIcon(pastCondition) : historicalDay.daytime_condition
      ? getWeatherIcon(historicalDay.daytime_condition.sky_code, historicalDay.daytime_condition.wx_code, 56, true, 'weather-icon')
      : getHistoricalConditionIcon(historicalDay.dominant_condition ?? null)}
  <span className="condition-label">{hourHero ? hourHero.label ?? 'No report' : pastCondition}</span>
  {!hourHero && !shown?.condition && daytimeSecondary(pastDaytime) && <span className="condition-note">{daytimeSecondary(pastDaytime)}</span>}
</div>}
{!historicalDay && (!noReading || hourHero) && <>
<div
  className="weather-icon-container clickable"
  role="button" tabIndex={0} aria-label="View current conditions"
  onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openCurrentMetar()}}}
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
            <div className="wind-display clickable" data-historical-modal="wind" {...opens(() => setShowWindModal(true),
                !hourHero && !historicalDay && wind.observedAt && live && wind.observedAt !== live.observed_at
                  ? `Wind from the ${formatStationClock(Date.parse(wind.observedAt), summary.timezone)} report (the latest had none). Tap for the hourly wind.`
                  : 'View the hourly wind')}>
              <Wind size={14} className="wind-icon" />
              <span className="wind-speed">
                {hourHero
                  ? windText(hourHero.windMph, hourHero.windDir)
                  : historicalDay
                    ? shown?.wind_mph?.status ? displayField(shown.wind_mph, ' mph') : windText(historicalDay.avg_wind_mph)
                    : windText(heroWindMph)}
              </span>
              {historicalDay?.avg_wind_mph != null && !hourHero && <span>AVG</span>}
            </div>
          </div>
                  {/* Centered timestamp */}
        
        </div>
        
        )}
        {/* Feels-like thermometer: Today always (follows the scrubber), past days for a scrubbed hour. */}
        {(hourHero ? hourHero.feelsLikeF : heroFeels) != null && (!historicalDay || hourHero) && <FeelsLikeMeter feelsLikeF={hourHero ? hourHero.feelsLikeF : heroFeels}
          onOpen={() => openTemperatureModal(true)} openTitle="View feels-like through the day" />}

        {/* Hidden, not removed, while another hour is scrubbed so the card keeps its height. */}
        {!historicalDay && (hasSummary || !noReading) && <div className="observed-time" style={hourHero ? { visibility: 'hidden' } : undefined}
          aria-hidden={hourHero ? true : undefined}>
          {observedLine}
        </div>}
      </div>

      {sky.on && skyReady && <Suspense fallback={null}>
        {historicalDay
          ? <SkyLayer mode="past" stationId={hourlyId} date={historicalDay.local_date} sunrise={historicalDay.sunrise}
              sunset={historicalDay.sunset} condition={historicalDay.dominant_condition} style={sky.style} onScrub={setScrub} />
          : <SkyLayer mode="today" stationId={hourlyId} timezone={summary.timezone} nowMs={nowMs}
              live={{ skyCode: heroSky, wxCode: heroWx, condition: heroCondition ?? null, tempF: heroTemp, feelsLikeF: heroFeels,
                windMph: heroWindMph, windDirDeg: heroWindDir }}
              sunrise={summary.sun_times?.sunrise ?? null} sunset={summary.sun_times?.sunset ?? null}
              style={sky.style} onScrub={setScrub} />}
      </Suspense>}

      {!historicalDay && <SectionStatus cardTheme={darkMode} section={summaryRequest} name="daily details" />}
      {enabled && recentKey && <SectionStatus cardTheme={darkMode} name="nearby readings" section={recentRequest} quiet />}
      {(hasSummary || combined) && <>
      {/* The shown calendar day only (Today: midnight to now), straight under the scrubber. */}
      <div className={`summary-card history-card day-tiles-card ${darkMode ? 'dark' : ''}`}>
        <div className="stats-scroll-container">
          <div className="stats-row-horizontal">
            <div className="stat-item-vertical clickable" onClick={() => setShowPrecipModal(true)} data-historical-modal="precip"
              title={historicalDay ? 'View daily precipitation' : 'Precipitation since midnight. Tap for the hourly chart.'}>
              <Droplets size={18} className="stat-icon precip-icon" />
              <span className={rain?.status && reading(rain) == null ? "stat-value recent-missing" : "stat-value"}>{shownRain}{!gaugeNote && <EstimateLabel source={rainSource}/>}</span>
              <span className="stat-label">PRECIP</span>
              {rain?.status ? rain.unverified && <small>unverified</small> : pastTiles?.precipNote && <small>{pastTiles.precipNote}</small>}
            </div>
            <div className="stat-item-vertical clickable" onClick={() => setShowSunshineModal(true)} data-historical-modal="sunshine"
              title={sunWait ? sunWait.note : sunText ? [sunText.interval, sunText.cutoff, sunText.note].filter(Boolean).join(' · ') : `Estimated sunshine, ${tileWindowLabel}. Tap for the breakdown.`}>
              <Sun size={18} className="stat-icon sunshine-icon" />
              <span className="stat-value">
                {!hasSummary ? missingSun : sunWait ? sunWait.time : shown?.sunshine?.status ? displayField(shown.sunshine, ' h') : daylight?.status === 'no_daylight' ? 'No daylight' : sunHours != null
                  ? <>{sunHeadline.value}<span style={{ fontSize: '0.7em', marginLeft: '1px' }}>{sunHeadline.unit}</span></>
                  : 'No report'}
              </span>
              <span className="stat-label">{!hasSummary ? 'SUN SO FAR' : sunWait ? 'SUNRISE' : sunText ? historicalDay ? 'SUNSHINE' : 'SUN SO FAR' : 'SUN 8–6'}</span>
              {(recentKey || sunDetail) && <small className="sun-detail">{sunDetail}</small>}
            </div>
            <div className="stat-item-vertical clickable" onClick={() => setShowWindModal(true)} data-historical-modal="wind"
              title={firstHour ? 'Current wind' : historicalDay ? 'Average wind for the day. Tap for details.' : 'Average wind since midnight. Tap for details.'}>
              <Wind size={18} className="stat-icon" style={{ color: '#0891b2' }} />
              <span className="stat-value">
                {firstHour ? heroWindMph == null ? 'Not reported' : windText(heroWindMph) : shown?.wind_mph?.status ? displayField(shown.wind_mph, ' mph') : dayWindMph != null && Math.round(dayWindMph) <= 0 ? 'Calm'
                  : dayWindMph != null
                  ? <>{Math.round(dayWindMph)}<span style={{ fontSize: '0.7em', marginLeft: '1px' }}>mph</span></>
                  : 'No report'}
              </span>
              <span className="stat-label">{firstHour ? 'WIND NOW' : 'AVG WIND'}</span>
              {!shown?.wind_mph?.status && pastTiles?.windNote && <small>{pastTiles.windNote}</small>}
            </div>
          </div>
        </div>
        {gaugeNote && <small className="reading-reason">{gaugeNote}</small>}
        {!rain?.status && precipContext && <div className="freshness-warning">{precipContext}</div>}
        {notice && <div className="freshness-warning">{notice}</div>}
      </div>

      {!historicalDay && recentKey && <Suspense fallback={null}>
        <HighPanel key={recentKey} place={recentKey} date={todayDate ?? summary.local_date} normalHigh={today?.normal_high_f}
          hour={nowHourLocal} forecast={forecastHigh(forecastRequest.data,todayDate)}
          high={estimates?.high || high?.status==='estimated' ? null : high?.status ? reading(high) : todayRange.high} />
      </Suspense>}

      {publishedSnow && historicalDay ? <div className={`summary-card snowfall-card ${darkMode ? 'dark' : ''}`}>
        <div className="snowfall-tile">
          <div className="section-label snowfall-label">Snowfall · 24-hour reading</div>
          <div className="snowfall-main">{historicalDay.published_daily?.snow_is_trace ? 'Trace' : historicalDay.snow_in?.toFixed(1) + '″'}</div>
        </div>
      </div> : !showObservedSnow ? null : labelledSnow && snowRow && (historicalDay || !snowCard || snowCard.day !== 'today') ?
        <div className={`summary-card snowfall-card ${darkMode ? 'dark' : ''}`}>
          <div className="snowfall-tile recent-snow">
            <div className="section-label snowfall-label">Snowfall{!historicalDay && ' yesterday'}</div>
            <div className="snowfall-main">
              {snowRow.snow_in == null ? '—' : snowRow.snow_in.toFixed(2)+'″'}
              <EstimateLabel source={labelledSnow} missing={snowRow.snow_in == null}/>
            </div>
            {snowCard && <button type="button" onClick={() => setShowSnowfallModal(true)}>Snowfall details</button>}
          </div>
        </div> : preferReport || (shown?.snow_in?.status && !rareSnow && !snowCard) ?
        <div className={`summary-card snowfall-card ${darkMode ? 'dark' : ''}`}>
          <div className="snowfall-tile recent-snow">
            <div className="section-label snowfall-label">Snowfall</div>
            <div className="snowfall-status">{shown?.snow_in ? displayField(shown.snow_in, '″') : '—'}</div>
          </div>
        </div> : snowCard && <SnowfallTile source={useCombinedSnow ? null : source}
        card={useCombinedSnow && shown?.snow_in
          ? { ...snowCard, amount: displayField(shown.snow_in, '″'), tag: null } : snowCard} darkMode={darkMode} onOpen={() => setShowSnowfallModal(true)} />}
      {/* Today: snow or rain still expected today (NWS); loads after paint, hidden when nothing meaningful. */}
      {!historicalDay && stationId && summary?.timezone && <ForecastPrecipTile stationId={stationId}
        date={localDate(summary.timezone)} darkMode={darkMode} onOpen={openTodayAmounts} />}

      {/* Past days: the NWS forecast captured for the day against what was measured (hidden until captured). */}
      {historicalDay && stationId && <ForecastVsMeasuredTile estimated={estimates && Object.keys(estimates).length ? estimates : null} stationId={stationId} date={historicalDay.local_date}
        measured={{ high_f: supplied?.high ? reading(combinedHigh) ?? historicalDay.high_f : historicalDay.high_f,
          low_f: supplied?.low ? reading(combinedLow) ?? historicalDay.low_f : historicalDay.low_f,
          precip_in: supplied?.rain ? reading(combinedRain) ?? historicalDay.precip_in : historicalDay.precip_in,
          precip_is_trace: supplied?.rain && rain ? !!rain.trace : precipText === 'Trace',
          snow_is_trace: preferReport ? stationSnow.trace : storedSnow ? snowDay?.trace : supplied?.snow && shown?.snow_in?.trace,
          snow_in: forecastSnow }}
        preliminary={!!historicalDay.is_preliminary} darkMode={darkMode} />}

      </>}
      {/* NWS 7-day forecast (Today only) */}
      {!historicalDay && <ForecastCard request={forecastRequest} stationId={stationId} darkMode={darkMode} />}

      {hasSummary && <>
      <div className={`summary-card history-card day-tiles-card ${darkMode ? 'dark' : ''}`}>
        <div className="stats-scroll-container">
          <div className="stats-row-horizontal">
            <div className="stat-item-vertical clickable" onClick={() => setShowCloudCoverModal(true)} data-historical-modal="clouds"
              title={`Average cloud cover, ${tileWindowLabel}. Tap for the breakdown.`}>
              <Cloud size={18} className="stat-icon cloud-icon" />
              <span className="stat-value">
                {beforeCloudAverage ? 'After 9 AM' : sunshineStats?.cloudCoverPct != null ? `${Math.round(sunshineStats.cloudCoverPct)}%` : 'No report'}
              </span>
              <span className="stat-label">CLOUDS 8–6</span>
            </div>
            <div className="stat-item-vertical clickable" onClick={() => setShowHumidityModal(true)} data-historical-modal="humidity"
              title={firstHour ? 'Current humidity' : historicalDay ? 'Average humidity for the day. Tap for details.' : 'Average humidity since midnight. Tap for details.'}>
              <Waves size={18} className="stat-icon humidity-icon" />
              <span className="stat-value">{firstHour ? current.humidity_pct == null ? 'Not reported' : Math.round(current.humidity_pct)+'%' : shown?.humidity_pct?.status ? displayField(shown.humidity_pct, '%') : dayHumidity != null ? `${Math.round(dayHumidity)}%` : 'No report'}</span>
              <span className="stat-label">{firstHour ? 'HUMIDITY NOW' : 'HUMIDITY'}</span>
            </div>
            <div className="stat-item-vertical clickable" onClick={() => setShowDewPointModal(true)} data-historical-modal="dewpoint"
              title={firstHour ? 'Current dew point' : historicalDay ? 'Average dew point for the day. Tap for details.' : 'Average dew point since midnight. Tap for details.'}>
              <FaThermometerHalf size={18} className="stat-icon dewpoint-icon" />
              <span className="stat-value">{firstHour ? current.dewpoint_f == null ? 'Not reported' : Math.round(current.dewpoint_f)+'°' : dayDewPoint != null ? `${Math.round(dayDewPoint)}°` : 'No report'}</span>
              <span className="stat-label">{firstHour ? 'DEW PT NOW' : 'DEW PT'}</span>
            </div>
          </div>
        </div>
      </div>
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
          station_id: hourlyId,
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
        setMetarModalLabel(undefined);
        setMetarModalSkyNote(skyNoteFor(hour.sky_source));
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
      <span className={`hourly-temp${hour.estimated ? ' hourly-estimated' : ''}`} title={hour.estimated ? 'Estimated from the hours before and after (no report this hour)' : undefined}>
        {hour.temp_f != null ? estLabel(`${Math.round(hour.temp_f)}°`, hour.estimated) : '--'}
      </span>
    </div>
  );
})}
          </div>
        </div>
        
      </div>}
    
{/* ============================================================
    CARD 5 & 6: Half-width cards - Averages & Records
    NOTE: Add to imports at top of file: 
    import { LuTrendingUp, LuTrendingDown } from 'react-icons/lu';
    ============================================================ */}

{/* Half-width cards container */}
{!historicalDay && <>
<div className="half-cards-row">
  
  {/* CARD 5: Averages (vs Normal) */}
  <div className={`summary-card half-card averages-card clickable ${darkMode ? 'dark' : ''}`} {...opens(() => openTemperatureModal(), "View today's temperatures")}>
    
    {(() => {
      const today = summary.daily_history?.find(d => d.day_label === "Today");
      
      if (!today || today.normal_high_f == null || today.normal_low_f == null) {
        return <div className="no-data">Normal data unavailable</div>;
      }
      
      const actualAvg = today.avg_temp_f ?? 
        (today.high_f != null && today.low_f != null
          ? (today.high_f + today.low_f) / 2 
          : null);
      const normalAvg = (today.normal_high_f + today.normal_low_f) / 2;
      const waiting = !historicalDay && (nowHourLocal == null || nowHourLocal < JUDGMENT_HOUR);
      const deviation = !waiting && actualAvg !== null ? Math.round(actualAvg - normalAvg) : null;
      const isWarmer = deviation !== null && deviation > 0;
      const isColder = deviation !== null && deviation < 0;
      
      // Format today's date as "Jan 28"
      const cityDate = today.date || summary.local_date || todayDate;
      const dateStr = cityDate ? new Date(cityDate.slice(0,10) + 'T12:00:00Z')
        .toLocaleDateString('en-US', { timeZone:'UTC', month:'short', day:'numeric' }) : '';
      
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
            {waiting ? Math.round(normalAvg)+'°' : deviation !== null
              ? `${deviation > 0 ? '+' : ''}${deviation}°` 
              : '--'}
          </div>
          
          {/* Line 3: above/below average */}
          <div className="averages-label">
            {waiting ? 'Normal average' : deviation === null ? 'average' :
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
  <div className={`summary-card half-card precip-card clickable ${darkMode ? 'dark' : ''}`} {...opens(() => setShowPrecipModal(true), 'View hourly precipitation')}>
    
    {(() => {
      const today = summary.daily_history?.find(d => d.day_label === "Today");
      const todayPrecip = rain?.status ? reading(rain) : today?.precip_in;
      const sevenDayPrecip = weekPrecip(summary.daily_history);
      const hasPrecipToday = todayPrecip != null && todayPrecip >= 0.01;
      
      return (
        <div className="precip-content">
          {/* Line 1: Icon + PRECIPITATION title */}
          <div className="precip-title-row">
            <Droplets className={`precip-title-icon ${hasPrecipToday ? 'active' : ''}`} size={14} />
            <span className="precip-title">PRECIPITATION</span>
          </div>
          
          {/* Line 2: Today's precip value */}
          <div className={`precip-value ${rain?.status && reading(rain) == null ? "recent-missing" : ""} ${hasPrecipToday ? 'active' : ''}`}>
            {shownRain}{!gaugeNote && <EstimateLabel source={rainSource}/>}
            {rain?.unverified && <small> unverified</small>}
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
            {gaugeNote && sevenDayPrecip == null ? '—' : precipLabel(sevenDayPrecip, summary.daily_history?.some(d => evidence?.precipTraces.has(d.date)))}
            <EstimateLabel source={estimateSources((summary.daily_history ?? []).filter(d => sevenDayPrecip != null || d.precip_in == null), 'rain')} missing={sevenDayPrecip == null}/>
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

  const hasSnowYesterday = !!snowDay?.trace || (snowDay?.snowfall_in ?? 0) > 0;
  const weekStart = snowEnd && addDays(snowEnd, -6);
  const gaps = evidence && weekStart && snowEnd ? snowGaps(snowfall?.days ?? [], summary.daily_history ?? [], weekStart, snowEnd) : [];
  const showSnowCard = (showObservedSnow || snowfall?.days.some(d => d.date >= (weekStart ?? "") && (d.trace || (d.snowfall_in ?? 0) > 0))) && (!!snowCard || !!labelledSnow || gaps.length > 0 ||
    (!!snowRow?.estimated?.snow && hasSnowYesterday));
  const weekDays = [...(snowfall?.days ?? []), ...gaps.map(d => ({ date: d.date, trace: false, snowfall_in: d.snow_in }))];
  const weekSnow = weekStart && snowEnd && weekDays.length ? snowTotalText(weekDays, weekStart, snowEnd, true) : 'Not reported yet';
  const yesterdayAmount = !storedSnow && snowCard && snowCard.day === 'yesterday' && snowCard.estimate
    ? snowCard.amount + ' est.' : snowDay ? snowAmount(snowDay) : 'No report';

  return (
    <div className="half-cards-row">
      
      {/* Snow Card - conditional */}
      {showSnowCard && (
        <div className={`summary-card half-card snow-card clickable ${darkMode ? 'dark' : ''}`}
          {...opens(() => setShowSnowfallModal(true), 'View snowfall details')}>
          <div className="snow-content">
            <div className="snow-title-row">
              <Snowflake className={`snow-title-icon ${hasSnowYesterday ? 'active' : ''}`} size={14} />
              <span className="snow-title">SNOWFALL{source && <> · {stationId}</>}</span>
            </div>
            
            <div className={`snow-value ${hasSnowYesterday ? 'active' : ''}`}>
              {labelledSnow && snowRow?.snow_in != null ? snowRow.snow_in.toFixed(2)+'″' : yesterdayAmount}
              <EstimateLabel source={labelledSnow}/>
            </div>
            
            <div className="snow-label">
              yesterday
            </div>
            
            <div className="snow-date">
              Past 7 Days
            </div>
            
            <div className="snow-total">
              {weekSnow}<EstimateLabel source={estimateSources(gaps, 'snow')}/>
            </div>
          </div>
        </div>
      )}

{/* Wind Card */}
<div className={`summary-card half-card wind-card clickable ${!showSnowCard ? 'wind-card-expanded' : ''} ${darkMode ? 'dark' : ''}`} {...opens(() => setShowWindModal(true), 'View the hourly wind')}>

  {/* Top section: speed + compass side by side */}
  <div className="wind-content">
    <div className="wind-info">
      <div className="wind-title-row">
        <Wind className="wind-title-icon" size={14} />
        <span className="wind-title">WIND</span>
      </div>

      <div className="wind-speed-main">
        {wind.mph != null && Math.round(wind.mph) <= 0 ? 'Calm'
          : wind.mph != null ? (
          <>
            {Math.round(wind.mph)}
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

        {wind.directionDeg != null ? (
          <div 
            className="compass-pointer"
            style={{ transform: `rotate(${wind.directionDeg}deg)` }}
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
        {wind.directionDeg != null
          ? getWindDirection(wind.directionDeg)
          : '--'}
      </div>
    </div>
  </div>

  {/* Bottom section: gusts summary */}
  <div className="wind-gusts-summary">
    <div className="wind-gusts">
      gusts {gust != null
        ? `${Math.round(gust)} mph`
        : 'not reported'}
    </div>
    <div className="wind-max-gusts">
      24h max gusts {last_24h.max_gust_mph != null
        ? `${Math.round(last_24h.max_gust_mph)} mph`
        : 'not reported'}
    </div>
  </div>
  
</div>
      
    </div>
  );
})()}

</>}
</>}

{/* Records load independently of the summary. */}
{!historicalDay && <>
<SectionStatus cardTheme={darkMode} section={recordsRequest} name="records" />
{thread && (
  <div className="records-source">
    <strong>{sameStation && thread.start ? 'Area records since '+thread.start.slice(0,4) : thread.title}</strong>
    <small>{thread.info}</small>
  </div>
)}
{!sameStation && !thread && records && source && records.station_id === stationId &&
  <div className="station-source records-station">Records from {source}</div>}
{/* Records Cards Row */}
{records?.note ? <p role="status">{records.note}</p> : records?.daily && records.monthly && (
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
              {records.not_enough_history?.high ? <small className="reading-reason">{records.not_enough_history.high.text}</small> : <>
              <span className="record-value">
                {records.daily.record_high_f != null ? `${Math.round(records.daily.record_high_f)}°` : '--'}
              </span>
              {records.daily.record_high_year && (
                <span className="record-year">{records.daily.record_high_year}</span>
              )}</>}
            </div>
            <span className="record-separator">/</span>
            <div className="record-item low">
              {records.not_enough_history?.low ? <small className="reading-reason">{records.not_enough_history.low.text}</small> : <>
              <span className="record-value">
                {records.daily.record_low_f != null ? `${Math.round(records.daily.record_low_f)}°` : '--'}
              </span>
              {records.daily.record_low_year && (
                <span className="record-year">{records.daily.record_low_year}</span>
              )}</>}
            </div>
          </div>
        </div>
        
        <div className="records-divider" />
        
        {/* Monthly Record Row */}
        <div className="records-row">
          <div className="records-row-label">{records.month_label}</div>
          <div className="records-values">
            <div className="record-item high">
              {records.not_enough_history?.high ? <small className="reading-reason">{records.not_enough_history.high.text}</small> : <>
              <span className="record-value">
                {records.monthly.record_high_f != null ? `${Math.round(records.monthly.record_high_f)}°` : '--'}
              </span>
              {records.monthly.record_high_year && (
                <span className="record-year">{records.monthly.record_high_year}</span>
              )}</>}
            </div>
            <span className="record-separator">/</span>
            <div className="record-item low">
              {records.not_enough_history?.low ? <small className="reading-reason">{records.not_enough_history.low.text}</small> : <>
              <span className="record-value">
                {records.monthly.record_low_f != null ? `${Math.round(records.monthly.record_low_f)}°` : '--'}
              </span>
              {records.monthly.record_low_year && (
                <span className="record-year">{records.monthly.record_low_year}</span>
              )}</>}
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
        {records.not_enough_history?.[showSnowRecords ? 'snow' : 'rain'] ?
          <small className="reading-reason">{records.not_enough_history[showSnowRecords ? 'snow' : 'rain']?.text}</small> : <>
        <div className="records-row">
          <div className="records-row-label">{records.date_label}</div>
          <div className="records-values single">
            <div className="record-item">
              <span className="record-value">
                {showSnowRecords ? (
                  records.daily.record_snow_in != null ? `${records.daily.record_snow_in}"` : '--'
                ) : (
                  records.daily.record_precip_in != null ? `${records.daily.record_precip_in.toFixed(2)}"` : '--'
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
                  records.monthly.record_monthly_total_snow_in != null
                    ? `${records.monthly.record_monthly_total_snow_in}"` 
                    : '--'
                ) : (
                  records.monthly.record_monthly_total_prcp_in != null
                    ? `${records.monthly.record_monthly_total_prcp_in.toFixed(2)}"`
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
        </>}
      </div>
    </div>
    
  </div>
  
)}

 </>}
      {/* Hourly Chart Modal */}
      {showHourlyChart && <Suspense fallback={null}><HourlyChartModal todayScope={todayScope}
        filterDate={historicalDay?.local_date}
        publishedStationId={publishedStationId}
        timezone={historicalDay?.timezone ?? summary.timezone ?? undefined}
        todayHero={todayHero && !historicalDay}
        initialFeelsLike={initialFeelsLike && !historicalDay}
        stationId={hourlyId}
        stationName={displayName}
        darkMode={darkMode}
        isOpen={showHourlyChart}
        onClose={() => setShowHourlyChart(false)}
      /></Suspense>}

      {/* Condition History Modal */}
      {showConditionHistory && <Suspense fallback={null}><ConditionHistoryModal
        stationId={hourlyId}
        darkMode={darkMode}
        stationDate={tileDate}
        isOpen={showConditionHistory}
        onClose={() => setShowConditionHistory(false)}
        getWeatherIcon={getWeatherIcon}
        sunTimes={summary.sun_times}
      /></Suspense>}

    {showConditions && <Suspense fallback={null}><Conditions
      city={displayName} station={fallbackSource?.station_id && fallback ? fallbackSource.station_id : (liveSource?.name || summary.station_name || hourlyId) + ' (' + hourlyId + ')'}
      date={todayDate ?? summary.local_date ?? ''} hours={summary.hourly_history}
      temperature={hourHero ? deg(hourHero.tempF) : heroTempText}
      feels={hourHero ? hourHero.feelsLikeF : heroFeels} condition={hourHero ? hourHero.label : heroCondition}
      now={metarModalData} isDay={hourHero ? hourHero.isDay : summary.sun_times?.is_day ?? true}
      time={hourHero ? hourHero.caption : observedLine} raw={metarModalData?.metar_raw}
      high={high?.status ? reading(high) : todayRange.high} normal={firstHour ? null : today?.normal_high_f}
      records={records?.note ? null : records?.daily}
      close={()=>{setShowConditions(false); setMetarModalData(null)}} />
    </Suspense>}
      {/* METAR Modal */}
    {showMetarModal && <Suspense fallback={null}><MetarModal
      stationId={hourlyId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showMetarModal}
              onClose={() => {
          setShowMetarModal(false);
          setMetarModalData(null);
        }}
      isDay={metarModalIsDay}
      conditionLabel={metarModalLabel}
      radarNote={historicalDay ? null : now?.radar.text ?? null}
      skyNote={historicalDay ? null : metarModalSkyNote}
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
    {showPrecipModal && <Suspense fallback={null}><HourlyPrecipModal rainSource={hourlyRain} todayScope={todayScope}
      stationId={hourlyId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showPrecipModal}
      onClose={() => setShowPrecipModal(false)}
      stationDate={tileDate}
      filterDate={historicalDay?.local_date}
      historicalDay={historicalDay}
    /></Suspense>}

    {/* Condition Summary 24H Modal */}
    {showConditionSummary24H && <Suspense fallback={null}><ConditionSummary24HModal rainSource={hourlyRain}
      key={historicalDay ? `${stationId}:${historicalDay.local_date}` : 'live-conditions'}
      stationId={hourlyId}
      stationName={displayName}
      darkMode={darkMode}
      stationDate={tileDate}
      isOpen={showConditionSummary24H}   // <-- Change this
      onClose={() => setShowConditionSummary24H(false)}
      timezone={summary.timezone ?? 'America/New_York'}
      historicalDay={historicalDay}
    /></Suspense>}

    {/* Sunshine Modal */}
    {showSunshineModal && <Suspense fallback={null}><SunshineModal
      daylight={daylight}
      sunText={sunText}
      waitNote={hasSummary ? sunWait?.note : summaryRequest.phase === 'failed' ? 'Daylight information is unavailable. Retry daily details.' : 'Waiting for daylight information.'}
      stationId={hourlyId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showSunshineModal}
      onClose={() => setShowSunshineModal(false)}
      sunTimes={summary.sun_times}
      filterDate={historicalDay?.local_date}
      historicalDay={historicalDay}
      windowDate={tileDate}
      windowEnd={tileWindowEnd}
      windowLabel={tileWindowLabel}
      windowStats={sunshineStats ? {
        sunshineHours: sunshineStats.sunshineHours ?? null,
        sunshinePct: sunshineStats.sunshinePct ?? null,
        daylightHours: tileDaytime?.sunshine_daylight_hours ?? null,
      } : null}
    /></Suspense>}

    {/* Cloud Cover Modal */}
    {showCloudCoverModal && <Suspense fallback={null}><CloudCoverModal
      stationId={hourlyId}
      stationName={displayName}
      darkMode={darkMode}
      isOpen={showCloudCoverModal}
      onClose={() => setShowCloudCoverModal(false)}
      filterDate={historicalDay?.local_date}
      timezone={historicalDay?.timezone}
      windowDate={tileDate}
      windowEnd={tileWindowEnd}
      windowLabel={tileWindowLabel}
      waiting={beforeCloudAverage}
      windowCloudPct={sunshineStats?.cloudCoverPct ?? null}
    /></Suspense>}

    {/* Wind Modal */}
  {showWindModal && <Suspense fallback={null}><WindModal firstHour={firstHour} todayScope={todayScope}
  stationId={hourlyId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showWindModal}
  onClose={() => setShowWindModal(false)}
  currentWind={wind.mph}
  currentGust={gust}
  stationDate={tileDate}
  filterDate={historicalDay?.local_date}
  timezone={historicalDay?.timezone}
/></Suspense>}

{/* Humidity Modal */}
{showHumidityModal && <Suspense fallback={null}><HumidityModal firstHour={firstHour}
  stationId={hourlyId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showHumidityModal}
  onClose={() => setShowHumidityModal(false)}
  currentHumidity={current.humidity_pct}
  stationDate={tileDate}
  filterDate={historicalDay?.local_date}
  timezone={historicalDay?.timezone}
  onHistoricalData={receiveMoisture}
/></Suspense>}

{/* Dew Point Modal */}
{showDewPointModal && <Suspense fallback={null}><DewPointModal firstHour={firstHour}
  stationId={hourlyId}
  stationName={displayName}
  darkMode={darkMode}
  isOpen={showDewPointModal}
  onClose={() => setShowDewPointModal(false)}
  currentDewPoint={current.dewpoint_f}
  stationDate={tileDate}
  filterDate={historicalDay?.local_date}
  timezone={historicalDay?.timezone}
  onHistoricalData={receiveMoisture}
/></Suspense>}

{todayAmounts && <Suspense fallback={null}><ForecastAmountsModal source={source} kind={todayAmounts.kind} detail={todayAmounts.detail}
  stationName={displayName} darkMode={darkMode} onClose={closeTodayAmounts} /></Suspense>}
{showSnowfallModal && snowCard && snowDate && snowEnd && <Suspense fallback={null}><SnowfallModal
  source={source}
  stationId={stationId}
  day={snowCard.stored}
  date={snowEnd}
  recentDays={snowfall?.days}
  today={!historicalDay}
  headlineDate={snowCard.day === 'yesterday' ? snowDate : snowEnd}
  estimate={snowCard.day === 'yesterday' ? snowCard.estimate : null}
  soFar={snowCard.day === 'today' ? snowCard.estimate : null}
  snowingNow={!!now?.snowing}
  credits={snowfall?.credits ?? []}
  note={snowfall?.note ?? ''}
  stationName={displayName}
  dateLabel={new Date(`${snowCard.day === 'yesterday' ? snowDate : snowEnd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
  darkMode={darkMode}
  onClose={closeSnowfallModal}
/></Suspense>}

    </div>
    
  );
  if (historicalDay) return dashboard;
  return <StationDayNavigation forecast={forecastRequest.data} airportId={hourlyId} timezone={summary.timezone} darkMode={darkMode}
    stationId={historicalStationId || stationId}
    threadStart={!historicalStationId || historicalStationId === stationId ? thread?.start ?? null : null}
    renderForecast={date => <ForecastDayView source={source} key={date} stationId={stationId} date={date} stationName={displayName} darkMode={darkMode} />}
    recentDays={combined?.days}
    renderHistorical={day => <StationSummaryCard
      recentDay={combined?.days.find(row => row.date === day.local_date)}
      sources={sources} key={day.local_date} stationId={historicalStationId || stationId}
      stationName={stationName} place={place} darkMode={darkMode} historicalDay={day} publishedStationId={publishedStationId} locationCalendarView={locationCalendarView} />}>
    {dashboard}
  </StationDayNavigation>;
}
