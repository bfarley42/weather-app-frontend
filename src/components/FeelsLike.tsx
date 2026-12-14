// Feels-like comfort: a pill with the comfort level, and (hero) a compact horizontal
// thermometer with the level's color, the scale's end labels and a safety note at the
// extremes. The scale itself lives in utils/comfort.ts.
import type { CSSProperties } from 'react';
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

export function FeelsLikeMeter({ feelsLikeF, onOpen, openTitle, valueText, thermometer = true }: MeterProps) {
  const level = comfortLevel(feelsLikeF);
  const position = comfortPosition(feelsLikeF);
  const warning = comfortWarning(feelsLikeF);
  const value = valueText ?? (level ? `${Math.round(feelsLikeF as number)}°` : '--');
  const text = <>Feels like <strong>{value}</strong></>;
  const fill = { '--comfort': level?.color ?? 'transparent', '--comfort-pos': `${((position ?? 0) * 100).toFixed(1)}%` } as CSSProperties;
  return (
    <div className="feels-meter" style={fill}>
      <div className="feels-meter-top">
        {onOpen
          ? <button type="button" className="feels-meter-value today-temperature-entry" onClick={onOpen} title={openTitle}>{text}</button>
          : <span className="feels-meter-value">{text}</span>}
        <ComfortPill feelsLikeF={feelsLikeF} />
      </div>
      {thermometer && <>
      <div className="feels-thermo" role="img"
        aria-label={level ? `Comfort: ${level.label}, on a scale from extremely cold to extremely hot` : 'Comfort unknown'}>
        <span className={`feels-thermo-bulb${level ? '' : ' empty'}`} />
        <span className="feels-thermo-tube"><span className="feels-thermo-fill" /></span>
      </div>
      <div className="feels-thermo-ends">
        <span aria-hidden="true">Extremely cold</span>
        {warning && <span className="feels-warning" role="note"><span aria-hidden="true">⚠ </span>{warning}</span>}
        <span aria-hidden="true">Extremely hot</span>
      </div>
      </>}
      {!thermometer && warning && <div className="feels-thermo-ends feels-warning-only">
        <span className="feels-warning" role="note"><span aria-hidden="true">⚠ </span>{warning}</span>
      </div>}
    </div>
  );
}
