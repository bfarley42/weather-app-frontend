import { API_URL } from '../config';
import { parseForecast, type Forecast } from '../utils/forecast';

export class ForecastUnavailableError extends Error {}

// The backend caches NWS responses (forecast up to 60 min), so this is cheap to call.
export async function fetchForecast(stationId: string, kind: 'daily' | 'hourly', signal: AbortSignal): Promise<Forecast> {
  const response = await fetch(`${API_URL}/api/stations/${encodeURIComponent(stationId)}/forecast?kind=${kind}`, { signal });
  if (response.status === 404) throw new ForecastUnavailableError('No NWS forecast for this location');
  if (!response.ok) throw new Error(`Forecast request failed: ${response.status}`);
  return parseForecast(await response.json(), kind);
}
