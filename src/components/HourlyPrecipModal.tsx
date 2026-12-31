import { rainSources } from '../utils/estimates';
import ReportDisclaimer from './ReportDisclaimer';
import type { TodayScope } from '../utils/todayForecast';
// src/components/HourlyPrecipModal.tsx
/**
 * Modal for displaying daily precipitation chart
 * Triggered by clicking the Precip stat in Card 2 of StationSummaryCard
 */
import { precipitationContext, precipitationDisplay } from '../utils/historicalTileDetails';
import { rowsForStationDate } from '../utils/stationDayRows';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import HourlyPrecipChart from './HourlyPrecipChart';
import { API_URL } from '../config';
import { fetchHistoricalPrecipitation, type HistoricalDay } from '../api/historicalDay';
import './HourlyPrecipModal.css';

interface HourlyPrecipData {
  ts_local: string;
  precip_from?: string | null;
  precip_in: number | null;
}

interface HourlyPrecipModalProps {
  todayScope?: TodayScope;
  stationId: string;
  stationName: string;
  darkMode?: boolean;
  isOpen: boolean;
  onClose: () => void;
  stationDate?: string | null;
  filterDate?: string;  // NEW - optional date like "2026-02-08"
  rainSource?: string;
  historicalDay?: HistoricalDay;
}

export default function HourlyPrecipModal({
  todayScope,
  stationId,
  stationName,
  darkMode = false,
  isOpen,
  onClose,
  stationDate,
  filterDate,
  historicalDay, rainSource,
}: HourlyPrecipModalProps) {
  const [precipData, setPrecipData] = useState<HourlyPrecipData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const sourceNote = rainSources(precipData, historicalDay?.estimated?.rain?.text ?? rainSource);
  const context = historicalDay && precipitationContext(historicalDay);
  const noHourlyEvidence = historicalDay?.coverage.precip_hours_with_evidence === 0;

  const dailyOnly = noHourlyEvidence && (historicalDay?.precip_unverified === false || historicalDay?.estimated?.rain)
    ? precipitationDisplay(historicalDay).text : null;

  // Fetch hourly precip data when modal opens
  useEffect(() => {
    if (noHourlyEvidence || !isOpen || !stationId) return;
    const controller = new AbortController();

    async function fetchPrecipData() {
      setLoading(true);
      setError(null);

      try {
        const date = filterDate ?? todayScope?.date;
        if (date) {
          const rows = await fetchHistoricalPrecipitation(stationId, date, controller.signal);
          if (!controller.signal.aborted) setPrecipData(rows);
          return;
        }
      // Use date-specific endpoint if filterDate provided
      const url = filterDate
        ? `${API_URL}/api/weather/hourly-day?station=${stationId}&date=${filterDate}`
        : `${API_URL}/api/weather/hourly-hours?station=${stationId}&hours=24`;
      
      const response = await fetch(url, { signal: controller.signal });

        if (!response.ok) {
          throw new Error(`Failed to fetch precip data: ${response.status}`);
        }

        const data = await response.json();
        const precipData: HourlyPrecipData[] = data.map((d: HourlyPrecipData) => ({
          ts_local: d.ts_local,
          precip_in: d.precip_in, precip_from: d.precip_from,
        }));
        if (!controller.signal.aborted) setPrecipData(rowsForStationDate(precipData, stationDate));
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load precipitation data');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    fetchPrecipData();
    return () => controller.abort();
  }, [noHourlyEvidence, isOpen, stationId, filterDate, stationDate, attempt, todayScope?.date]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  // Prevent body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  if (!isOpen) return null;

  const modalContent = (
    <div 
      className={`precip-modal-overlay ${todayScope ? 'snowfall-modal-overlay' : ''} ${darkMode ? 'dark' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={todayScope ? 'precip-modal snowfall-modal' : 'precip-modal'}>
        <button 
          className="precip-modal-close"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>

        <div className="precip-modal-handle" />

        <div className="precip-modal-content">
          {!loading && sourceNote && <small className="reading-reason">{sourceNote}</small>}
        {context && <p className="precip-context">{context}</p>}
          {noHourlyEvidence ? (
            <div className="precip-modal-loading">
              {dailyOnly ? <>
                <strong className="precip-total-value">{dailyOnly}{historicalDay?.precip_in != null && " total"}</strong>
                <span>No hourly data for this day</span>
              </> : 'No precipitation evidence for this day'}
            </div>
          ) : loading ? (
            <div className="precip-modal-loading">
              <div className="loading-spinner" />
              <span>Loading precipitation data...</span>
            </div>
          ) : error ? (
            <div className="precip-modal-error">
              <span>⚠️ {error}</span>
              {filterDate && <button onClick={() => setAttempt(value => value + 1)}>Retry</button>}
            </div>
          ) : sourceNote && !precipData.some(row => row.precip_in != null) ? (
            <div className="precip-modal-loading">— No hourly rain reported</div>
          ) : precipData.length === 0 && !todayScope ? (
            <div className="precip-modal-loading">
              <span>No precipitation data available</span>
            </div>
          ) : (
            <HourlyPrecipChart todayScope={todayScope}
              data={precipData}
              stationName={stationName}
              darkMode={darkMode}
              filterDate={filterDate}
              historicalDay={historicalDay}
            />
          )}
          <ReportDisclaimer />
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
