import { useEffect, useState } from 'react';
import { fetchHistoricalDay, type PublishedObservation } from '../api/historicalDay';

export default function PublishedDailyDetails({ stationId, date }: { stationId: string; date: string }) {
  const [record, setRecord] = useState<PublishedObservation | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true; setLoading(true); setError(false); setRecord(null);
    fetchHistoricalDay(stationId, date).then(day => {
      if (active) setRecord(day.published_observation ?? null);
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [stationId, date, attempt]);
  if (loading) return <p role="status">Loading published observations?</p>;
  if (error) return <p role="alert">Published observations unavailable. <button onClick={() => setAttempt(n => n + 1)}>Retry</button></p>;
  if (!record) return <p>No published daily observation available for {date}.</p>;
  const temperature = (value: number | null) => value == null ? '?' : `${Math.round(value)}?F`;
  const window = record.reporting_window;
  return <section aria-label="Published daily observations">
    <h3>Published daily observations</h3>
    <p>High {temperature(record.values.tmax_f)} / Low {temperature(record.values.tmin_f)}</p>
    <p>{record.station_id} ? {date} ? {record.source || 'Source unspecified'}</p>
    <p>{window.verified ? 'Verified reporting period' : `Reporting period unverified (${window.basis})`}
      {window.win_start_local && window.win_end_local ? `: ${window.win_start_local} ? ${window.win_end_local}` : ''}.
      {' '}Separate from this calendar day's hourly temperatures.</p>
    <details><summary>Source details</summary><p>Flags: {JSON.stringify(record.flags)}. Field sources: {JSON.stringify(record.field_sources)}. Proxy sources: {JSON.stringify(record.proxy_station_ids)}.</p></details>
  </section>;
}
