import { useEffect, useState } from 'react'

type State<T> = { data?: T; phase: 'loading' | 'slow' | 'ready' | 'failed'; error?: unknown }
export type Section<T> = State<T> & { retry: () => void }

// Callers memoize the loader by station. Each section has its own clock and retry.
export function useWeatherSection<T>(load: (signal: AbortSignal) => Promise<T>, enabled: boolean, refresh = 0): Section<T> {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State<T>>({ phase: 'loading' })
  useEffect(() => {
    if (!enabled) return
    let cancel: () => void
    function start() {
      const controller = new AbortController()
      const { signal } = controller
      const update = (phase: State<T>['phase'], error?: unknown) =>
        setState(previous => ({ data: previous.data, phase, error }))
      update('loading')
      const slow = setTimeout(() => update('slow'), 5000)
      const stop = setTimeout(() => {
        controller.abort()
        update('failed')
      }, 12000)
      function clear() {
        clearTimeout(slow)
        clearTimeout(stop)
      }
      cancel = () => { clear(); controller.abort() }
      load(signal).then(data => {
        if (!signal.aborted) setState({ data, phase: 'ready' })
      }).catch(error => {
        if (!signal.aborted) update('failed', error)
      }).finally(clear)
    }
    start()
    const timer = refresh ? setInterval(start, refresh) : undefined
    return () => { cancel(); clearInterval(timer) }
  }, [load, enabled, attempt, refresh])
  return { ...state, retry: () => setAttempt(n => n + 1) }
}

export function SectionStatus({ section, name, quiet = false, unavailable, cardTheme }: {
  section: Section<unknown>; name: string; quiet?: boolean; cardTheme?: boolean; unavailable?: string
}) {
  const { phase, retry, data } = section
  if (phase === 'ready' || (phase === 'loading' && (quiet || data))) return null
  return <div className={cardTheme == null ? "weather-progress" : "weather-progress summary-card" + (cardTheme ? " dark" : "")} role="status">
    {phase === 'failed' ? <>
      {unavailable ?? (data ? 'Couldn’t refresh ' : 'Couldn’t load ') + name + '.'}
      <button type="button" className="forecast-retry" onClick={retry}>Retry</button>
    </> : <>
      {!quiet && !data && <span className="pulse-circle" aria-hidden="true" />}
      <span>Loading {name}…{phase === 'slow' && ' This is taking longer than usual.'}</span>
    </>}
  </div>
}
