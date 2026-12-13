import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDaytimeCondition, daytimeSecondary, daytimeWindowTitle } from '../src/utils/daytimeCondition.ts';

const KDEN_DEC_3 = { label: 'Rain and snow', sky_label: 'Cloudy', sky_code: 'OVC', wx_code: 'RASN', wind_modifier: 'Windy',
  notes: ['Rain and snow until 2 PM'], partial: false, window_end_hour: 18, hours_observed: 10, amounts_known: true,
  precip_in: 0.2, precip_hours: 5, cloud_cover_pct: 100, sunshine_hours: 0.4, sunshine_pct: 5, sunshine_daylight_hours: 9 };

test('parses a full day', () => {
  const day = parseDaytimeCondition(KDEN_DEC_3);
  assert.equal(day.label, 'Rain and snow');
  assert.equal(day.wx_code, 'RASN');
  assert.deepEqual(day.notes, ['Rain and snow until 2 PM']);
  assert.equal(daytimeSecondary(day), 'Windy · Rain and snow until 2 PM');
});

test('lenient with missing or unknown fields', () => {
  assert.equal(parseDaytimeCondition(null), null);
  assert.equal(parseDaytimeCondition('Sunny'), null);
  const day = parseDaytimeCondition({ label: 'Sunny', wind_modifier: 'Gale', notes: ['Morning fog', 3, ''] });
  assert.equal(day.wind_modifier, null);
  assert.deepEqual(day.notes, ['Morning fog']);
  assert.equal(day.window_end_hour, 18);
  assert.equal(day.amounts_known, true);
  assert.equal(daytimeSecondary(day), 'Morning fog');
  assert.equal(daytimeSecondary(parseDaytimeCondition({ label: 'Sunny' })), null);
  assert.equal(daytimeSecondary(null), null);
});

test('window wording for Today so far', () => {
  assert.equal(daytimeWindowTitle(parseDaytimeCondition({ partial: true, window_end_hour: 11 }), 'Cloud cover'), 'Cloud cover, 8 AM to 11 AM so far');
  assert.equal(daytimeWindowTitle(parseDaytimeCondition({ partial: true, window_end_hour: 15 }), 'Sunshine'), 'Sunshine, 8 AM to 3 PM so far');
  assert.equal(daytimeWindowTitle(parseDaytimeCondition(KDEN_DEC_3), 'Sunshine'), 'Sunshine, 8 AM to 6 PM');
});
