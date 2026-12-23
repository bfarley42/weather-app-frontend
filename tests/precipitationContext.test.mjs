import test from 'node:test';
import assert from 'node:assert/strict';
import { precipitationContext, precipitationDisplay, historicalTileDetails } from '../src/utils/historicalTileDetails.ts';

const full = { expected_hours: 24, precip_hours_with_evidence: 24 };
function day(station_id, local_date, precip_in, trigger) {
  return { station_id, local_date, precip_in, coverage: full, precip_unverified: Boolean(trigger),
    published_observation: { flags: { derived: trigger ? {
      precip_check: { result: 'unverified', triggers: [trigger] },
    } : {} } } };
}

test('KBIX storm stays unverified with all 24 evidence hours', () => {
  const storm = day('KBIX', '2026-06-19', 6.89, 'heavy_day');
  assert.deepEqual(precipitationDisplay(storm), { text: '6.89"', note: 'unverified' });
  assert.equal(historicalTileDetails(storm).precipNote, 'unverified');
  assert.equal(precipitationContext(storm), '');
});

test('KDCY snow and KBHB mixed or cold days retain the measured total and explain undercatch', () => {
  const snowy = day('KDCY', '2025-12-11', 0.01, 'ratio_low');
  snowy.daytime_condition = { weather_hours: { snow: 2 } };
  assert.deepEqual(precipitationDisplay(snowy), { text: '0.01"', note: 'unverified' });
  assert.equal(precipitationContext(snowy), 'Gauges catch less snow.');
  const overnight = day('KBHB', '2026-03-03', 0.1, 'ratio_low');
  overnight.coverage = { ...full, precip_hours_with_evidence: 22 };
  assert.equal(precipitationDisplay(overnight).note, 'unverified · 22 of 24 h');
  assert.equal(precipitationContext(overnight), 'Gauges catch less snow.');
  assert.equal(precipitationContext({ ...snowy, precip_unverified: false }), '');
});

test('KARB verified dry and snow days do not get unverified labels', () => {
  const dry = day('KARB', '2026-06-15', 0);
  assert.deepEqual(precipitationDisplay(dry), { text: '0.00"', note: '' });
  assert.equal(precipitationContext(dry), '');
  assert.equal(precipitationContext({ ...dry, snow_in: 3.4, precip_in: 0.31 }), '');
});

test('current gauge warning is independent of daily verification and uses the calendar date', () => {
  const sample = day('KARB', '2026-06-15', 0);
  const withGauge = (reads, since) => ({ ...sample, gauge_status: { reads, since } });
  const low = withGauge('low', '2026-06-01');
  const note = 'Rain gauge reading low since Jun 1, 2026; totals may be understated.';
  assert.equal(precipitationContext(low), note);
  assert.equal(precipitationDisplay(low).note, '');
  assert.equal(precipitationContext({ ...low, local_date: '2024-06-21' }), note + ' This warning began after the selected day.');
  assert.equal(precipitationContext(withGauge('high', '2026-06-01')), '');
  assert.equal(precipitationContext(withGauge('low', '2026-02-30')), '');
  assert.equal(precipitationContext(withGauge('low', null)), '');
});
