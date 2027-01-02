import { useState } from 'react'
import { skyFlag } from '../sky/flag'

const key = 'weather.theme'
export function useWeatherTheme() {
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      if (saved === 'light' || saved === 'dark') return saved === 'dark'
    } catch { /* Storage may be disabled. */ }
    return skyFlag().on
  })
  function change(next: boolean) {
    setDark(next)
    try { localStorage.setItem(key, next ? 'dark' : 'light') } catch { /* Private mode */ }
  }
  return [dark, change] as const
}
