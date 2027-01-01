import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Sample from './Sample'

// /dev/sky: the animated-sky demo, only in development builds (dropped from production).
const DevSky = import.meta.env.DEV ? lazy(() => import('./sky/DevSky')) : null
const devSky = DevSky && window.location.pathname.replace(/\/$/, '') === '/dev/sky'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {devSky && DevSky ? <Suspense fallback={null}><DevSky /></Suspense> : new URLSearchParams(location.search).has('sample') ? <Sample /> : <App />}
  </StrictMode>,
)

// Installable app: the service worker only provides the offline page (production builds,
// secure origins). Registration failures are ignored.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
