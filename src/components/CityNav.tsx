import { useEffect, useRef, useState } from 'react'
import { Search, Navigation, CloudSun, Sparkles, MapPinned, History } from 'lucide-react'
import { placeFor, type Place } from '../utils/cityComparison'
import { selectSearchResult, type SelectedStation, type LocationSearchResult } from '../utils/locationSelection'
import { API_URL } from '../config'
import StationSearch from './StationSearch'
import './CityNav.css'

const storage = 'weather.lastCity'
const home = { key: 'city:4984247', label: 'Ann Arbor, MI' }
export function lastCity(): Place | null {
  try { return JSON.parse(localStorage.getItem(storage) || 'null') } catch { return null }
}
async function json(url: string, options?: RequestInit) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), ...options })
  if (!response.ok) throw Error()
  return response.json()
}

async function resolvePlace({key,label}: Place) {
  if (!label && key.startsWith('city:')) {
    label = (await json(API_URL+'/api/climate/weird?place='+encodeURIComponent(key))).place.label
  }
  const q = key && !key.startsWith('city:') ? key.split(':')[1] : label.split(',')[0]
  const rows: LocationSearchResult[] = await json(API_URL+'/api/stations/search?'+new URLSearchParams({q, limit:'30'}))
  const row = rows.find(r => key ? placeFor(selectSearchResult(r)).key === key :
    r.result_type === 'city' && r.display_name.toLowerCase() === label.toLowerCase())
  if (!row) throw Error()
  return selectSearchResult(row)
}

async function locate(device: boolean) {
  let options
  if (device) {
    const {coords} = await new Promise<GeolocationPosition>((ok,fail) =>
      navigator.geolocation.getCurrentPosition(ok,fail,{timeout:6000,maximumAge:300000}))
    options = {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({x:coords.longitude.toFixed(2),y:coords.latitude.toFixed(2)})}
  }
  const {city,state} = await json('/api/location', options)
  if (!city || !state) throw Error()
  return resolvePlace({key:'',label:city+', '+state})
}

async function opening() {
  const params = new URLSearchParams(location.search)
  const key = params.get('place')
  const saved = lastCity()
  const target = key ? {key,label:saved?.key === key ? saved.label : ''} : saved
  if (target) return {station:await resolvePlace(target)}
  try {
    if ((await navigator.permissions.query({name:'geolocation'})).state === 'granted')
      return {station:await locate(true)}
  } catch { /* continue without a permission request */ }
  return {station:await locate(false),guess:true}
}

type Props = { active:'Today'|'Weird?'|'Compare'|'Then vs. now', place?:Place|null,
  select:(station:SelectedStation)=>void, exclude?:string }

export default function CityNav({active,place,select,exclude=''}:Props) {
  const [guess,setGuess] = useState(false)
  const [message,setMessage] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const token = useRef(0)
  const key = place?.key || ''
  const saved = lastCity()
  const label = place?.label || (key && saved?.key === key ? saved.label : '')
  useEffect(()=>{
    if (!label || !key) return
    document.title = label+' · '+active
    const previous = lastCity()
    const saved = active !== 'Today' && previous?.key === key ? previous : place
    try { localStorage.setItem(storage,JSON.stringify(saved?.ready_to_compare===false ? saved : {key,label})) } catch { /* private mode */ }
  },[key,label,active])

  useEffect(()=>{
    if (active !== 'Today' || key) return
    const id = ++token.current
    setMessage('Finding your city…')
    opening().catch(async()=>({station:await resolvePlace(home),fallback:true})).then(result=>{
      if (id !== token.current) return
      setMessage('')
      setGuess('guess' in result)
      select(result.station)
      if ('fallback' in result) root.current?.querySelector('input')?.focus()
    }).catch(()=>{ if (id === token.current) setMessage('Choose a place to see the weather.') })
    return ()=>{ token.current++ }
  },[active,key])

  function choose(station:SelectedStation) {
    token.current++
    setGuess(false)
    setMessage('')
    if (active === 'Compare' && station.ready_to_compare === false) {
      const near = station.nearest_ready_city
      setMessage([station.comparison_reason || 'This city is not ready to compare.', near && 'Try '+near.display_name+'.'].filter(Boolean).join(' '))
      return
    }
    select(station)
  }
  async function useLocation() {
    const id = ++token.current
    setMessage('Finding your city…')
    try {
      const station = await locate(true)
      if (id === token.current) choose(station)
    } catch {
      if (id === token.current) setMessage('Couldn’t find your city. Try a search.')
    }
  }
  const id = encodeURIComponent(key)
  const links = [
    ['Today',CloudSun,'?place='+id],['Weird?',Sparkles,'?weird=preview&place='+id],
    ['Compare',MapPinned,'?compare=1&a='+id],['Then vs. now',History,'?then-now='+id]
  ] as const
  return <div className="city-nav" ref={root}>
    <div className="city-field"><Search size={21}/>
      <StationSearch comparison={{readyOnly:active==='Compare',name:'Search for a place',label,exclude}} onSelectStation={choose}/>
      <button aria-label="Use my location" onClick={useLocation}><Navigation size={21}/></button>
    </div>
    {guess && <div className="city-guess">Best guess from your connection<button onClick={useLocation}>Use my location</button></div>}
    {message && <div role="status">{message}</div>}
    <nav aria-label="Weather views">{links.map(([name,Icon,url])=>
      <a key={name} aria-current={active===name?'page':undefined} href={key && active!==name ? '/'+url : undefined}>
        <Icon size={27}/>{name}</a>)}</nav>
  </div>
}
