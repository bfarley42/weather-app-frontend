import test from 'node:test';
import assert from 'node:assert/strict';

import {
  displayLabel, hourAt, hourLine, hourSummaries, isDaytime, moonPhase, moonPosition, moonState, moonTrack, phaseName,
  ribbonColor, ribbonGradient, RIBBON_UNKNOWN, feelsLike, todayTimeline, hourCaption, compass, trackPos, DAY_END, PLAY_START, playbackStart, feelsColor, daylightColor, daylightGradient, DAYLIGHT_NIGHT, DAYLIGHT_TWILIGHT, DAYLIGHT_DAY, sunTimes, sunLevel, RIBBON_MODES, CARD_GLASS, contrast, VEIL_FLOOR, veilBackground, conditionWeather,
} from '../src/sky/scene.ts';
import { comfortLevel } from '../src/utils/comfort.ts';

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

test('hourSummaries keeps the whole day and reads the backend hour condition', () => {
  const hours = hourSummaries(observed, 'past');
  assert.deepEqual(hours.map(h => h.hour), [7, 8, 14, 17, 18]);
  assert.ok(hours.every(h => h.kind === 'observed'));
  const rain = hours[2];
  assert.deepEqual([rain.label, rain.skyCode, rain.wxCode, rain.tempF, rain.windMph],
    ['Light rain', 'OVC', '-RA', 46.2, 12.4]);
  assert.equal(rain.row, observed[2], 'keeps the row for the METAR modal');
  assert.equal(hours[4].label, null);
  const forecast = hourSummaries([
    { local_hour: 9, temp_f: 36, feels_like_f: 29, wind_mph: 8.1, wind_dir_deg: 270, condition: { label: 'Rain and snow', sky_code: 'OVC', wx_code: 'RASN' } },
    { local_hour: 0, temp_f: 30, wind_mph: 2, condition: null },
  ], 'forecast');
  assert.deepEqual(forecast.map(h => h.hour), [0, 9], 'sorted, midnight included');
  assert.deepEqual([forecast[1].kind, forecast[1].label, forecast[1].tempF, forecast[1].feelsLikeF, forecast[1].windMph, forecast[1].windDirDeg],
    ['forecast', 'Rain and snow', 36, 29, 8.1, 270]);
  assert.equal(forecast[0].feelsLikeF, 30, 'no NWS apparent temperature: computed (calm, so the temperature)');
});

test('feels-like follows the NWS wind chill and heat index rules', () => {
  assert.equal(Math.round(feelsLike(20, 50, 15)), 6);       // NWS wind chill table: 20F, 15 mph -> 6F
  assert.equal(Math.round(feelsLike(0, 50, 30)), -26);      // 0F, 30 mph -> -26F
  assert.equal(feelsLike(40, 50, 2), 40, 'calm: no wind chill');
  assert.equal(feelsLike(65, 90, 20), 65, 'between the rules: the temperature');
  assert.equal(Math.round(feelsLike(90, 60, 5)), 100);      // NWS heat index table: 90F, 60% -> 100F
  assert.equal(Math.round(feelsLike(96, 40, 5)), 101);      // 96F, 40% -> 101F
  assert.equal(feelsLike(null, 50, 10), null);
  const past = hourSummaries([{ ts_local: '2026-12-12T09:00:00', tmpf: 20, relh_pct: 50, avg_wspd_mph: 15, drct_deg: 315 }], 'past');
  assert.equal(Math.round(past[0].feelsLikeF), 6);
  assert.equal(past[0].windDirDeg, 315);
});

test('Today: observations before now, the live value for now, the forecast after', () => {
  const fc = [9, 14, 15, 20].map(h => ({ local_hour: h, temp_f: 40 + h, wind_mph: 5, cloud_cover_pct: 50, condition: { label: 'Cloudy', sky_code: 'OVC', wx_code: null } }));
  const live = { label: 'Partly Cloudy', skyCode: 'SCT', wxCode: null, tempF: 47.5, feelsLikeF: 44, windMph: 9, windDirDeg: 200, row: {} };
  const nowSky = { minutes: 0, cloudCover: 40, precip: null, wind: 9 };
  const { hours, summaries } = todayTimeline(observed, fc, 14 * 60 + 25, nowSky, live);
  assert.deepEqual(summaries.map(h => `${h.hour}${h.kind[0]}`), ['7o', '8o', '14n', '15f', '20f'],
    'observed 14:00 and forecast 9/14 are dropped: the current hour is the live value');
  assert.equal(summaries[2].tempF, 47.5);
  assert.ok(hours.some(h => h.minutes === 14 * 60 + 25), 'the live keyframe sits at the current minute');
  assert.ok(hours.every(h => h.minutes < 14 * 60 || h.minutes >= 15 * 60 || h.minutes === 14 * 60 + 25));
  assert.equal(hourAt(summaries, 14 * 60 + 50).kind, 'now');
  assert.equal(hourCaption(summaries[2]), 'Now');
  assert.equal(hourCaption(summaries[3]), 'Forecast for 3 PM');
  assert.equal(hourCaption(summaries[0]), 'Observed at 7 AM');
  assert.equal(hourCaption({ hour: 0, kind: 'observed' }), 'Observed at 12 AM');
  assert.equal(hourLine(summaries[2], true), 'Now · Partly Cloudy · 48° · Cool', 'comfort from the live feels-like (44°)');
});

test('hourAt picks the bucket the scrubbed time falls in', () => {
  const hours = hourSummaries(observed, 'past');
  assert.equal(hourAt(hours, 14 * 60 + 55).hour, 14);
  assert.equal(hourAt(hours, 18 * 60).hour, 18);
  assert.equal(hourAt(hours, 7 * 60 + 10).hour, 7, 'before 8 AM is scrubbable');
  assert.equal(hourAt(hours, 10 * 60), null, 'a missing hour');
  assert.equal(hourAt([{ hour: 23 }], DAY_END).hour, 23, 'midnight at the end is the 11 PM hour');
  assert.equal(PLAY_START, 8 * 60);
});

test('fresh playback uses the exact Now marker on Today, including midnight', () => {
  for (const minute of [0, 6 * 60 + 15, 14 * 60 + 37, DAY_END - 1]) {
    assert.equal(playbackStart(minute), minute);
  }
});

test('past and forecast timelines have no Now marker and start at 8 AM', () => {
  assert.equal(playbackStart(null), 8 * 60);
});

test('the hour line reads in plain language, with night wording after sunset', () => {
  const hours = hourSummaries(observed, 'past');
  // The comfort word follows the hour's feels-like (wind chill here), not the air temperature.
  assert.equal(Math.round(hours[2].feelsLikeF), 41);
  assert.equal(hourLine(hours[2], true), '2 PM · Light rain · 46° · Cool');
  assert.equal(Math.round(hours[1].feelsLikeF), 27);
  assert.equal(hourLine(hours[1], true), '8 AM · Sunny · 32° · Chilly');
  assert.equal(hourLine(hours[3], false), '5 PM · Mostly clear · 40° · Cool', 'no wind: feels like the temperature');
  assert.equal(hourLine(hours[4], true), '6 PM · No report · 38° · Chilly');
  assert.equal(hourLine({ hour: 9, kind: 'forecast', label: 'Cloudy', tempF: null, feelsLikeF: null }, true), '9 AM · Cloudy',
    'unknown temperature and feels-like: no comfort word');
  assert.equal(displayLabel('Sunny', false), 'Clear');
  assert.equal(displayLabel('Light rain', false), 'Light rain');
  assert.equal(isDaytime(17 * 60 + 30, 7 * 60 + 50, 17 * 60 + 2), false);
  assert.equal(isDaytime(12 * 60, null, null), true);
  assert.deepEqual([compass(0), compass(200), compass(359), compass(-90), compass(null)], ['N', 'SSW', 'N', 'W', null]);
});

test('ribbon spans midnight to midnight, colors each hour at its middle, dims outside 8-6', () => {
  const hours = hourSummaries(observed, 'past');
  const ribbon = ribbonGradient(hours, 7 * 60 + 50, 17 * 60 + 2);
  const [dim, colors] = ribbon.split(/, (?=linear-gradient)/);
  assert.ok(dim.startsWith(`linear-gradient(90deg, rgba(15,23,42,0.45) 0, rgba(15,23,42,0.45) ${trackPos(480)}, transparent ${trackPos(480)}`));
  assert.ok(dim.includes(`transparent ${trackPos(1080)}, rgba(15,23,42,0.45) ${trackPos(1080)}`));
  assert.ok(trackPos(480).endsWith('* 0.3333)') && trackPos(1080).endsWith('* 0.7500)'));
  const stop = h => `calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * ${((h * 60 + 30) / 1440).toFixed(4)})`;
  assert.equal(colors, `linear-gradient(90deg, ${ribbonColor('Clear')} ${stop(7)}, ${ribbonColor('Sunny')} ${stop(8)}, `
    + `${ribbonColor('Light rain')} ${stop(14)}, ${ribbonColor('Mostly clear')} ${stop(17)}, ${RIBBON_UNKNOWN} ${stop(18)})`);
  assert.equal(trackPos(0), 'calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * 0.0000)');
  assert.equal(trackPos(DAY_END), 'calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * 1.0000)');
  assert.equal(ribbonColor('Nonsense'), RIBBON_UNKNOWN);
  assert.equal(ribbonColor('Mostly Clear'), ribbonColor('Mostly clear'), 'case-insensitive');
  assert.ok(ribbonGradient([], null, null).endsWith(`, ${RIBBON_UNKNOWN}`));
  assert.ok(ribbonGradient(hours.slice(2, 3), null, null).endsWith(`, ${ribbonColor('Light rain')}`));
});

test('the "Feels like" ribbon colors each hour by its comfort level', () => {
  const s = (hour, kind, feelsLikeF) => ({ hour, kind, label: 'Cloudy', feelsLikeF });
  const ribbon = ribbonGradient([s(8, 'observed', 30), s(14, 'observed', 70), s(20, 'observed', null)], null, null, 'feels');
  const stop = h => `calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * ${((h * 60 + 30) / 1440).toFixed(4)})`;
  assert.ok(ribbon.endsWith(`linear-gradient(90deg, ${comfortLevel(30).color} ${stop(8)}, ${comfortLevel(70).color} ${stop(14)}, ${RIBBON_UNKNOWN} ${stop(20)})`));
  assert.equal(feelsColor(30), '#38bdf8', 'Chilly');
  assert.equal(feelsColor(null), RIBBON_UNKNOWN);
  assert.ok(ribbonGradient([s(8, 'observed', 30)], null, null).endsWith(ribbonColor('Cloudy')), 'conditions is the default');
  const today = ribbonGradient([s(9, 'observed', 90), s(10, 'now', 90), s(11, 'forecast', 90)], null, null, 'feels');
  assert.equal((today.match(/rgba\(249,115,22,0\.5\)/g) || []).length, 1, 'forecast hours faded in this mode too');
});

test('on Today the forecast part of the ribbon is faded, the observed part solid', () => {
  const s = (hour, kind, label) => ({ hour, kind, label });
  const ribbon = ribbonGradient([s(9, 'observed', 'Rain'), s(10, 'now', 'Rain'), s(11, 'forecast', 'Rain')], null, null);
  assert.ok(ribbon.includes(`${ribbonColor('Rain')} calc`), 'observed and now solid');
  assert.equal((ribbon.match(/rgba\(59,130,246,0\.5\)/g) || []).length, 1, 'one faded forecast stop');
  const fcDay = ribbonGradient([s(9, 'forecast', 'Rain'), s(10, 'forecast', 'Rain')], null, null);
  assert.ok(!fcDay.includes('0.5)'), 'forecast days (no "now") stay solid');
});

// --- daylight ribbon ---------------------------------------------------------------

// KDTW from astral (civil dawn, sunrise, solar noon, sunset, civil dusk), local minutes.
const clock = (h, m, sec = 0) => h * 60 + m + sec / 60;
const SEASONS = {
  winter: { day: '2026-12-21', dawn: clock(7, 26, 32), sunrise: clock(7, 59, 5), noon: clock(12, 31, 9), sunset: clock(17, 3, 56), dusk: clock(17, 36, 29) },
  summer: { day: '2026-06-21', dawn: clock(5, 21, 59), sunrise: clock(5, 57, 21), noon: clock(13, 35, 2), sunset: clock(21, 13, 2), dusk: clock(21, 48, 24) },
};
const gray = v => [v, v, v];
const round = c => c.map(Math.round);
const SUNRISE_GRAY = gray((128 + 230) / 2);       // halfway through the twilight -> day blend

for (const [season, t] of Object.entries(SEASONS)) {
  test(`daylight ribbon, ${season} (${t.day}): night, mid-twilight, sunrise, noon, sunset`, () => {
    const sun = { dawn: t.dawn, sunrise: t.sunrise, sunset: t.sunset, dusk: t.dusk, polar: null };
    const at = m => round(daylightColor(m, sun));
    assert.deepEqual(at(0), DAYLIGHT_NIGHT, 'midnight');
    assert.deepEqual(at(t.dawn - 30), DAYLIGHT_NIGHT, 'before dawn');
    assert.deepEqual(at(t.dusk + 30), DAYLIGHT_NIGHT, 'after dusk');
    assert.deepEqual(at((t.dawn + t.sunrise) / 2), DAYLIGHT_TWILIGHT, 'mid morning twilight');
    assert.deepEqual(at((t.sunset + t.dusk) / 2), DAYLIGHT_TWILIGHT, 'mid evening twilight');
    assert.deepEqual(at(t.sunrise), SUNRISE_GRAY, 'sunrise');
    assert.deepEqual(at(t.noon), DAYLIGHT_DAY, 'noon');
    assert.deepEqual(at(t.sunset), SUNRISE_GRAY, 'sunset');
    // Smooth, monotonic blends: never darker going into the day, never lighter going out.
    for (let m = t.dawn - 15; m < t.noon; m += 1) assert.ok(sunLevel(m + 1, sun) >= sunLevel(m, sun) - 1e-9, `morning ${m}`);
    for (let m = t.noon; m < t.dusk + 15; m += 1) assert.ok(sunLevel(m + 1, sun) <= sunLevel(m, sun) + 1e-9, `evening ${m}`);
  });
}

test('daylight colors are neutral grays only: dark gray, mid gray, ~10% gray', () => {
  assert.deepEqual([DAYLIGHT_NIGHT, DAYLIGHT_TWILIGHT, DAYLIGHT_DAY], [gray(64), gray(128), gray(230)]);
  const sun = { ...SEASONS.winter, polar: null };
  for (let m = 0; m <= 1440; m += 1) {
    const [r, g, b] = daylightColor(m, sun);
    assert.ok(r === g && g === b, `gray at ${m}`);
  }
});

test('daylight: summer is light far longer than winter', () => {
  const w = { ...SEASONS.winter, polar: null }, s = { ...SEASONS.summer, polar: null };
  assert.equal(sunLevel(clock(7, 0), s), 2);
  assert.equal(sunLevel(clock(7, 0), w), 0);
  assert.equal(sunLevel(clock(20, 0), s), 2);
  assert.equal(sunLevel(clock(20, 0), w), 0);
});

test('daylight: polar day, polar night with midday twilight, white night, dusk after midnight', () => {
  assert.equal(sunLevel(0, { dawn: null, sunrise: null, sunset: null, dusk: null, polar: 'day' }), 2);
  const polarNight = { dawn: clock(11, 0), sunrise: null, sunset: null, dusk: clock(14, 0), polar: 'night' };
  assert.equal(sunLevel(clock(3, 0), polarNight), 0);
  assert.equal(sunLevel(clock(12, 30), polarNight), 1);
  const whiteNight = { dawn: null, sunrise: clock(3, 30), sunset: clock(22, 30), dusk: null, polar: null };
  assert.equal(sunLevel(clock(0, 30), whiteNight), 1, 'never darker than twilight');
  assert.equal(sunLevel(clock(12, 0), whiteNight), 2);
  const lateDusk = { dawn: clock(2, 40), sunrise: clock(4, 0), sunset: clock(23, 0), dusk: clock(0, 30), polar: null };
  assert.equal(sunLevel(clock(0, 10), lateDusk), 1, 'still twilight after midnight');
  assert.equal(sunLevel(clock(1, 30), lateDusk), 0);
  assert.equal(sunLevel(clock(23, 45), lateDusk), 1);
});

test('daylight gradient: stops at both midnights and around each event, lined up with the thumb', () => {
  const sun = { ...SEASONS.winter, polar: null };
  const g = daylightGradient(sun);
  assert.ok(g.startsWith('linear-gradient(90deg, #404040 calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * 0.0000)'));
  assert.ok(g.endsWith('#404040 calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * 1.0000))'));
  assert.equal((g.match(/#[0-9a-f]{6} calc/g) || []).length, 2 + 4 * 5);
  assert.ok(g.includes(`#b3b3b3 calc(var(--thumb, 18px) / 2 + (100% - var(--thumb, 18px)) * ${(Math.round(SEASONS.winter.sunrise * 10) / 10 / 1440).toFixed(4)})`), 'sunrise stop');
  assert.equal(ribbonGradient([{ hour: 8, kind: 'observed', label: 'Rain' }], 450, 1020, 'daylight', sun), g,
    'daylight mode ignores conditions and has no 8-6 dimming');
  // Until /sky answers: civil twilight estimated as 30 minutes either side of sunrise/sunset.
  assert.deepEqual(sunTimes(450, 1020), { dawn: 420, sunrise: 450, sunset: 1020, dusk: 1050 });
  assert.deepEqual(sunTimes(450, 1020, { dawn: 425, dusk: 1046, polar: null }), { dawn: 425, sunrise: 450, sunset: 1020, dusk: 1046, polar: null });
  assert.deepEqual(RIBBON_MODES, ['daylight', 'conditions', 'feels']);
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
