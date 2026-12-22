import { useState } from 'react';
import { daylightPlot, type Daylight } from '../utils/daylight';

function color(factor: number, dark: boolean) {
  if (factor >= 0.8) return '#f59e0b';
  if (factor >= 0.5) return '#fbbf24';
  if (factor >= 0.25) return '#fcd34d';
  return dark ? '#475569' : '#94a3b8';
}

export default function SunshineChart({ day, today, dark }: { day: Daylight; today: boolean; dark: boolean }) {
  const [focus, setFocus] = useState<string | null>(null);
  const { hours, edges, cutoff } = daylightPlot(day);
  const active = hours.find(h => h.start_utc === focus) ?? hours.filter(h => h.status === 'observed').at(-1);
  return (
    <div className="daylight-chart">
      <div className="daylight-plot" role="group" aria-label="Hourly sunshine intensity">
        {[0, 25, 50, 75, 100].map(y => <span key={y} className="daylight-grid" style={{ bottom: y + '%' }}>{y}%</span>)}
        {hours.map(h => {
          const hour = Number(h.local_start.slice(11, 13));
          return (
            <button type="button" key={h.start_utc} aria-label={h.info}
              onFocus={() => setFocus(h.start_utc)} onPointerEnter={() => setFocus(h.start_utc)}
              onClick={() => setFocus(h.start_utc)} className={h === active && h.status === 'observed' ? 'selected' : ''}>
              {h.segments.map(seg => (
                <span key={seg.left} className={'daylight-span ' + h.status}
                  style={{ left: seg.left + '%', width: seg.width + '%' }}>
                  {h.status === 'observed' && h.factor != null &&
                    <span className="daylight-bar" style={{ height: h.factor * 100 + '%', background: color(h.factor, dark) }} />}
                </span>
              ))}
              {hour % 4 === 0 && <span className="daylight-tick">{hour % 12 || 12}{hour < 12 ? 'a' : 'p'}</span>}
            </button>
          );
        })}
        {edges.map(x => <i key={x} style={{ left: x + '%' }} />)}
        {today && cutoff > 0 && cutoff < 100 && <i className="daylight-cutoff" style={{ left: cutoff + '%' }} />}
      </div>
      <div className="daylight-info" aria-live="polite">{active?.info ?? 'Select an hour for sunshine and daylight minutes.'}</div>
      <div className="sunshine-legend">
        <div className="legend-item"><span className="legend-color sunshine-color" /> Sunshine</div>
        <div className="legend-item"><span className="legend-color night-color" /> Night</div>
        {hours.some(h => h.status === 'missing') && <div className="legend-item"><span className="legend-color missing" /> Missing</div>}
        {today && cutoff > 0 && cutoff < 100 && <div className="legend-item"><span className="daylight-cutoff" /> Cutoff</div>}
      </div>
    </div>
  );
}
