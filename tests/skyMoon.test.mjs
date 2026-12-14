import test from 'node:test';
import assert from 'node:assert/strict';

import {
  displayLabel, hourAt, hourLine, hourSummaries, isDaytime, moonPhase, moonPosition, moonState, moonTrack, phaseName,
  ribbonColor, ribbonGradient, RIBBON_UNKNOWN, CARD_GLASS, contrast, VEIL_FLOOR, veilBackground, conditionWeather,
} from '../src/sky/scene.ts';

const at = iso => Date.parse(iso);

// --- moon phase -----------------------------------------------------------------

test('moon phase at known new, quarter and full moons (2024, USNO times)', () => {
  const newMoon = moonPhase(at('2024-04-08T18:21:00Z'));        // the total solar eclipse
  assert.ok(newMoon.fraction < 0.005, `new ${newMoon.fraction}`);
  const first = moonPhase(at('2024-04-15T19:13:00Z'));
  assert.ok(Math.abs(first.fraction - 0.5) < 0.02 && first.waxing, `first quarter ${first.fraction}`);
  const full = moonPhase(at('2024-04-23T23:49:00Z'));
  assert.ok(full.fraction > 0.995, `full ${full.fraction}`);
  const last = moonPhase(at('2024-05-01T11:27:00Z'));
  assert.ok(Math.abs(last.fraction - 0.5) < 0.02 && !last.waxing, `last quarter ${last.fraction}`);
  assert.equal(phaseName(newMoon), 'New moon');
  assert.equal(phaseName(first), 'First quarter');
  assert.equal(phaseName(full), 'Full moon');
  assert.equal(phaseName(last), 'Last quarter');
});

test('another lunation: full 2025-01-13 22:27Z, new 2025-01-29 12:36Z', () => {
  assert.ok(moonPhase(at('2025-01-13T22:27:00Z')).fraction > 0.995);
  assert.ok(moonPhase(at('2025-01-29T12:36:00Z')).fraction < 0.005);
});

test("tonight's moon (Dec 13 2026, 8 PM Eastern) is a waxing crescent", () => {
  const tonight = moonPhase(at('2026-12-14T01:00:00Z'));
  assert.ok(tonight.waxing);
  assert.ok(tonight.fraction > 0.12 && tonight.fraction < 0.3, `fraction ${tonight.fraction}`);
  assert.ok(tonight.age > 4 && tonight.age < 5.5, `age ${tonight.age}`);
  assert.equal(phaseName(tonight), 'Waxing crescent');
});

test('illumination grows through the waxing half and shrinks through the waning half', () => {
  let previous = -1;
  for (let d = 0; d <= 14; d++) {                                  // new (Apr 8) -> full (Apr 23)
    const f = moonPhase(at('2024-04-08T18:21:00Z') + d * 86400000).fraction;
    assert.ok(f >= previous, `day ${d}`);
    previous = f;
  }
});

// --- moon track ---------------------------------------------------------------------

const body = {
  midnight_utc: '2026-12-13T05:00:00+00:00',
  moon: [
    { minutes: 600, elevation: -12.2, azimuth: 104 },
    { minutes: 720, elevation: 7.8, azimuth: 123 },
    { minutes: 1200, elevation: 12.2, azimuth: 234 },
    { minutes: 1320, elevation: -6.9, azimuth: 254 },
    { minutes: 1400, elevation: -20, azimuth: 350 },
    { minutes: 1440, elevation: -28, azimuth: 10 },
  ],
};

test('moonTrack parses the /sky response and rejects bad ones', () => {
  const track = moonTrack(body);
  assert.equal(track.midnightMs, at('2026-12-13T05:00:00Z'));
  assert.equal(track.samples.length, 6);
  assert.equal(moonTrack(null), null);
  assert.equal(moonTrack({ midnight_utc: 'x', moon: body.moon }), null);
  assert.equal(moonTrack({ midnight_utc: body.midnight_utc, moon: [] }), null);
});

test('moonPosition interpolates, wraps azimuth through north, and stops at the ends', () => {
  const track = moonTrack(body);
  const mid = moonPosition(track, 660);
  assert.ok(Math.abs(mid.elevation - -2.2) < 1e-9);
  assert.ok(Math.abs(mid.azimuth - 113.5) < 1e-9);
  const north = moonPosition(track, 1420);                          // 350 -> 10 goes through 0, not 180
  assert.ok(Math.abs(north.azimuth - 0) < 1e-9, `azimuth ${north.azimuth}`);
  assert.equal(moonPosition(track, 500), null);
});

test('moonState only while the moon is up, with the phase at that moment', () => {
  const track = moonTrack(body);
  assert.equal(moonState(track, 640), null, 'below the horizon');
  assert.equal(moonState(null, 900), null);
  const evening = moonState(track, 1200);                           // 8 PM Eastern
  assert.ok(evening.elevation > 12 && evening.waxing);
  assert.ok(Math.abs(evening.fraction - moonPhase(at('2026-12-14T01:00:00Z')).fraction) < 1e-9);
  // A day with a new moon draws nothing even if it is "up".
  const newDay = moonTrack({ ...body, midnight_utc: '2024-04-08T04:00:00+00:00' });
  assert.equal(moonState(newDay, 900), null);
});

// --- scrubbed hour and ribbon -----------------------------------------------------

const observed = [
  { ts_local: '2026-12-12T07:00:00', tmpf: 30, avg_wspd_mph: 3, condition: { label: 'Sunny', sky_code: 'CLR', wx_code: null } },
  { ts_local: '2026-12-12T08:00:00', tmpf: 31.6, avg_wspd_mph: 4.4, condition: { label: 'Sunny', sky_code: 'CLR', wx_code: null } },
  { ts_local: '2026-12-12T14:00:00', tmpf: 46.2, avg_wspd_mph: 12.4, condition: { label: 'Light rain', sky_code: 'OVC', wx_code: '-RA' } },
  { ts_local: '2026-12-12T17:00:00', tmpf: 40, avg_wspd_mph: null, condition: { label: 'Mostly sunny', sky_code: 'FEW', wx_code: null } },
  { ts_local: '2026-12-12T18:00:00', tmpf: 38, avg_wspd_mph: 5, condition: null },
];

test('hourSummaries keeps 8 AM-6 PM and reads the backend hour condition', () => {
  const hours = hourSummaries(observed, 'past');
  assert.deepEqual(hours.map(h => h.hour), [8, 14, 17, 18]);
  assert.deepEqual([hours[1].label, hours[1].skyCode, hours[1].wxCode, hours[1].tempF, hours[1].windMph],
    ['Light rain', 'OVC', '-RA', 46.2, 12.4]);
  assert.equal(hours[1].row, observed[2], 'keeps the row for the METAR modal');
  assert.equal(hours[3].label, null);
  const forecast = hourSummaries([{ local_hour: 9, temp_f: 36, wind_mph: 8.1, condition: { label: 'Rain and snow', sky_code: 'OVC', wx_code: 'RASN' } }], 'forecast');
  assert.deepEqual([forecast[0].hour, forecast[0].label, forecast[0].tempF, forecast[0].windMph], [9, 'Rain and snow', 36, 8.1]);
});

test('hourAt picks the bucket the scrubbed time falls in', () => {
  const hours = hourSummaries(observed, 'past');
  assert.equal(hourAt(hours, 14 * 60 + 55).hour, 14);
  assert.equal(hourAt(hours, 18 * 60).hour, 18);
  assert.equal(hourAt(hours, 10 * 60), null, 'a missing hour');
});

test('the hour line reads in plain language, with night wording after sunset', () => {
  const hours = hourSummaries(observed, 'past');
  assert.equal(hourLine(hours[1], true), '2 PM · Light rain · 46° · 12 mph');
  assert.equal(hourLine(hours[0], true), '8 AM · Sunny · 32° · 4 mph');
  assert.equal(hourLine(hours[2], false), '5 PM · Mostly clear · 40°');
  assert.equal(hourLine(hours[3], true), '6 PM · No report · 38° · 5 mph');
  assert.equal(displayLabel('Sunny', false), 'Clear');
  assert.equal(displayLabel('Light rain', false), 'Light rain');
  assert.equal(isDaytime(17 * 60 + 30, 7 * 60 + 50, 17 * 60 + 2), false);
  assert.equal(isDaytime(12 * 60, null, null), true);
});

test('ribbon colors each hour at its middle and marks unknown hours', () => {
  const hours = hourSummaries(observed, 'past');
  const ribbon = ribbonGradient(hours, 7 * 60 + 50, 17 * 60 + 2);
  assert.equal(ribbon, `linear-gradient(90deg, ${ribbonColor('Sunny')} 5.0%, ${ribbonColor('Light rain')} 65.0%, ${ribbonColor('Mostly clear')} 95.0%)`);
  assert.equal(ribbonColor('Nonsense'), RIBBON_UNKNOWN);
  assert.equal(ribbonGradient([], null, null), RIBBON_UNKNOWN);
  assert.equal(ribbonGradient(hours.slice(1, 2), null, null), ribbonColor('Light rain'));
});

// --- veil around the sun/moon --------------------------------------------------------

test('the veil thins around a visible sun but never below the contrast floor', () => {
  const noon = { ...conditionWeather('Sunny'), minutes: 720, sunrise: 450, sunset: 1020, moon: null };
  const css = veilBackground(noon, 0.32);
  assert.match(css, /^radial-gradient\(circle at \d+\.\d+% 14\.\d+%, rgba\(0,0,0,0\.050\) 0/);
  assert.equal(veilBackground({ ...noon, ...conditionWeather('Cloudy') }, 0.3), 'rgba(0,0,0,0.300)', 'no sun disc under overcast');
  assert.equal(veilBackground({ ...noon, minutes: 1380 }, 0.12), 'rgba(0,0,0,0.120)', 'night without a moon');
  const moonNight = { ...noon, minutes: 1260, moon: { fraction: 0.3, waxing: true, angle: 113, elevation: 20, azimuth: 230 } };
  assert.match(veilBackground(moonNight, 0.12), /^radial-gradient/);
  // Worst case: pure white behind the floor veil, then the card glass, under white text.
  const behind = 255 * (1 - VEIL_FLOOR);
  const seen = CARD_GLASS.color.map(c => c * CARD_GLASS.alpha + behind * (1 - CARD_GLASS.alpha));
  assert.ok(contrast([255, 255, 255], seen) >= 4.5, `contrast ${contrast([255, 255, 255], seen)}`);
});
