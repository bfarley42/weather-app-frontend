import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, X } from 'lucide-react';
import {
  confidenceLabel, depthLabel, inches, METHOD_TEXT, NETWORK_LABEL, reportLine, snowAmount, snowRange, sourceLabel,
  STATUS_LABEL, type SnowCredit, type SnowfallDay,
} from '../utils/snowfall';
import './Snowfall.css';

interface Props {
  day: SnowfallDay;
  credits: SnowCredit[];
  note: string;
  stationName: string;
  dateLabel: string;
  darkMode: boolean;
  onClose: () => void;
}

/** Who measured the snow, how the day's value was decided, and credits. */
export default function SnowfallModal({ day, credits, note, stationName, dateLabel, darkMode, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [onClose]);

  const range = snowRange(day);
  const depth = depthLabel(day);
  const shown = day.observers.length;
  const hasObservers = shown > 0;

  return createPortal(
    <div className={`snowfall-modal-overlay ${darkMode ? 'dark' : ''}`} onClick={onClose}>
      <div className="snowfall-modal" role="dialog" aria-modal="true" aria-labelledby="snowfall-modal-title"
        onClick={e => e.stopPropagation()}>
        <button ref={closeRef} type="button" className="snowfall-modal-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <h2 id="snowfall-modal-title" className="snowfall-modal-title">Snowfall · {dateLabel}</h2>
        <div className="snowfall-modal-station">{stationName}</div>

        <div className="snowfall-modal-summary">
          <span className="snowfall-amount">{snowAmount(day)}</span>
          {range && <span className="snowfall-range">range {range}</span>}
        </div>
        <div className="snowfall-modal-facts">
          <span><span className={`snowfall-dot ${day.confidence}`} aria-hidden="true" />{confidenceLabel(day.confidence)}</span>
          <span>{sourceLabel(day)}</span>
          {depth && <span>{depth}</span>}
          {day.nohrsc_in != null && day.source !== 'nohrsc' && <span>NOAA analysis: {inches(day.nohrsc_in)}</span>}
        </div>
        <p className="snowfall-modal-method">
          {METHOD_TEXT[day.method] ?? ''} Days run midnight to midnight, local standard time.
        </p>

        {hasObservers && <>
          <h3 className="snowfall-modal-heading">
            Nearby observers{day.observers_considered > shown ? ` (nearest ${shown} of ${day.observers_considered})` : ''}
          </h3>
          <ul className="snowfall-observers">
            {day.observers.map(o => (
              <li key={o.id} className={`snowfall-observer status-${o.status}`}>
                <div className="snowfall-observer-head">
                  <span className="snowfall-observer-name">{o.name}</span>
                  <span className="snowfall-observer-network">{NETWORK_LABEL[o.network] ?? o.network}</span>
                </div>
                <div className="snowfall-observer-where">
                  {o.distance_mi != null && `${o.distance_mi.toFixed(1)} mi ${o.bearing ?? ''}`}
                  {o.elev_diff_ft != null && Math.abs(o.elev_diff_ft) >= 50 &&
                    ` · ${Math.abs(o.elev_diff_ft)} ft ${o.elev_diff_ft > 0 ? 'higher' : 'lower'}`}
                </div>
                {o.reports.map(r => <div key={r.report_date + r.method} className="snowfall-observer-report">{reportLine(r)}</div>)}
                <div className="snowfall-observer-result">
                  {o.assigned_in != null && <span>{inches(o.assigned_in)} on this day</span>}
                  <span className="snowfall-observer-status">{STATUS_LABEL[o.status] ?? o.status}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="snowfall-modal-note">{note}</p>
        </>}

        {credits.length > 0 && <>
          <h3 className="snowfall-modal-heading">Sources</h3>
          <ul className="snowfall-credits">
            {credits.map(c => (
              <li key={c.key}>
                <a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}<ExternalLink size={11} aria-hidden="true" /></a>
                {c.license && <span className="snowfall-license">{c.license}</span>}
                <div className="snowfall-credit-detail">{c.detail}</div>
              </li>
            ))}
          </ul>
        </>}
      </div>
    </div>,
    document.body,
  );
}
