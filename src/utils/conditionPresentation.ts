export const conditionStyles: Record<string, { color: string; colorDark: string; icon: string }> = {
  'clear': { color: '#f59e0b', colorDark: '#fbbf24', icon: '☀️' },
  'sunny': { color: '#f59e0b', colorDark: '#fbbf24', icon: '☀️' },
  'mostly clear': { color: '#fbbf24', colorDark: '#fcd34d', icon: '🌤️' },
  'partly cloudy': { color: '#94a3b8', colorDark: '#cbd5e1', icon: '⛅' },
  'mostly cloudy': { color: '#64748b', colorDark: '#94a3b8', icon: '🌥️' },
  'cloudy': { color: '#64748b', colorDark: '#94a3b8', icon: '☁️' },
  'overcast': { color: '#475569', colorDark: '#64748b', icon: '☁️' },
  'fog': { color: '#9ca3af', colorDark: '#d1d5db', icon: '🌫️' },
  'mist': { color: '#9ca3af', colorDark: '#d1d5db', icon: '🌫️' },
  'haze': { color: '#a8a29e', colorDark: '#d6d3d1', icon: '🌫️' },
  'rain': { color: '#3b82f6', colorDark: '#60a5fa', icon: '🌧️' },
  'light rain': { color: '#60a5fa', colorDark: '#93c5fd', icon: '🌦️' },
  'heavy rain': { color: '#1d4ed8', colorDark: '#3b82f6', icon: '🌧️' },
  'drizzle': { color: '#93c5fd', colorDark: '#bfdbfe', icon: '🌦️' },
  'snow': { color: '#e0f2fe', colorDark: '#f0f9ff', icon: '❄️' },
  'light snow': { color: '#e0f2fe', colorDark: '#f0f9ff', icon: '🌨️' },
  'heavy snow': { color: '#bae6fd', colorDark: '#e0f2fe', icon: '❄️' },
  'thunderstorm': { color: '#6366f1', colorDark: '#818cf8', icon: '⛈️' },
  'freezing rain': { color: '#06b6d4', colorDark: '#22d3ee', icon: '🌧️' },
  'sleet': { color: '#67e8f9', colorDark: '#a5f3fc', icon: '🌨️' },
  'unknown': { color: '#cbd5e1', colorDark: '#e2e8f0', icon: '❓' },
};

export function getConditionStyle(skyCode: string | null, wxCode: string | null, _darkMode: boolean) {
  // Check weather codes first (precipitation takes priority)
  if (wxCode) {
    const wx = wxCode.toLowerCase();
    if (wx.includes('ts')) return conditionStyles['thunderstorm'];
    if (wx.includes('fzra')) return conditionStyles['freezing rain'];
    if (wx.includes('+ra')) return conditionStyles['heavy rain'];
    if (wx.includes('-ra')) return conditionStyles['light rain'];
    if (wx.includes('ra')) return conditionStyles['rain'];
    if (wx.includes('+sn')) return conditionStyles['heavy snow'];
    if (wx.includes('-sn')) return conditionStyles['light snow'];
    if (wx.includes('sn')) return conditionStyles['snow'];
    if (wx.includes('dz')) return conditionStyles['drizzle'];
    if (wx.includes('fg')) return conditionStyles['fog'];
    if (wx.includes('br')) return conditionStyles['mist'];
    if (wx.includes('hz')) return conditionStyles['haze'];
  }

  // Sky conditions
  if (skyCode) {
    const sky = skyCode.toUpperCase();
    if (sky === 'CLR' || sky === 'SKC') return conditionStyles['clear'];
    if (sky === 'FEW') return conditionStyles['mostly clear'];
    if (sky === 'SCT') return conditionStyles['partly cloudy'];
    if (sky === 'BKN') return conditionStyles['mostly cloudy'];
    if (sky === 'OVC') return conditionStyles['overcast'];
  }

  return conditionStyles['unknown'];
}

export function timelineConditionColor(condition: string, fallback: string, darkMode: boolean, isDay: boolean | null) {
  if (isDay !== false) return fallback;
  if (condition === 'Clear') return darkMode ? '#818cf8' : '#3730a3';
  if (condition === 'Mostly Clear') return darkMode ? '#60a5fa' : '#1e40af';
  return fallback;
}
