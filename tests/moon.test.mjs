import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OBSERVATION } from '../src/scene/astronomy.js';
import { moonAt, moonlitNight, trailEvening } from '../src/scene/moon.js';

test('trail evenings follow the local solar date without using the browser time zone', () => {
  const now = Date.parse('2026-12-31T23:15:00Z');
  assert.equal(trailEvening(-105.21, now), '2027-01-01T05:01Z');
  assert.equal(trailEvening(150, now), '2027-01-01T12:00Z');
  assert.equal(trailEvening(-120, Date.parse('2027-01-01T01:00Z')), '2027-01-01T06:00Z');
});

const rad = Math.PI / 180;
const delta = (a,b) => Math.abs((a-b+540)%360 - 180);

// PyEphem 4.2.1, pressure and elevation zero. Reference lit fraction derived
// from apparent Sun–Moon separation, neglecting the finite solar distance.
// Tilt is the position angle toward the Sun, clockwise from screen right.
for (const [latitude, longitude, utc, az, alt, lit, tilt] of [
  [36.63, -105.21, '2026-12-09T06:00:00Z', 300.6573, -74.3554, 0.00201, -18.620],
  [36.63, -105.21, '2026-12-24T07:01:00Z', 161.4073, 79.7044, 0.99820, -153.130],
  [51.48, 0, '2025-02-05T20:00:00Z', 224.8286, 54.4844, 0.55299, 42.798],
  [-33.87, 151.21, '2027-07-01T12:00:00Z', 129.5057, -77.8082, 0.09826, 50.034],
  [0, 0, '2000-01-01T12:00:00Z', 257.2065, 30.5696, 0.23424, -116.994],
]) {
  test(`Moon at ${latitude}, ${longitude} on ${utc}`, () => {
    const m = moonAt({latitude,longitude,utc});
    assert.ok(Math.hypot(delta(m.azimuth,az)*Math.cos(alt*rad),m.altitude-alt) < .05);
    assert.ok(Math.abs(m.lit-lit) < .002);
    assert.ok(delta(m.tilt,tilt) < .5);
    assert.ok(m.angularRadius/rad > .23 && m.angularRadius/rad < .30);
  });
}

test('a solar eclipse has a dark disc even high in the sky', () => {
  const m = moonAt({ latitude:43.12, longitude:-77.61, utc:'2024-04-08T19:20:00Z' });
  assert.equal(m.phase,'New moon');
  assert.ok(m.lit < .00001 && Math.abs(m.altitude-44.75) < .05);
});

test('moonlit night advances the snapshot to a bright Moon in a dark sky', () => {
  assert.equal(moonlitNight(DEFAULT_OBSERVATION),'2026-12-24T05:01Z');
  for (const [latitude, longitude] of [[36.63,-105.21],[-33.87,151.21],[90,-180],[-90,180]]) {
    const site = { ...DEFAULT_OBSERVATION, latitude, longitude };
    const utc = moonlitNight(site);
    assert.ok(Date.parse(utc) > Date.parse(site.utc));
    const m = moonAt({ ...site, utc });
    assert.ok(m.lit >= .99 && m.solarAltitude < -6 && m.altitude >= 18);
  }
  assert.equal(moonlitNight({...DEFAULT_OBSERVATION,utc:'2100-12-31T23:59Z'}),null);
});
