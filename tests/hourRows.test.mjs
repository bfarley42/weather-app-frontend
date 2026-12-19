import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feelsLikeF } from '../src/utils/feelsLike.ts';
import { completeHourRows, withTotalSky } from '../src/utils/skyWindow.ts';
import { feelsLike, hourSummaries, scrubValues, todayTimeline } from '../src/sky/scene.ts';
import { withStoredFeelsLike } from '../src/utils/todayTemperature.ts';

// KARB 2026-12-19 (hourly-day rows as stored: skyc1 is the hour's lowest layer and lags its METAR).
const row = (hour, over = {}) => ({
  ts_local: `2026-12-19T${String(hour).padStart(2, '0')}:00:00`, ts_utc: `2026-12-19T${String(hour + 5).padStart(2, '0')}:00:00+00:00`,
  tmpf: 31, dwpf: 17, relh_pct: 58, avg_wspd_mph: 9.5, drct_deg: 190, feelslike_f: null, precip_in: 0, wxcodes: null,
  ...over,
});
const KARB = [
  row(12, { skyc1: 'OVC', metar: 'KARB 191753Z 19011KT 10SM CLR M01/M08 A3001 RMK AO2 SLP173 T10061078' }),
  row(13, { skyc1: 'CLR', metar: 'KARB 191853Z 19009KT 10SM FEW120 M01/M07 A2998 RMK AO2 SLP161 T10061067' }),
  row(14, { skyc1: 'FEW', tmpf: 32, avg_wspd_mph: 10.9, metar: 'KARB 191953Z 19010KT 10SM FEW060 BKN110 00/M06 A2996 RMK AO2 SLP155 T00001056' }),
  // The 3 PM row before the routine report: IEM sent the special without a temperature.
  row(15, { skyc1: 'BKN', tmpf: null, relh_pct: null, avg_wspd_mph: 11.1, metar: 'KARB 192010Z AUTO 19010KT 10SM BKN060 OVC110 M00/M05 A2996' }),
];

test('one feels-like formula, the same as the backend (api/hour_gaps.py)', () => {
  assert.equal(feelsLikeF(null, 50, 10), null);
  assert.equal(feelsLikeF(32, null, 3), 32);                              // wind chill needs wind above 3 mph
  assert.ok(Math.abs(feelsLikeF(32, null, 10.9) - 23.3) < 0.1);
  assert.ok(Math.abs(feelsLikeF(32, null, 11.1) - 23.2) < 0.1);
  assert.equal(feelsLikeF(60, 50, 20), 60);
  assert.ok(feelsLikeF(92, 60, 5) > 100);                                   // heat index
  assert.equal(feelsLikeF(31, 50, null), 31);
  assert.equal(feelsLike(32, null, 10.9), feelsLikeF(32, null, 10.9));     // scene.ts uses the same one
});

test('hour rows: total sky from sky_total or the METAR, never the lowest layer alone', () => {
  const [noon, one, two, three] = completeHourRows(KARB);
  assert.deepEqual([noon.skyc1, one.skyc1, two.skyc1, three.skyc1], ['CLR', 'FEW', 'BKN', 'OVC']);
  assert.equal(two.skyc1_lowest, 'FEW');
  const [fromTotal] = withTotalSky([{ ts_local: '2026-12-19T12:00:00', skyc1: 'OVC', sky_total: 'BKN',
    metar: 'KARB 191753Z 19011KT 10SM CLR M01/M08 A3001' }]);
  assert.equal(fromTotal.skyc1, 'BKN');                                    // the backend's (blended) total wins
  const [noMetar] = completeHourRows([{ ts_local: '2026-12-19T12:00:00', skyc1: 'SCT' }]);
  assert.equal(noMetar.skyc1, 'SCT');
});

test('hour rows: feels-like filled when missing, kept when present', () => {
  const [, , two] = completeHourRows(KARB);
  assert.ok(Math.abs(two.feelslike_f - 23.3) < 0.1);
  const [kept] = completeHourRows([row(14, { feelslike_f: 21 })]);
  assert.equal(kept.feelslike_f, 21);
  const [none] = completeHourRows([row(14, { tmpf: null })]);
  assert.equal(none.feelslike_f, null);
});

test('the Today temperature modal never blanks a feels-like it already has', () => {
  const day = [row(14, { tmpf: 32, avg_wspd_mph: 10.9, feelslike_f: 23.3 })];
  assert.equal(withStoredFeelsLike(day, [])[0].feelslike_f, 23.3);
  assert.equal(withStoredFeelsLike(day, [{ ...day[0], feelslike_f: 23.1 }])[0].feelslike_f, 23.1);
});

test('KARB 2:15 PM scrubbed: "Feels like" shows whenever a temperature does', () => {
  // The hour row has no temperature, the timeline interpolates 31: feels-like comes from that 31.
  const [summary] = hourSummaries([row(14, { tmpf: null, relh_pct: null, avg_wspd_mph: 12 })], 'past');
  const shown = scrubValues(summary, 31);
  assert.equal(shown.tempF, 31);
  assert.ok(Math.abs(shown.feelsLikeF - 21.5) < 0.1);              // wind chill, 31 F and 12 mph
  assert.equal(scrubValues(null, 31).feelsLikeF, 31);                       // no summary at all: the temperature
  assert.equal(scrubValues(null, null).feelsLikeF, null);                   // "--" only without a temperature
});

test('no displayed hour has a temperature and wind without a feels-like', () => {
  // Today: observed (stored feels-like missing, one with no temperature), now, forecast (no apparent temperature).
  const observed = [...[8, 9, 10, 11].map(h => row(h, { skyc1: 'OVC', feelslike_f: null })), ...KARB];
  const forecast = [16, 17, 18, 19, 20].map(h => ({ local_hour: h, ts_utc: `2026-12-19T${h + 5}:00:00+00:00`, temp_f: 30 - (h - 16),
    feels_like_f: null, wind_mph: h === 18 ? 2 : 12, humidity_pct: 70, condition: { label: 'Cloudy', sky_code: 'OVC', wx_code: null } }));
  const now = { label: 'Cloudy', skyCode: 'OVC', wxCode: null, tempF: 32, feelsLikeF: 23, windMph: 11, windDirDeg: 190, row: {} };
  const views = {
    today: todayTimeline(observed, forecast, 15 * 60 + 15, { minutes: 0, cloud_cover_pct: 100 }, now).summaries,
    todayCompleted: todayTimeline(completeHourRows(observed), forecast, 15 * 60 + 15, { minutes: 0, cloud_cover_pct: 100 }, now).summaries,
    past: hourSummaries(observed, 'past'),
    forecast: hourSummaries(forecast, 'forecast'),
  };
  for (const [name, hours] of Object.entries(views)) {
    assert.ok(hours.length > 0, name);
    for (const h of hours) {
      if (h.tempF != null && h.windMph != null) assert.notEqual(h.feelsLikeF ?? null, null, `${name} ${h.hour}:00`);
      // The scrubbed hero: interpolated temperature when the hour has none.
      const shown = scrubValues(h, h.tempF ?? 31);
      if (shown.tempF != null) assert.notEqual(shown.feelsLikeF ?? null, null, `${name} scrubbed ${h.hour}:00`);
    }
  }
});
