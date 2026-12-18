import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { EasterEggsSystem } from '../src/scene/easterEggs.js';
import { wildlifeSpecies } from '../src/scene/wildlife.js';

const root = new URL('../public/', import.meta.url);
const content = name => JSON.parse(readFileSync(new URL('content/' + name + '.json', root)));
const animals = content('secrets').woodsSecrets.filter(item => item.type === 'eyes');
const roster = {
  'Harris’s Hawk': 'hawk',
  'Snowy Owl': 'owl',
  'Red-tailed Hawk': 'hawk',
  'Tapir': 'tapir',
  'Orange Salamander': 'salamander',
  'Water Monitor': 'monitor',
  'Mountain Lion': 'lion',
  'Red Fox': 'fox',
  'Timber Rattlesnake': 'rattlesnake',
  'Black-tailed Deer': 'deer',
};

test('the field notes and model manifest have exactly the ten campsite animals', () => {
  const slots = content('models').secrets;
  assert.deepEqual(animals.map(a => a.name).sort(), Object.keys(roster).sort());
  assert.deepEqual(animals.map(a => a.id).sort(), Object.keys(slots).filter(id => id.startsWith('eyes-')).sort());
  for (const animal of animals) {
    assert.equal(wildlifeSpecies(animal), roster[animal.name]);
    const { url, detailUrl } = slots[animal.id];
    for (const asset of [url, detailUrl].filter(Boolean)) assert.ok(existsSync(new URL(asset, root)), asset);
  }
});

test('every wildlife sculpt is distinct, reachable by the UV beam and selectable at its eye line', () => {
  const system = new EasterEggsSystem(null, animals);
  const origin = new THREE.Vector3(0, 2.25, 6.75);
  const uniforms = system.uvUniforms;
  uniforms.uUvOrigin.value.copy(origin);
  uniforms.uUvActive.value = 1;
  const shapes = new Set();
  assert.equal(system.getInteractables().length, 0);
  for (const { id } of animals) {
    const direction = system.getSecretWorldPosition(id).sub(origin).normalize();
    assert.ok(THREE.MathUtils.radToDeg(Math.asin(direction.y)) >= -14, id + ' below camera limit');
    uniforms.uUvDir.value.copy(direction);
    for (let i = 0; i < 20; i++) system.update(0.05, i * 0.05);
    const hits = new THREE.Raycaster(origin, direction).intersectObjects(system.getInteractables(), false);
    assert.equal(hits[0]?.object.userData.secretId, id);
    const sculpt = system.createSpecimen(id).children[0].geometry;
    for (const attribute of Object.values(sculpt.attributes)) assert.ok(attribute.array.every(Number.isFinite), id);
    shapes.add(createHash('sha256').update(sculpt.attributes.position.array).digest('hex'));
  }
  assert.equal(shapes.size, animals.length);
  assert.ok(Object.values(system.getRevealStates()).every(s => s.discovered));
  system.dispose();
});
