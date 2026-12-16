import { Snowflake } from 'lucide-react';
import { confidenceLabel, depthLabel, snowAmount, snowRange, sourceLabel, type SnowfallDay } from '../utils/snowfall';
import './Snowfall.css';

interface Props {
  day: SnowfallDay;
  label: string;
  darkMode: boolean;
  onOpen: () => void;
}

/** Snowfall for one local day: amount, range when sources disagree, morning depth, confidence. */
export default function SnowfallTile({ day, label, darkMode, onOpen }: Props) {
  const range = snowRange(day);
  const depth = depthLabel(day, true);
  return (
    <div className={`summary-card snowfall-card ${darkMode ? 'dark' : ''}`}>
      <button type="button" className="snowfall-tile" onClick={onOpen} aria-haspopup="dialog"
        title="View observers and sources">
        <div className="section-label snowfall-label"><Snowflake size={13} aria-hidden="true" /> {label}</div>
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
      </button>
    </div>
  );
}
