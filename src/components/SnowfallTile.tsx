import { Snowflake } from 'lucide-react';
import { confidenceLabel, depthLabel, snowAmount, snowRange, sourceLabel, type SnowfallDay } from '../utils/snowfall';
import { estimateAmount, estimateSource, soFarLabel, type SnowSoFar } from '../utils/snowSoFar';
import './Snowfall.css';

interface Props {
  day: SnowfallDay | null;
  label: string;
  darkMode: boolean;
  onOpen: () => void;
  /** Yesterday before its measured value is in: the estimate stands in for `day`. */
  estimate?: SnowSoFar | null;
  /** Today: snow so far (estimated), shown only when snow is reported or falling. */
  soFar?: SnowSoFar | null;
}

/** Snowfall for one local day: amount, range when sources disagree, morning depth, confidence.
 *  On Today it can also carry today's running estimate, or stand alone as "Snow so far today". */
export default function SnowfallTile({ day, label, darkMode, onOpen, estimate = null, soFar = null }: Props) {
  const range = day ? snowRange(day) : null;
  const depth = day ? depthLabel(day, true) : null;
  const onlyToday = !day && !estimate && !!soFar;
  const shownEstimate = day ? null : estimate ?? soFar;
  return (
    <div className={`summary-card snowfall-card ${darkMode ? 'dark' : ''}`}>
      <button type="button" className="snowfall-tile" onClick={onOpen} aria-haspopup="dialog"
        title="View snowfall details">
        <div className="section-label snowfall-label">
          <Snowflake size={16} aria-hidden="true" /> {onlyToday ? 'Snow so far today' : label}
        </div>
        {day && <>
          <div className="snowfall-main">
            <span className="snowfall-amount">{snowAmount(day)}</span>
            {range && <span className="snowfall-range">range {range}</span>}
          </div>
          <div className="snowfall-meta">
            {depth && <span className="snowfall-depth">{depth}</span>}
            <span className="snowfall-confidence">
              <span className={`snowfall-dot ${day.confidence}`} aria-hidden="true" />
              {confidenceLabel(day.confidence)} · {sourceLabel(day)}
            </span>
          </div>
        </>}
        {shownEstimate && <>
          <div className="snowfall-main">
            <span className="snowfall-amount">{estimateAmount(shownEstimate.total_in)}</span>
            <span className="snowfall-range">estimated{onlyToday && shownEstimate.snowing_now ? ' · snowing now' : ''}</span>
          </div>
          <div className="snowfall-meta">
            <span className="snowfall-confidence">
              {estimate ? 'Measured value later this morning · ' : ''}{estimateSource(shownEstimate)}
            </span>
          </div>
        </>}
        {soFar && !onlyToday && (
          <div className="snowfall-sofar">
            <Snowflake size={12} aria-hidden="true" /> {soFarLabel(soFar)}{soFar.snowing_now ? ' · snowing now' : ''}
          </div>
        )}
      </button>
    </div>
  );
}
