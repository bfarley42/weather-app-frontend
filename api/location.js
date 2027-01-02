export default async function location(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  if (req.method === 'GET') {
    return res.json({city:decodeURIComponent(req.headers['x-vercel-ip-city'] || ''),
      state:req.headers['x-vercel-ip-country-region']})
  }
  if (req.method !== 'POST') return res.status(405).end()
  const x = Number(req.body?.x), y = Number(req.body?.y)
  if (!(Math.abs(x)<=180 && Math.abs(y)<=90)) return res.status(400).end()
  const query = new URLSearchParams({x:x.toFixed(2),y:y.toFixed(2),benchmark:'Public_AR_Current',
    vintage:'Current_Current',layers:'Incorporated Places,Census Designated Places,States',format:'json'})
  try {
    const response = await fetch('https://geocoding.geo.census.gov/geocoder/geographies/coordinates?'+query,
      {signal:AbortSignal.timeout(6000)})
    const areas = (await response.json()).result.geographies
    const place = areas['Incorporated Places']?.[0] || areas['Census Designated Places']?.[0]
    return res.json({city:place?.BASENAME,state:areas.States?.[0]?.STUSAB})
  } catch { return res.status(503).end() }
}
