// Temperature gradient band (daily low-high range with an optional current marker).
// Shared by the Today/historical card and the forecast-day card.

interface TempBandProps {
  low: number | null;
  high: number | null;
  current: number | null;
}

export default function TemperatureBand({ low, high, current }: TempBandProps) {
  if (low === null || high === null) {
    return <div className="temp-band temp-band-empty">No data</div>;
  }
  
  // Calculate position of current temp marker (0-100%)
  const range = high - low;
  let markerPosition = 50; // default to middle
  
  if (current !== null && range > 0) {
    markerPosition = ((current - low) / range) * 100;
    // Clamp between 5% and 95% so marker stays visible
    markerPosition = Math.max(5, Math.min(95, markerPosition));
  }
  

const getGradientColors = () => {
 
  const getTempColor = (temp: number): string => {
    // Clamp temp between 10 and 90
    const t = Math.max(0, Math.min(100, temp));
    // Convert to 0-1 scale (10° = 0, 90° = 1)
    const pct = (t - 10) / 90;
    

        const colors = [
      { pct: 0.00, r: 49,  g: 34,  b: 221 },  // #2C0658 purple (10°F)
      { pct: 0.13, r: 59,  g: 130, b: 246 },  // #442698ff blue
      { pct: 0.26, r: 6,   g: 182, b: 212 },  // #1883C4 cyan
      { pct: 0.39, r: 34,  g: 197, b: 94  },  // #16CFD8 green (50°F)
      { pct: 0.52, r: 234, g: 179, b: 8   },  // #86E068 yellow
      { pct: 0.65, r: 234, g: 179, b: 8   },  // #d8e068ff yellow
      { pct: 0.78, r: 249, g: 115, b: 22  },  // #f3a71bff orange
      { pct: 1.00, r: 214, g: 41,  b: 42  },  // #d61e0dff red (90°F)
    ];

    // Find the two color stops we're between
    let lower = colors[0];
    let upper = colors[colors.length - 1];
    
    for (let i = 0; i < colors.length - 1; i++) {
      if (pct >= colors[i].pct && pct <= colors[i + 1].pct) {
        lower = colors[i];
        upper = colors[i + 1];
        break;
      }
    }
    
    // Interpolate between the two colors
    const range = upper.pct - lower.pct;
    const rangePct = range === 0 ? 0 : (pct - lower.pct) / range;
    
    const r = Math.round(lower.r + (upper.r - lower.r) * rangePct);
    const g = Math.round(lower.g + (upper.g - lower.g) * rangePct);
    const b = Math.round(lower.b + (upper.b - lower.b) * rangePct);
    
    return `rgb(${r}, ${g}, ${b})`;
  };
  
  // Get colors for actual low and high temps
  const lowColor = getTempColor(low);
  const highColor = getTempColor(high);
  
  return `linear-gradient(90deg, ${lowColor} 0%, ${highColor} 100%)`;
};
  
  return (
    <div className="temp-band-container">
      <div className="temp-band" style={{ background: getGradientColors() }}>
        {current !== null && (
          <div 
            className="temp-marker"
            style={{ left: `${markerPosition}%` }}
            title={`Current: ${Math.round(current)}°`}
          >
            <div className="temp-marker-dot"></div>
          </div>
        )}
      </div>
      <div className="temp-band-labels">
        <span className="temp-low-label">{Math.round(low)}°</span>
        <span className="temp-high-label">{Math.round(high)}°</span>
      </div>
    </div>
  );
}
