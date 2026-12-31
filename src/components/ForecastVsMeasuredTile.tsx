import { EstimateLabel } from './EstimateLabel';
import type { Estimated } from '../utils/estimates';
import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import { fetchForecastHistory } from '../api/forecastHistory';
import { afterPaint } from '../sky/flag';
import {
  compare, defaultLead, headline, leadLabel, partialNote, type ForecastSnapshot, type Measured,
} from '../utils/forecastHistory';
import './Snowfall.css';

/** Past days: what NWS forecast for the day (6, 3, 1 days ahead and the same day) against what was
 *  measured. Loads after the first paint; renders nothing when no forecast was captured. */
export default function ForecastVsMeasuredTile({ stationId, date, estimated, measured, preliminary, darkMode }: {
  stationId: string; date: string; estimated?: Estimated | null; measured: Measured; preliminary: boolean; darkMode: boolean;
}) {
  const key = `${stationId}|${date}`;
  const [result, setResult] = useState<{ key: string; snapshots: ForecastSnapshot[] } | null>(null);
  const [chosen, setChosen] = useState<{ key: string; lead: number } | null>(null);
  useEffect(() => {
    let active = true;
    const cancel = afterPaint(() => {
      fetchForecastHistory(stationId, date)
        .then(snapshots => { if (active) setResult({ key, snapshots }); })
        .catch(() => { if (active) setResult({ key, snapshots: [] }); });
    });
    return () => { active = false; cancel(); };
  }, [stationId, date, key]);

  const snapshots = result?.key === key ? result.snapshots : [];
  const fallback = defaultLead(snapshots);
  const lead = chosen?.key === key && snapshots.some(s => s.lead_days === chosen.lead) ? chosen.lead : fallback;
  const snap = snapshots.find(s => s.lead_days === lead);
  if (!snap) return null;
  const rows = compare(snap, measured);
  if (!rows.length) return null;
  const note = partialNote(snap);
  return (
    <div className={`summary-card snowfall-card forecast-vs-card ${darkMode ? 'dark' : ''}`} role="group" aria-label="Forecast vs. measured">
      <div className="snowfall-tile forecast-vs-tile">
        <div className="section-label snowfall-label"><Target size={13} aria-hidden="true" /> FORECAST VS. {estimated ? "REPORTED" : "MEASURED"}</div>
        <div className="forecast-vs-headline">{headline(snap, rows)}</div>
        <table className="forecast-vs-table">
          <thead><tr><th scope="col"></th><th scope="col">Forecast</th><th scope="col">{estimated ? 'Reported' : 'Measured'}</th><th scope="col">Diff</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key} className={r.miss ? 'miss' : undefined}>
                <th scope="row">{r.label}</th><td>{r.forecast}</td><td>{r.measured}<EstimateLabel source={estimated?.[r.key === 'precip' ? 'rain' : r.key]}/></td><td className="forecast-vs-diff">{r.diff}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {snapshots.length > 1 && (
          <div className="forecast-vs-leads" role="group" aria-label="Forecast lead time">
            {snapshots.map(s => (
              <button key={s.lead_days} type="button" aria-pressed={s.lead_days === lead}
                className={`forecast-vs-lead${s.lead_days === lead ? ' active' : ''}`}
                onClick={() => setChosen({ key, lead: s.lead_days })}>{leadLabel(s.lead_days)}</button>
            ))}
          </div>
        )}
        <div className="snowfall-meta">
          <span>NWS forecast{snap.condition ? `: ${snap.condition}` : ''}</span>
          {note && <span>{note}</span>}
          {preliminary && <span>Measured values are preliminary</span>}
        </div>
      </div>
    </div>
  );
}
