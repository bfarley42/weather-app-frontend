// Feels-like comfort: a pill with the comfort level, and (hero) a mini upright
// thermometer in the level's color, with a safety note at the extremes. The scale itself lives in utils/comfort.ts.
import { comfortLevel, comfortPosition, comfortWarning } from '../utils/comfort';
import './FeelsLike.css';

export function ComfortPill({ feelsLikeF, className = '' }: { feelsLikeF: number | null | undefined; className?: string }) {
  const level = comfortLevel(feelsLikeF);
  if (!level) return null;
  return <span className={`comfort-pill ${className}`.trim()} style={{ background: level.color, color: level.ink }}>{level.label}</span>;
}

// A colored chip for narrow places (7-day strip); the word is in the title and the
// accessible name.
export function ComfortChip({ feelsLikeF, prefix = 'Feels' }: { feelsLikeF: number | null | undefined; prefix?: string }) {
  const level = comfortLevel(feelsLikeF);
  if (!level) return <span className="comfort-chip comfort-chip-empty" aria-hidden="true" />;
  const text = `${prefix} ${level.label.toLowerCase()} (${Math.round(feelsLikeF as number)}°)`;
  return <span className="comfort-chip" role="img" aria-label={text} title={text} style={{ background: level.color }} />;
}

interface MeterProps {
  feelsLikeF: number | null | undefined;
  onOpen?: () => void;      // Today: opens the temperature modal on its feels-like view
  openTitle?: string;
  valueText?: string;       // shown instead of the rounded value (a forecast day's range)
  thermometer?: boolean;    // false: the line and pill only (forecast days)
}

// Mini upright thermometer: tube above a bulb, fill height = position on the scale.
const TUBE_TOP = 2, TUBE_BOTTOM = 32;
function UprightThermometer({ color, position }: { color: string | null; position: number | null }) {
  const fillTop = TUBE_BOTTOM - (position ?? 0) * (TUBE_BOTTOM - TUBE_TOP);
  return (
    <svg className="feels-thermo" width="16" height="44" viewBox="0 0 16 44" aria-hidden="true">
      <rect className="feels-thermo-tube" x="5" y={TUBE_TOP} width="6" height={TUBE_BOTTOM - TUBE_TOP + 4} rx="3" />
      {color && <rect className="feels-thermo-fill" x="5" y={fillTop} width="6" height={TUBE_BOTTOM - fillTop + 4} rx="3" style={{ fill: color }} />}
      <circle className="feels-thermo-bulb" cx="8" cy="36" r="6.5" style={color ? { fill: color } : undefined} />
    </svg>
  );
}

export function FeelsLikeMeter({ feelsLikeF, onOpen, openTitle, valueText, thermometer = true }: MeterProps) {
  const level = comfortLevel(feelsLikeF);
  const warning = comfortWarning(feelsLikeF);
  const value = valueText ?? (level ? `${Math.round(feelsLikeF as number)}°` : '--');
  const text = <>Feels like <strong>{value}</strong></>;
  return (
    <div className={`feels-meter${thermometer ? ' with-thermo' : ''}`}>
      <div className="feels-meter-row">
        {thermometer && <UprightThermometer color={level?.color ?? null} position={comfortPosition(feelsLikeF)} />}
        {onOpen
          ? <button type="button" className="feels-meter-value today-temperature-entry" onClick={onOpen} title={openTitle}>{text}</button>
          : <span className="feels-meter-value">{text}</span>}
        <ComfortPill feelsLikeF={feelsLikeF} />
      </div>
      {warning && <div className="feels-warning" role="note"><span aria-hidden="true">⚠ </span>{warning}</div>}
    </div>
  );
}
