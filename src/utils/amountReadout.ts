import { forecastInches, type BlockHour } from './forecastRows.ts';
import { precipLabel } from './historicalPrecipitation.ts';
import { hourFormatter, type todayRain } from './todayForecast.ts';

export function measuredAmount(hour: number, value: number | null) {
  const time = (hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM');
  if (value == null) return time + ' · No report';
  return time + ' · Measured ' + (value === 0 ? 'No precipitation' : precipLabel(value));
}

// Use the same half-open period and prorated amount as the bar. The chance
// belongs to the selected hour, even when the plotted line shows a block peak.
export function amountReadouts(rows: { ts_utc: string; pop_pct: number | null }[], bars: BlockHour[],
  timezone: string, today?: ReturnType<typeof todayRain>, snow = false) {
  const clock = hourFormatter(timezone);
  const time = (iso: string) => clock.format(Date.parse(iso));
  return rows.map((row, index) => {
    const observation = today?.rows[index];
    if (observation && !observation.forecast)
      return measuredAmount(Number(observation.ts_local.slice(11, 13)), observation.measured);
    const first = time(row.ts_utc) + ' · Forecast ' +
      (row.pop_pct == null ? 'chance unavailable' : row.pop_pct + '% chance');
    const bar = bars[index];
    if (!bar?.start || !bar.end || !bar.amount) return first;
    const from = Date.parse(bar.start);
    const period = today?.blocks.find(b => b.from === from);
    const start = period && period.sourceStart < period.from ? 'Now' : time(bar.start);
    return first + '\n' + start + '-' + time(bar.end) + ': ' + forecastInches(bar.amount, snow ? 1 : 2) + ' expected';
  });
}
