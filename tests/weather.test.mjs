import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { Weather } from '../src/scene/weather.js';

const sky = { setWeather() {} };
const manager = { ...sky, getQuality: () => 'eco' };

test('fronts move through camp with a rare clear-night aurora and a soft flash in rain', () => {
  const scene = new Scene();
  const weather = new Weather(scene);
  weather.seed = 0;
  const advance = seconds => {
    for (let i = 0; i < seconds * 10; i++) weather.update(.1, false, false, sky, manager);
  };
  advance(6);
  assert.equal(weather.current, 'Clear');
  assert.ok(weather.curtain > .99);
  advance(70);
  assert.equal(weather.current, 'Mist');
  assert.ok(weather.mist > .99 && weather.curtain < .01);
  advance(70);
  assert.equal(weather.current, 'Rain');
  assert.ok(weather.rainMesh.visible && !weather.snowMesh.visible);
  assert.equal(weather.rainMesh.geometry.drawRange.count, 2300);
  weather.clock = weather.nextFlash - .1;
  advance(1);
  assert.ok(weather.flash > 0);
  weather.dispose();
  assert.equal(scene.children.length, 0);
});

test('reduced motion holds a still sky and manual weather, with no daylight aurora or lightning', () => {
  const weather = new Weather(new Scene());
  weather.mode = 'Snow';
  weather.aurora = 'On';
  weather.update(.1, true, false, sky, manager);
  assert.equal(weather.curtain, 1);
  assert.ok(weather.snowMesh.visible);
  weather.mode = 'Rain';
  weather.update(100, true, true, sky, manager);
  assert.equal(weather.curtain, 0);
  assert.equal(weather.flash, 0);
  assert.equal(weather.clock, 0);
  assert.equal(weather.wind, 0);
  assert.ok(!weather.snowMesh.visible && weather.rainMesh.visible);
  weather.dispose();
});
