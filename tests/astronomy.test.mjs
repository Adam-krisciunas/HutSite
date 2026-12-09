import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createProjection, horizontalAngles } from '../src/scene/astronomy.js';

const rows = JSON.parse(readFileSync(new URL('../src/content/brightStars.json', import.meta.url)));
const catalog = new Map(rows.map(([hip, ra, dec]) => [hip, [ra, dec]]));

// Astropy 8 AltAz, ICRS input from the catalog, zero pressure and sea-level observer.
// Include west/east longitudes, both hemispheres, the RA wrap and stars below the horizon.
for (const [latitude, longitude, utc, reference] of [
  [47.42, -121.41, '2026-12-09T08:00:00Z', [[11767,359.5452,47.9588],[53910,44.9517,38.1264],[54061,38.7213,40.5058],[24436,177.2487,34.3727],[60718,139.1939,-49.7680]]],
  [-33.87, 151.21, '2027-07-01T12:00:00Z', [[60718,212.6035,41.6411],[11767,0.3062,-34.4415],[71683,206.3301,56.7203]]],
  [0, 0, '2000-01-01T12:00:00Z', [[32349,182.7663,-73.2622]]],
]) {
  test(`catalog bearings at ${latitude}, ${longitude} on ${utc}`, () => {
    const project = createProjection({ latitude, longitude, utc });
    for (const [hip, az, alt] of reference) {
      const { azimuth, altitude } = horizontalAngles(project(...catalog.get(hip)));
      assert.ok(Math.abs((azimuth - az + 540) % 360 - 180) < 0.05, `HIP ${hip} azimuth ${azimuth}`);
      assert.ok(Math.abs(altitude - alt) < 0.05, `HIP ${hip} altitude ${altitude}`);
    }
  });
}
