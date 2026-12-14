import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTimeline, clockLabel, conditionWeather, daylight, defaultMinutes, forecastSkyHours, hourWeather,
  observationWeather, observedHours, parseClock, parseWxCodes, sceneFromProps, textContrast, weatherAt,
  WINDOW_END, WINDOW_START,
} from '../src/sky/scene.ts';

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} != ${expected}`);

// --- sunrise / sunset handling ------------------------------------------------

test('parseClock reads 12-hour, 24-hour and ISO times', () => {
  assert.equal(parseClock('7:55 AM'), 475);
  assert.equal(parseClock('12:05 AM'), 5);
  assert.equal(parseClock('12:30 PM'), 750);
  assert.equal(parseClock('5:02 pm'), 1022);
  assert.equal(parseClock('17:02'), 1022);
  assert.equal(parseClock('17:02:45'), 1022);
  assert.equal(parseClock('2026-07-15T06:12:00-04:00'), 372);   // station-local ISO
  assert.equal(parseClock(615), 615);
  assert.equal(parseClock('sometime'), null);
  assert.equal(parseClock(null), null);
  assert.equal(parseClock(Number.NaN), null);
});

test('daylight: night, dawn, day, dusk around sunrise and sunset', () => {
  const rise = 7 * 60, set = 17 * 60;
  const night = daylight(3 * 60, rise, set);
  assert.equal(night.phase, 'night');
  assert.equal(night.light, 0);
  assert.equal(night.sun, null);

  const dawn = daylight(rise, rise, set);
  assert.equal(dawn.phase, 'dawn');
  assert.equal(dawn.twilight, 1);
  close(dawn.light, 0.5);
  assert.equal(dawn.sun, 0);

  const noon = daylight(12 * 60, rise, set);
  assert.equal(noon.phase, 'day');
  assert.equal(noon.light, 1);
  assert.equal(noon.twilight, 0);
  close(noon.sun, 0.5);

  const dusk = daylight(set + 20, rise, set);
  assert.equal(dusk.phase, 'dusk');
  assert.ok(dusk.light > 0 && dusk.light < 0.5);
  assert.equal(dusk.sun, null, 'sun is below the horizon after sunset');

  assert.equal(daylight(set + 60, rise, set).phase, 'night');
});

test('daylight: light rises monotonically through dawn', () => {
  let previous = -1;
  for (let m = 6 * 60; m <= 8 * 60; m += 5) {
    const { light } = daylight(m, 7 * 60, 17 * 60);
    assert.ok(light >= previous, `light dipped at ${m}`);
    previous = light;
  }
});

test('daylight: polar day and night, and default sun times when unknown', () => {
  assert.deepEqual(daylight(2 * 60, null, null, 'day'), { phase: 'day', light: 1, twilight: 0, sun: 0.5 });
  assert.deepEqual(daylight(12 * 60, null, null, 'night'), { phase: 'night', light: 0, twilight: 0, sun: null });
  // Unknown and not polar: 6:00 / 18:00.
  assert.equal(daylight(12 * 60, null, null).phase, 'day');
  assert.equal(daylight(23 * 60, null, null).phase, 'night');
  assert.equal(daylight(6 * 60, null, null).phase, 'dawn');
});

test('daylight: a short winter day never reaches full light at a twilight edge', () => {
  // 4 hours of sun: the twilight ramps overlap but light stays in [0, 1].
  for (let m = 0; m < 24 * 60; m += 10) {
    const d = daylight(m, 10 * 60, 14 * 60);
    assert.ok(d.light >= 0 && d.light <= 1);
    assert.ok(d.twilight >= 0 && d.twilight <= 1);
  }
  assert.equal(daylight(12 * 60, 10 * 60, 14 * 60).phase, 'day');
});

test('sceneFromProps parses sun times and the local time', () => {
  const scene = sceneFromProps({ condition: 'Sunny', localTime: '2:30 PM', sunrise: '7:45 AM', sunset: '17:05' });
  assert.equal(scene.minutes, 870);
  assert.equal(scene.sunrise, 465);
  assert.equal(scene.sunset, 1025);
  assert.equal(scene.cloudCover, 3);
});

test('sceneFromProps: precipitation props override the label', () => {
  const snow = sceneFromProps({ condition: 'Partly cloudy', precipType: 'snow', precipIntensity: 0.4, cloudCover: 70, windMph: 12, localTime: 600 });
  assert.equal(snow.snow, 0.4);
  assert.equal(snow.rain, 0);
  assert.equal(snow.cloudCover, 70);
  assert.equal(snow.windMph, 12);
  const mix = sceneFromProps({ condition: 'Cloudy', precipType: 'mix', precipIntensity: 1, localTime: 600 });
  assert.equal(mix.rain, 0.75);
  assert.equal(mix.snow, 0.75);
  const dry = sceneFromProps({ condition: 'Heavy rain', precipType: 'none', localTime: 600 });
  assert.equal(dry.rain, 0);
});

// --- hour -> scene mapping ------------------------------------------------------

test('hourWeather: precipitation amount sets intensity', () => {
  const at = (precip_in) => hourWeather({ minutes: 600, precip_in, temp_f: 50 }).rain;
  assert.equal(at(0), 0);
  assert.equal(at(0.005), 0, 'a trace is not rain');
  assert.equal(at(0.02), 0.35);
  assert.equal(at(0.12), 0.65);
  assert.equal(at(0.4), 1);
});

test('hourWeather: an uncoded amount below freezing is snow', () => {
  const w = hourWeather({ minutes: 600, precip_in: 0.05, temp_f: 28 });
  assert.equal(w.snow, 0.35);
  assert.equal(w.rain, 0);
});

test('hourWeather: weather codes and intensity', () => {
  const heavy = hourWeather({ minutes: 600, wx_flags: { rain: true }, wx_intensity: 'heavy' });
  assert.equal(heavy.rain, 1);
  const drizzle = hourWeather({ minutes: 600, wx_flags: { drizzle: true } });
  assert.equal(drizzle.rain, 0.2);
  const lightButWet = hourWeather({ minutes: 600, wx_flags: { rain: true }, wx_intensity: 'light', precip_in: 0.35 });
  assert.equal(lightButWet.rain, 1, 'the larger of amount and code wins');
  const mix = hourWeather({ minutes: 600, wx_flags: { rain: true, snow: true }, wx_intensity: 'moderate' });
  close(mix.rain, 0.65 * 0.75);
  close(mix.snow, 0.65 * 0.75);
  const freezing = hourWeather({ minutes: 600, wx_flags: { freezing: true }, wx_intensity: 'light' });
  assert.equal(freezing.rain, 0.35);
  assert.equal(freezing.snow, 0);
});

test('hourWeather: fog, mist, thunder and missing cover', () => {
  assert.equal(hourWeather({ minutes: 600, wx_flags: { fog: true } }).fog, 1);
  assert.equal(hourWeather({ minutes: 600, wxcodes: '-RA BR' }).fog, 0.4);
  assert.equal(hourWeather({ minutes: 600, wxcodes: 'BRZ' }).fog, 0, 'BR must be a whole token');
  const storm = hourWeather({ minutes: 600, wx_flags: { thunder: true } });
  assert.equal(storm.thunder, 1);
  assert.equal(storm.cloudCover, 90, 'missing cover with a storm assumes a heavy sky');
  assert.equal(hourWeather({ minutes: 600 }).cloudCover, null, 'missing cover alone stays unknown');
  assert.equal(hourWeather({ minutes: 600, cloud_cover_pct: 25, precip_in: 0.1 }).cloudCover, 25);
});

test('parseWxCodes matches the backend rules', () => {
  assert.deepEqual(parseWxCodes('+TSRA BR'), { flags: { thunder: true, rain: true }, intensity: 'heavy' });
  assert.deepEqual(parseWxCodes('VCSH -SN'), { flags: { snow: true }, intensity: 'light' });
  assert.deepEqual(parseWxCodes('BLSN'), { flags: {}, intensity: null });
  assert.deepEqual(parseWxCodes('MIFG'), { flags: {}, intensity: null });
  assert.deepEqual(parseWxCodes('FG'), { flags: { fog: true }, intensity: null });
  assert.deepEqual(parseWxCodes('-FZRA'), { flags: { freezing: true }, intensity: 'light' });
  assert.deepEqual(parseWxCodes(null), { flags: {}, intensity: null });
});

test('observationWeather: latest METAR codes to a full scene', () => {
  const w = observationWeather('BKN', '-RA', 14, 55);
  assert.equal(w.cloudCover, 75);
  assert.equal(w.rain, 0.35);
  assert.equal(w.windMph, 14);
  assert.equal(w.tempF, 55);
  const unknown = observationWeather(null, null, null, null);
  assert.equal(unknown.cloudCover, 0);
  assert.equal(unknown.windMph, 0);
});

test('observedHours maps hourly-day rows and falls back to codes on older APIs', () => {
  const hours = observedHours([
    { ts_local: '2026-07-15 06:00:00', tmpf: 60 },                      // the whole day is kept
    { ts_local: '2026-07-15 09:00:00', tmpf: 70, avg_wspd_mph: 8, cloud_cover_pct: 40,
      precip_in: 0.02, wx_flags: { rain: true }, wx_intensity: 'light', wxcodes: '-RA' },
    { ts_local: '2026-07-15 10:00:00', tmpf: 72, skyc1: 'FEW', sky_total: 'OVC', wxcodes: '+TSRA' },
    { ts_local: '2026-07-15 11:00:00', tmpf: 74, skyc1: 'SCT' },
  ]);
  assert.equal(hours.length, 4);
  assert.equal(hours[0].minutes, 390, '6 AM sits at the middle of its hour');
  hours.shift();
  assert.deepEqual(hours[0], {
    minutes: 570, cloud_cover_pct: 40, precip_in: 0.02, wx_flags: { rain: true }, wx_intensity: 'light',
    wxcodes: '-RA', wind_mph: 8, temp_f: 70,
  });
  assert.equal(hours[1].cloud_cover_pct, 100, 'total cover wins over the lowest layer');
  assert.deepEqual(hours[1].wx_flags, { thunder: true, rain: true });
  assert.equal(hours[1].wx_intensity, 'heavy');
  assert.equal(hours[2].cloud_cover_pct, 44);
});

test('forecastSkyHours maps forecast-hours rows', () => {
  const [hour] = forecastSkyHours([{ local_hour: 14, cloud_cover_pct: 80, precip_in: 0.01, wx_flags: { snow: true },
    wx_intensity: 'light', wind_mph: 11, temp_f: 30 }]);
  assert.deepEqual(hour, { minutes: 870, cloud_cover_pct: 80, precip_in: 0.01, wx_flags: { snow: true },
    wx_intensity: 'light', wind_mph: 11, temp_f: 30 });
});

// --- interpolation ------------------------------------------------------------

test('buildTimeline sorts, drops duplicate buckets and fills gaps', () => {
  const frames = buildTimeline([
    { minutes: 690, cloud_cover_pct: 80, temp_f: 64, wind_mph: 10 },
    { minutes: 570, cloud_cover_pct: 20, temp_f: 60, wind_mph: null },
    { minutes: 630, cloud_cover_pct: null, temp_f: null, wind_mph: null },
    { minutes: 570, cloud_cover_pct: 99, temp_f: 99 },                      // duplicate bucket
  ]);
  assert.deepEqual(frames.map(f => f.minutes), [570, 630, 690]);
  assert.equal(frames[0].weather.cloudCover, 20, 'first row for a bucket wins');
  close(frames[1].weather.cloudCover, 50, 1e-9);
  close(frames[1].weather.tempF, 62, 1e-9);
  assert.equal(frames[0].weather.windMph, 10, 'an edge gap copies the nearest value');
  assert.equal(frames[1].weather.windMph, 10);
});

test('buildTimeline: no data at all uses calm, clear defaults', () => {
  const [frame] = buildTimeline([{ minutes: 600 }]);
  assert.deepEqual(frame.weather, { cloudCover: 0, rain: 0, snow: 0, fog: 0, thunder: 0, windMph: 0, tempF: null });
});

test('weatherAt interpolates between hours and holds at the ends', () => {
  const frames = buildTimeline([
    { minutes: 570, cloud_cover_pct: 0, temp_f: 60, wind_mph: 4 },
    { minutes: 630, cloud_cover_pct: 100, temp_f: 70, wind_mph: 20, precip_in: 0.4 },
  ]);
  const mid = weatherAt(frames, 600);
  close(mid.cloudCover, 50);
  close(mid.tempF, 65);
  close(mid.windMph, 12);
  close(mid.rain, 0.5);
  assert.equal(weatherAt(frames, WINDOW_START).tempF, 60);
  assert.equal(weatherAt(frames, WINDOW_END).tempF, 70);
  assert.deepEqual(weatherAt([], 600).cloudCover, 0);
});

test('weatherAt is continuous across an hour boundary', () => {
  const frames = buildTimeline([570, 630, 690].map((minutes, i) => ({ minutes, cloud_cover_pct: [10, 90, 30][i], temp_f: 50 + i })));
  for (let m = 570; m < 690; m += 1) {
    const step = Math.abs(weatherAt(frames, m + 1).cloudCover - weatherAt(frames, m).cloudCover);
    assert.ok(step <= 80 / 60 + 1e-9, `jump at ${m}`);
  }
});

test('defaultMinutes picks the hour that shows the classified condition', () => {
  const frames = buildTimeline([
    { minutes: 570, cloud_cover_pct: 10 },
    { minutes: 690, cloud_cover_pct: 50, precip_in: 0.05, temp_f: 50 },
    { minutes: 810, cloud_cover_pct: 95, wx_flags: { thunder: true, rain: true }, wx_intensity: 'heavy' },
    { minutes: 930, cloud_cover_pct: 85 },
  ]);
  assert.equal(defaultMinutes(frames, 'Thunderstorms'), 810);
  assert.equal(defaultMinutes(frames, 'Heavy rain'), 810);
  assert.equal(defaultMinutes(frames, 'Mostly sunny'), 570);
  assert.equal(defaultMinutes(frames, 'Partly cloudy'), 690);
  assert.equal(defaultMinutes(frames, 'Mostly cloudy'), 930);
  assert.equal(defaultMinutes(frames, 'Snow'), 720, 'no snow anywhere: noon');
  assert.equal(defaultMinutes(frames, null), 720);
  assert.equal(defaultMinutes([], 'Sunny'), 720);
});

test('defaultMinutes breaks ties toward noon', () => {
  const frames = buildTimeline([570, 660, 750, 1050].map(minutes => ({ minutes, cloud_cover_pct: 0 })));
  assert.equal(defaultMinutes(frames, 'Sunny'), 750);
});

test('clockLabel never prints 60 minutes', () => {
  assert.equal(clockLabel(480), '8:00 AM');
  assert.equal(clockLabel(719.7), '12:00 PM');
  assert.equal(clockLabel(1080), '6:00 PM');
  assert.equal(clockLabel(0), '12:00 AM');
});

// --- readability --------------------------------------------------------------

test('white text on the card glass stays above 4.5:1 for every sky', () => {
  const labels = ['Sunny', 'Mostly sunny', 'Partly cloudy', 'Mostly cloudy', 'Cloudy', 'Fog', 'Light rain',
    'Heavy rain', 'Snow', 'Thunderstorms', 'Freezing rain'];
  let worst = Infinity;
  for (const style of ['soft', 'papercut']) {
    for (const condition of labels) {
      for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
        const ratio = textContrast({ ...conditionWeather(condition), minutes, sunrise: 6 * 60 + 10, sunset: 20 * 60 + 40 }, style);
        worst = Math.min(worst, ratio);
        assert.ok(ratio >= 4.5, `${style} ${condition} ${minutes}: ${ratio.toFixed(2)}`);
      }
    }
  }
  assert.ok(worst >= 4.5);
});
