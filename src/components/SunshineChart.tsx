import { useChartReveal } from './useChartReveal';
import { chartDuration } from '../utils/chartMotion';
import { useRef, useState } from 'react';
import { daylightPlot, initialSunshineHour, type Daylight } from '../utils/daylight';
import { sunshineBarStyle } from '../utils/sunshineDisplay';

export default function SunshineChart({ day, historical, showCutoff }: { day: Daylight; historical: boolean; showCutoff: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useChartReveal(root, day.local_date, chartDuration.sunshine);
  const [focus, setFocus] = useState<string | null>(null);
  const { hours, edges, cutoff } = daylightPlot(day);
  const markCutoff = showCutoff && cutoff > 0 && cutoff < 100;
  const active = hours.find(h => h.start_utc === focus) ?? initialSunshineHour(hours, historical);
  return (
    <div className="daylight-chart" ref={root}>
      <div className="daylight-plot" role="group" aria-label="Hourly sunshine intensity">
        {[0, 25, 50, 75, 100].map(y => <span key={y} className="daylight-grid" style={{ bottom: y + '%' }}>{y}%</span>)}
        {hours.map(h => {
          const bar = h.status === 'observed' ? sunshineBarStyle(h.factor) : null;
          const hour = Number(h.local_start.slice(11, 13));
          return (
            <button type="button" key={h.start_utc} aria-label={h.info}
              onFocus={() => setFocus(h.start_utc)} onPointerEnter={() => setFocus(h.start_utc)}
              onClick={() => setFocus(h.start_utc)} className={h === active && h.status === 'observed' ? 'selected' : ''}>
              {h.segments.map(seg => (
                <span key={seg.left} className={'daylight-span ' + h.status}
                  style={{ left: seg.left + '%', width: seg.width + '%' }}>
                  {bar && <span className="daylight-bar" style={bar} />}
                </span>
              ))}
              {h.tick && <span className="daylight-tick">{hour % 12 || 12}{hour < 12 ? 'a' : 'p'}</span>}
            </button>
          );
        })}
        {edges.map(x => <i key={x} data-reveal={x / 100} style={{ left: x + '%' }} />)}
        {markCutoff && <i data-reveal={cutoff / 100} className="daylight-cutoff" style={{ left: cutoff + '%' }} />}
      </div>
      <div className="daylight-info" aria-live="polite">{active?.info ?? 'Select an hour for sunshine details.'}</div>
      <div className="sunshine-legend">
        <div className="legend-item"><span className="legend-color sunshine-color" /> Sunshine</div>
        <div className="legend-item"><span className="legend-color night-color" /> Night</div>
        {hours.some(h => h.status === 'missing') && <div className="legend-item"><span className="legend-color missing" /> Missing</div>}
        {markCutoff && <div className="legend-item"><span className="daylight-cutoff" /> Cutoff</div>}
      </div>
    </div>
  );
}
