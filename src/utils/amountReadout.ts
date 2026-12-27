import { forecastInches, type BlockHour } from './forecastRows.ts';
import { precipLabel } from './historicalPrecipitation.ts';
import { hourFormatter, type todayRain } from './todayForecast.ts';

function hourLabel(hour: number) {
  return (hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM');
}

export function measuredAmount(hour: number, value: number | null) {
  const time = hourLabel(hour);
  if (value == null) return time + ' · No report';
  return time + ' · Measured ' + (value === 0 ? 'No precipitation' : precipLabel(value));
}

// Use the same half-open period and prorated amount as the bar.
export function amountReadouts(rows: { ts_utc: string; pop_pct: number | null }[], bars: BlockHour[],
  timezone: string, today?: ReturnType<typeof todayRain>, snow = false) {
  const clock = hourFormatter(timezone);
  const time = (iso: string) => clock.format(Date.parse(iso));
  return rows.map((row, index) => {
    const observation = today?.rows[index];
    if (today && observation && !observation.forecast) {
      const first = measuredAmount(Number(observation.ts_local.slice(11, 13)), observation.measured);
      const group = today.groups[observation.group];
      if (observation.measured == null || group.amount == null) return first;
      const start = observation.group * 3;
      const total = group.trace && group.amount === 0 ? 'Trace' : group.amount.toFixed(2) + '"';
      return first + '\n' + hourLabel(start) + '-' + hourLabel((start + 3) % 24) + ': ' + total + ' total';
    }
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
