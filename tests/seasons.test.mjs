import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Raycaster, Scene, Vector3 } from 'three';
import { EasterEggsSystem } from '../src/scene/easterEggs.js';
import { CampEnvironment } from '../src/scene/environment.js';
import { initialSeason, seasonFor, seasons } from '../src/scene/seasons.js';
import { Weather } from '../src/scene/weather.js';

test('Auto follows the northern calendar and a valid share link takes priority', () => {
  const year = Array.from({length:12}, (_,month) => seasonFor('Auto', new Date(2026,month,1)));
  assert.deepEqual(year, ['Winter','Winter','Spring','Spring','Spring','Summer',
    'Summer','Summer','Autumn','Autumn','Autumn','Winter']);
  assert.equal(initialSeason('?season=SuMmeR&time=night','Spring'), 'Summer');
  assert.equal(initialSeason('?season=auto','Winter'), 'Auto');
  assert.equal(initialSeason('?season=bogus','Spring'), 'Spring');
  assert.equal(initialSeason('', 'bad'), 'Auto');
  assert.equal(seasonFor('Autumn', new Date(2026,1,1)), 'Autumn');
});

test('automatic snow is seasonal, manual weather is independent', () => {
  const weather = new Weather(new Scene());
  const sky = {setWeather() {}};
  const manager = {...sky, getQuality: () => 'eco'};
  for (const season of seasons.slice(1)) {
    weather.season = season;
    weather.mode = 'Auto';
    const cycle = new Set();
    for (let i=1;i<=8;i++) {
      weather.clock = 70*i;
      weather.update(.01,false,true,sky,manager);
      cycle.add(weather.current);
    }
    assert.equal(cycle.has('Snow'), season === 'Winter');
    weather.mode = 'Snow';
    weather.update(.01,true,true,sky,manager);
    assert.equal(weather.current,'Snow');
  }
  weather.dispose();
});

test('season changes reuse batches, respect motion settings and restore the same colours', () => {
  const scene = new Scene();
  const camp = new CampEnvironment(scene, null, [], 'Spring');
  const {flowers, crowns, litter, drift} = camp.details;
  const size = camp.group.children.length;
  const flowerColors = flowers.instanceColor.array.slice();
  const peak = camp.group.getObjectByName('baldy-mountain-peak').geometry.attributes.color;
  const springPeak = peak.array.slice();
  assert.ok(flowers.visible && !litter.visible);
  camp.setSeason('Autumn');
  camp.update(.1,1,'high',{wind:.3});
  assert.ok(drift.visible && litter.visible && !flowers.visible);
  camp.update(.1,2,'eco',{wind:0});
  assert.equal(drift.visible,false);
  camp.setSeason('Winter');
  const start = camp._snowCover.value;
  camp.update(3,5,'eco',{snow:1});
  assert.ok(camp._snowCover.value > start);
  assert.ok(!crowns.visible && !flowers.visible && !litter.visible);
  camp.setSeason('Summer');
  camp.setSeason('Spring');
  assert.deepEqual(peak.array,springPeak);
  assert.deepEqual(flowers.instanceColor.array,flowerColors);
  assert.equal(camp._snowCover.value,0);
  assert.equal(camp.group.children.length,size);
  camp.setDaylight(true);
  camp.setSeason('Winter');
  assert.equal(camp.daylight,true);
  camp.dispose();
  assert.equal(scene.children.length,0);
});

test('new seasonal vegetation leaves the woodland discoveries in view from camp', () => {
  const secrets = JSON.parse(readFileSync(new URL('../public/content/secrets.json', import.meta.url))).woodsSecrets;
  const system = new EasterEggsSystem(null, secrets);
  const scene = new Scene();
  const camp = new CampEnvironment(scene, null, secrets, 'Spring');
  const eye = new Vector3(0,2.25,6.75);
  scene.updateMatrixWorld(true);
  // Spring has the densest canopy and the full set of flowers.
  const plants = camp.details.meshes.filter(mesh => mesh.visible);
  for (const {id} of secrets) {
    const direction = system.getSecretWorldPosition(id).sub(eye);
    const distance = direction.length();
    const ray = new Raycaster(eye, direction.normalize(), 0, distance);
    assert.equal(ray.intersectObjects(plants,false).length, 0, id);
  }
  camp.dispose();
  system.dispose();
});
