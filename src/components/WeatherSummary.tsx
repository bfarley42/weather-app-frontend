import { EstimateLabel } from './EstimateLabel';
import { sources, reportedTotal, type Labelled } from '../utils/estimates';
// src/components/WeatherSummary.tsx
import { useState, useEffect } from 'react';
import { API_URL } from '../config';
import './WeatherSummary.css';

interface DailyWeather extends Labelled {
  obs_date: string;
  tmax_f: number | null;
  tmin_f: number | null;
  prcp_in: number | null;
  snow_in: number | null;
}

interface ClimateNormal {
  mmdd: string;
  tmax_f: number | null;
  tmin_f: number | null;
  prcp_in: number | null;
  snow_in?: number | null;
}

interface WeatherSummaryProps {
  data: DailyWeather[];
  stationId: string;
  stationName: string;
  startDate: string;
  endDate: string;
  darkMode?: boolean;
}

export default function WeatherSummary({ data, stationId, stationName, startDate, endDate, darkMode = false }: WeatherSummaryProps) {
  const [normals, setNormals] = useState<ClimateNormal[]>([]);

  // Fetch normals
  useEffect(() => {
    const fetchNormals = async () => {
      try {
        const response = await fetch(`${API_URL}/api/weather/normals?station=${stationId}`);
        if (response.ok) {
          const data = await response.json();
          setNormals(data);
        }
      } catch (error) {
        console.error('Error fetching normals:', error);
      }
    };

    if (stationId) {
      fetchNormals();
    }
  }, [stationId]);

  if (!data || data.length === 0) {
    return null;
  }

  // Build normals map
  const normalsMap = new Map(normals.map(n => [n.mmdd, n]));

  // Get dates from data
  const dates = data.map(d => new Date(d.obs_date + 'T12:00:00'));

  // Calculate normal values for the period
  const normalHighs: number[] = [];
  const normalLows: number[] = [];
  let normalPrecipTotal = 0;
  let normalSnowTotal = 0;

    const shortenStationName = (name: string): string => {
    if (!name) return '';

    // Only shorten if the length is > 45
    if (name.length > 40) {
      return name
        .replace(/INTERNATIONAL/g, 'INTL')
        .replace(/AIRPORT/g, 'AP')
        .replace(/CENTER/g, 'CTR');
    }

    // Otherwise return original name
    return name;
  };

  dates.forEach(date => {
    const mmdd = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const normal = normalsMap.get(mmdd);
    if (normal?.tmax_f !== null && normal?.tmax_f !== undefined) normalHighs.push(normal.tmax_f);
    if (normal?.tmin_f !== null && normal?.tmin_f !== undefined) normalLows.push(normal.tmin_f);
    normalPrecipTotal += normal?.prcp_in || 0;
    normalSnowTotal += normal?.snow_in || 0;
  });

  const normalAvgHigh = normalHighs.length > 0 
    ? normalHighs.reduce((a, b) => a + b, 0) / normalHighs.length 
    : null;
  
  const normalAvgLow = normalLows.length > 0
    ? normalLows.reduce((a, b) => a + b, 0) / normalLows.length
    : null;

  const normalAvgAvg = (normalAvgHigh !== null && normalAvgLow !== null)
    ? (normalAvgHigh + normalAvgLow) / 2
    : null;

  // Calculate observed statistics
  const validHighs = data.filter(d => d.tmax_f != null).map(d => d.tmax_f!);
  const validLows = data.filter(d => d.tmin_f != null).map(d => d.tmin_f!);
  const validPrecip = data.filter(d => d.prcp_in != null).map(d => d.prcp_in!);
  const validSnow = data.filter(d => d.snow_in != null).map(d => d.snow_in!);

  const avgHigh = validHighs.length > 0 
    ? validHighs.reduce((a, b) => a + b, 0) / validHighs.length 
    : null;
  
  const avgLow = validLows.length > 0
    ? validLows.reduce((a, b) => a + b, 0) / validLows.length
    : null;

  const avgAvg = (avgHigh !== null && avgLow !== null)
    ? (avgHigh + avgLow) / 2
    : null;

  // Only the field being ranked must be measured. A borrowed low does not hide a measured high.
  const hottestDay = data.filter(d => d.tmax_f != null && !d.estimated?.high).sort((a,b) => b.tmax_f! - a.tmax_f!)[0];
  const coldestDay = data.filter(d => d.tmin_f != null && !d.estimated?.low).sort((a,b) => a.tmin_f! - b.tmin_f!)[0];
  const wettestDay = data.filter(d => d.prcp_in != null && !d.estimated?.rain).sort((a,b) => b.prcp_in! - a.prcp_in!)[0];
  const maxHigh = hottestDay?.tmax_f ?? null;
  const minLow = coldestDay?.tmin_f ?? null;
  const totalPrecip = reportedTotal(validPrecip);
  const totalSnow = reportedTotal(validSnow);
  const rainReasons = sources(data.filter(d=>d.prcp_in == null), 'rain');
  const rainSources = sources(data.filter(d=>d.prcp_in != null), 'rain');
  // Count rainy/snowy days
  const rainyDays = data.filter(d => d.prcp_in != null && d.prcp_in > 0.01).length;
  const snowyDays = data.filter(d => d.snow_in != null && d.snow_in > 0.1).length;

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr + 'T12:00:00');
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const formatDateRange = (start: string, end: string) => {
    const startDate = new Date(start + 'T12:00:00');
    const endDate = new Date(end + 'T12:00:00');
    const startStr = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endStr = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `${startStr} - ${endStr}`;
  };

  // Variance formatting
  const formatTempVariance = (observed: number | null, normal: number | null) => {
    if (observed === null || normal === null) return null;
    const diff = observed - normal;
    const sign = diff >= 0 ? '+' : '';
    return `${sign}${diff.toFixed(1)}°`;
  };

  const formatPrecipVariance = (observed: number, normal: number) => {
    if (normal === 0) return null;
    const diff = observed - normal;
    const sign = diff >= 0 ? '+' : '';
    return `${sign}${diff.toFixed(2)}"`;
  };

  // Variance component
  const Variance = ({ value }: { value: string | null }) => {
    if (!value) return null;
    const isPositive = value.startsWith('+');
    return (
      <div className={`stat-variance ${isPositive ? 'above' : 'below'}`}>
        <span className="variance-arrow">{isPositive ? '▲' : '▼'}</span>
        {value} vs normal
      </div>
    );
  };

  return (
    <div className={`weather-summary ${darkMode ? 'dark-mode' : ''}`}>
      <div className="summary-header">
        <h3>{shortenStationName(stationName)}</h3>
        <p className="date-range">{formatDateRange(startDate, endDate)}</p>
      </div>

      <div className="summary-grid">

        <div className="stat-card highlight">
          <div className="stat-label">Avg Temp</div>
          <div className="stat-value temp-avg">
            {avgAvg !== null ? `${avgAvg.toFixed(1)}°F` : 'N/A'}<EstimateLabel source={[sources(data,'high'),sources(data,'low')].filter(Boolean).join(' · ')}/>
          </div>
          <Variance value={formatTempVariance(avgAvg, normalAvgAvg)} />
        </div>

        <div className="stat-card highlight">
          <div className="stat-label">Total Precip</div>
          <div className="stat-value precip">
            {totalPrecip == null ? '—' : totalPrecip.toFixed(2) + '"'}<EstimateLabel source={rainSources}/>
          </div>
          {totalPrecip != null && <Variance value={formatPrecipVariance(totalPrecip, normalPrecipTotal)} />}
          <div className="stat-detail">
            {totalPrecip != null && rainyDays + ' rainy days'}
            {validPrecip.length < data.length && <small className="reading-reason">
              {rainReasons || (totalPrecip == null ? 'Rain not reported' : 'Some days have no report')}
            </small>}
          </div>
        </div>


        <div className="stat-card highlight">
          <div className="stat-label">Avg High</div>
          <div className="stat-value temp-high">
            {avgHigh !== null ? `${avgHigh.toFixed()}°F` : 'N/A'}<EstimateLabel source={sources(data,'high')}/>
          </div>
          <Variance value={formatTempVariance(avgHigh, normalAvgHigh)} />
        </div>

        <div className="stat-card highlight">
          <div className="stat-label">Avg Low</div>
          <div className="stat-value temp-low">
            {avgLow !== null ? `${avgLow.toFixed(1)}°F` : 'N/A'}<EstimateLabel source={sources(data,'low')}/>
          </div>
          <Variance value={formatTempVariance(avgLow, normalAvgLow)} />
        </div>



        <div className="stat-card highlight">
          <div className="stat-label">
            {/* <svg className="stat-icon hot" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>
            </svg> */}
            🌡️ Hottest Day
          </div>
          <div className="stat-value temp-high">
            {maxHigh !== null ? `${maxHigh.toFixed(0)}°F` : 'N/A'}
          </div>
          <div className="stat-detail">
            {hottestDay ? formatDate(hottestDay.obs_date) : 'No measured days'}
          </div>
        </div>

        <div className="stat-card highlight">
          <div className="stat-label">
            <svg className="stat-icon cold" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="2" x2="12" y2="22"/>
              <line x1="2" y1="12" x2="22" y2="12"/>
              <path d="m20 16-4-4 4-4"/>
              <path d="m4 8 4 4-4 4"/>
              <path d="m16 4-4 4-4-4"/>
              <path d="m8 20 4-4 4 4"/>
            </svg>
    {/* <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="2" x2="12" y2="22" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="m20 16-4-4 4-4" />
      <path d="m4 8 4 4-4 4" />
      <path d="m16 4-4 4-4-4" />
      <path d="m8 20 4-4 4 4" /> */}
    {/* </svg>  */} Coldest Day
          </div>
          <div className="stat-value temp-low">
            {minLow !== null ? `${minLow.toFixed(0)}°F` : 'N/A'}
          </div>
          <div className="stat-detail">
            {coldestDay ? formatDate(coldestDay.obs_date) : 'No measured days'}
          </div>
        </div>


        <div className="stat-card highlight">
          <div className="stat-label">🌧️ Wettest Day</div>
          <div className="stat-value precip">
            {wettestDay ? wettestDay.prcp_in!.toFixed(2)+'"' : '—'}
          </div>
          <div className="stat-detail">
            {wettestDay ? formatDate(wettestDay.obs_date) : 'No measured days'}
          </div>
        </div>

        <div className="stat-card highlight">
          <div className="stat-label">📅 Days Tracked</div>
          <div className="stat-value">
            {data.length}
          </div>
          <div className="stat-detail">
            {validHighs.length} with data
          </div>
        </div>

        {totalSnow != null && (totalSnow > 0 || !!sources(data,"snow")) && (
          <div className="stat-card highlight">
            <div className="stat-label">Total Snow</div>
            <div className="stat-value">
              {totalSnow.toFixed(1)}"<EstimateLabel source={sources(data,"snow")}/>
            </div>
            {normalSnowTotal > 0 && (
              <Variance value={formatPrecipVariance(totalSnow, normalSnowTotal)} />
            )}
            <div className="stat-detail">
              {snowyDays} snowy days
            </div>
          </div>
        )}



      </div>
    </div>
  );
}