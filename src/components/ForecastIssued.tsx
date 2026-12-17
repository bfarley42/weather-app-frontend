import { formatStationClock } from '../utils/metarTime';
import './Forecast.css';

// "Forecast · issued 1:15 PM" under a modal's title on forecast days.
export default function ForecastIssued({ issuedAt, timezone }: { issuedAt: string | null; timezone: string }) {
  const issued = issuedAt ? formatStationClock(Date.parse(issuedAt), timezone) : null;
  return <div className="forecast-badge-row forecast-modal-issued">
    <span className="forecast-badge">Forecast</span>
    {issued && <span className="forecast-issued">NWS · issued {issued}</span>}
  </div>;
}
