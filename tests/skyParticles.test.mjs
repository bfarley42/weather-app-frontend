import test from 'node:test';
import assert from 'node:assert/strict';

import {
  areaScale, conditionWeather, nextQuality, QUALITY_MIN, rainCount, snowCount, snowDrift, snowFall,
  sunBehindClouds, sunPlacement,
} from '../src/sky/scene.ts';

const noon = (label, extra = {}) => ({ ...conditionWeather(label), minutes: 720, sunrise: 450, sunset: 1020, ...extra });

test('a faint sun shows through clouds by day, dimmer and more diffuse as cover rises', () => {
  const at = cover => sunBehindClouds(1, cover, 0, 0, 0);
  assert.equal(at(0.05).behind, 0, 'clear sky: the real disc is visible instead');
  assert.ok(at(0.6).behind > at(0.85).behind && at(0.85).behind > at(1).behind, 'dimmer with more cover');
  assert.ok(at(1).behind > 0.1, 'still visible under full overcast without precipitation');
  assert.ok(at(1).spread > at(0.6).spread, 'more diffuse with more cover');
  assert.equal(sunBehindClouds(1, 1, 0.65, 0, 0).behind, 0, 'hidden: full overcast with rain');
  assert.equal(sunBehindClouds(1, 0.98, 0, 0.65, 0).behind, 0, 'hidden: full overcast with snow');
  assert.ok(sunBehindClouds(1, 0.8, 0.35, 0, 0).behind > 0, 'broken cloud with showers: still glimpsed');
  assert.equal(sunBehindClouds(0, 0.9, 0, 0, 0).behind, 0, 'night: nothing');
  // Through the scene: Cloudy at noon shows it, Snow (overcast) hides it, night has none.
  assert.ok(sunPlacement(noon('Cloudy')).behind > 0);
  assert.equal(sunPlacement(noon('Snow')).behind, 0);
  assert.equal(sunPlacement(noon('Cloudy', { minutes: 22 * 60 })), null);
});

test('rain: more drops by day than at night, scaled by sky size and quality', () => {
  assert.equal(rainCount(0, 1), 0);
  assert.ok(rainCount(0.65, 1) > rainCount(0.65, 0) * 1.5, 'day has noticeably more');
  assert.equal(rainCount(1, 0), 240, 'night at full rain is unchanged');
  assert.equal(rainCount(1, 0, 1, 0.5), 120, 'quality halves it');
});

test('snow density scales with intensity: flurries sparse, moderate fills, heavy denser', () => {
  const flurries = snowCount(conditionWeather('Flurries').snow);
  const light = snowCount(conditionWeather('Light snow').snow);
  const moderate = snowCount(conditionWeather('Snow').snow);
  const heavy = snowCount(conditionWeather('Heavy snow').snow);
  assert.ok(flurries < 90 && light < 120, `sparse: ${flurries}, ${light}`);
  assert.ok(moderate >= 350, `moderate fills the view: ${moderate}`);
  assert.ok(heavy >= 2 * moderate, `heavy denser: ${heavy}`);
  assert.ok(snowCount(1, 2.2) > snowCount(1, 1), 'bigger sky, more flakes');
  assert.equal(areaScale(390, 844), 1);
  assert.equal(areaScale(1920, 1080), 2.2, 'capped on large screens');
  assert.equal(areaScale(200, 300), 0.6, 'floored on tiny ones');
});

test('wind drives snow: calm sway, slanted at 15 mph, gusty sideways at 25+', () => {
  const angle = (mph, t = 0) => Math.atan2(snowDrift(mph, t), snowFall(mph) + 36) * 180 / Math.PI;
  assert.equal(snowDrift(0, 3), 0);
  assert.ok(angle(5) < 25, `light wind: ${angle(5).toFixed(0)}°`);
  assert.ok(angle(15) >= 40, `15 mph clearly slanted: ${angle(15).toFixed(0)}°`);
  // Steady below ~18 mph; gusts vary the drift over time from 25 mph.
  const range = mph => { const v = Array.from({ length: 200 }, (_, i) => snowDrift(mph, i * 0.1)); return Math.max(...v) / Math.min(...v); };
  assert.equal(range(15), 1, 'no gusts at 15 mph');
  assert.ok(range(25) > 1.3, `gusty at 25 mph: x${range(25).toFixed(2)}`);
  assert.ok(angle(25) > 55, `mostly sideways at 25 mph: ${angle(25).toFixed(0)}°`);
});

test('adaptive quality: drops when frames run long, recovers slowly, never below the floor', () => {
  const target = 33.3;
  const slow = Array(30).fill(50), ok = Array(30).fill(33.4);
  assert.equal(nextQuality(1, slow, Array(30).fill(5), target), 0.8, 'missed frames');
  assert.equal(nextQuality(1, ok, Array(30).fill(20), target), 0.8, 'draw takes most of the frame');
  assert.equal(nextQuality(0.8, ok, Array(30).fill(4), target), 0.85, 'headroom: recover a little');
  assert.equal(nextQuality(1, ok, Array(30).fill(4), target), 1);
  let q = 1; for (let i = 0; i < 20; i++) q = nextQuality(q, slow, slow, target);
  assert.equal(q, QUALITY_MIN);
  assert.equal(nextQuality(0.7, [], [], target), 0.7, 'no samples: unchanged');
});
