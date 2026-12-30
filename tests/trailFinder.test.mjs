import test from 'node:test';
import assert from 'node:assert/strict';
import { findTrails } from '../src/ui/panels/trailFinder.js';

const trails = [
  { title: 'Zion Canyon', state: 'UT', stateName: 'Utah', region: 'Southwestern Utah' },
  { title: 'Baldy Mountain', state: 'NM', stateName: 'New Mexico', area: 'Philmont Scout Ranch',
    tags: ['12er', 'Sangre de Cristo'] },
  { title: 'Bryce Canyon', state: 'UT', stateName: 'Utah' },
  { title: 'Butte', state: 'MT', stateName: 'Montana', area: 'Súmmít' },
];
const matches = s => findTrails(trails, s).map(h => h.title);

test('trail finder matches state codes, word prefixes, punctuation, accents and multiple fields', () => {
  assert.deepEqual(matches('Ut'), ['Bryce Canyon', 'Zion Canyon']);
  assert.deepEqual(matches('canyon Utah'), ['Bryce Canyon', 'Zion Canyon']);
  assert.deepEqual(matches('sAngre de Cristo, NM'), ['Baldy Mountain']);
  assert.deepEqual(matches('DE'), []);
  assert.deepEqual(matches('new mex 12er phil'), ['Baldy Mountain']);
  assert.deepEqual(matches('summit'), ['Butte']);
  assert.deepEqual(matches('unknown'), []);
});

test('browsing sorts by state and title without reordering the map pins', () => {
  assert.deepEqual(matches(' '), ['Butte', 'Baldy Mountain', 'Bryce Canyon', 'Zion Canyon']);
  assert.equal(trails[0].title, 'Zion Canyon');
});
