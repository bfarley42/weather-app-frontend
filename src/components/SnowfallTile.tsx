import { sourceLabel } from '../utils/snowfall';
import { Snowflake } from 'lucide-react';
import type { SnowCard } from '../utils/snowSoFar';
import './Snowfall.css';

interface Props {
  summary?: React.ReactNode;
  source?: string | null;
  card: SnowCard;
  darkMode: boolean;
  onOpen: () => void;
}

/** The snowfall card: a title, the amount and at most one small tag. Everything else (range,
 *  depth, sources, the hour-by-hour estimate) is in the modal it opens. */
export default function SnowfallTile({ summary, source, card, darkMode, onOpen }: Props) {
  return (
    <div className={`summary-card snowfall-card ${darkMode ? 'dark' : ''}`}>
      <button type="button" className="snowfall-tile" onClick={onOpen} aria-haspopup="dialog"
        title="View snowfall details">
        <div className="section-label snowfall-label">
          <Snowflake size={16} aria-hidden="true" /> {card.title}
        </div>
        <div className="snowfall-main">
          <span className={["No report", "Not reported yet", "Not reported", "Almost never snows"].includes(card.amount) ? "snowfall-status" : "snowfall-amount"}>{card.amount}</span>
          {card.tag && <span className="snowfall-tag">{card.tag}</span>}
        </div>
        {card.tag === 'est.' && card.stored?.source === 'observers' &&
          <div className="station-source">{sourceLabel(card.stored)}</div>}
        {card.tag === 'est.' && (card.stored?.source === 'nohrsc' || (card.estimate?.nohrsc_in ?? 0) >= 0.1) &&
          <div className="station-source">{card.stored ? 'NOAA snowfall analysis' : 'NOAA snowfall analysis and station observations'}</div>}
        {source && <div className="station-source">Snowfall near {source}</div>}
      </button>
      {summary}
    </div>
  );
}
