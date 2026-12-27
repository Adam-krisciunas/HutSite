import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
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

test('a narrow camera skips offscreen plants and restores them after a turn or season change', () => {
  const camp = new CampEnvironment(new Scene(), null, [], 'Spring');
  const camera = new PerspectiveCamera(52, 390/844, .1, 100);
  camera.position.set(0, 2.25, 6.75);
  camera.zoom = .56;
  camera.updateProjectionMatrix();
  const {crowns, flowers} = camp.details;
  const fullCount = crowns.count;
  function look(z) {
    camera.lookAt(0, 1, z);
    camera.updateMatrixWorld();
    camp.update(.016, 0, 'auto', {wind:0}, camera);
    return [crowns, flowers].map(mesh => ({
      transforms: mesh.instanceMatrix.array.slice(0, mesh.count*16),
      colors: mesh.instanceColor.array.slice(0, mesh.count*3),
    }));
  }
  const front = look(0);
  assert.ok(crowns.count > 0 && crowns.count < fullCount/2);
  assert.ok(flowers.count > 0);
  const version = crowns.instanceMatrix.version;
  look(0);
  assert.equal(crowns.instanceMatrix.version, version);
  const back = look(15);
  assert.ok(crowns.count > 0);
  assert.notDeepEqual(back[0].transforms, front[0].transforms);
  assert.deepEqual(look(0), front);
  camp.setSeason('Winter');
  look(0);
  assert.equal(crowns.visible, false);
  camp.setSeason('Summer');
  assert.notDeepEqual(look(0)[0].colors, front[0].colors);
  camp.setSeason('Spring');
  assert.deepEqual(look(0), front);
  camp.dispose();
});

test('night culling preserves the complete forest for daytime shadows and restores it after sunset', () => {
  const camp = new CampEnvironment(new Scene(), null, [], 'Spring');
  const camera = new PerspectiveCamera(52, 390/844, .1, 100);
  camera.position.set(0, 2.25, 6.75);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const mesh = name => camp.group.getObjectByName(name);
  const pine = mesh('forest-pine-canopy');
  const grass = mesh('clearing-grasses');
  const original = pine.instanceMatrix.array.slice();
  const colors = pine.instanceColor.array.slice();
  const fullGrass = grass.count;
  const tick = () => camp.update(.016, 0, 'auto', {wind:0}, camera);
  tick();
  const nightCount = pine.count;
  assert.ok(nightCount > 0 && nightCount < pine.instanceMatrix.count);
  assert.ok(grass.count < fullGrass);
  camp.setDaylight(true);
  tick();
  assert.equal(pine.count, pine.instanceMatrix.count);
  assert.deepEqual(pine.instanceMatrix.array, original);
  assert.deepEqual(pine.instanceColor.array, colors);
  camp.setDaylight(false);
  tick();
  assert.equal(pine.count, nightCount);
  camp.dispose();
});
