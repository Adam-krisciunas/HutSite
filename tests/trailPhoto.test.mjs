import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';

const image = readFileSync(new URL('../public/images/baldy-camp.jpg', import.meta.url));
const secret = 'test-only';
const request = (env, method = 'GET', admin = '', body, id = 'philmont-baldy') =>
  worker.fetch(new Request('https://camp.test/api/trail-photo?id=' + id, {
    method, body, headers: { 'Content-Type': 'image/jpeg', 'X-Admin-Key': admin },
  }), env);

test('a static camp can still show local copies without public storage', async () => {
  const res = await request({});
  assert.equal(res.status, 204);
  assert.equal(res.headers.has('X-Trail-Publishing'), false);
  assert.equal((await request({ LOGBOOK_KV: new Map() }, 'PUT', secret, image)).status, 503);
});

test('public photos are scoped to one hike and only the owner can replace or remove them', async () => {
  const entries = new Map();
  const env = {
    TRAIL_PHOTO_KEY: secret,
    LOGBOOK_KV: {
      get: id => entries.get(id),
      put: (id, data) => entries.set(id, data),
      delete: id => entries.delete(id),
    },
  };
  assert.equal((await request(env)).headers.get('X-Trail-Publishing'), 'on');
  assert.equal((await request(env, 'PUT', 'wrong', image)).status, 401);
  assert.equal((await request(env, 'PUT', secret, 'invalid')).status, 415);
  assert.equal((await request(env, 'PUT', secret, new Uint8Array(2097153))).status, 413);
  assert.equal((await request(env, 'PUT', secret, image, '../bad')).status, 400);
  assert.equal(entries.size, 0);
  assert.equal((await request(env, 'PUT', secret, image)).status, 204);
  assert.ok(entries.has('photo:philmont-baldy'));
  assert.equal((await request(env, 'GET', '', undefined, 'zion-canyon')).status, 204);
  assert.equal((await request(env, 'DELETE')).status, 401);
  const res = await request(env);
  assert.equal(res.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), image);
  assert.equal((await request(env, 'DELETE', secret)).status, 204);
  assert.equal((await request(env)).status, 204);
});

test('photo publishing rejects foreign origins and handles storage outages without leaking error details', async () => {
  let writes = 0;
  const env = { TRAIL_PHOTO_KEY: secret, LOGBOOK_KV: {
    get() { throw Error('private storage details'); },
    put() { writes++; },
  }};
  const res = await worker.fetch(new Request('https://camp.test/api/trail-photo?id=trail', {
    method:'PUT', body:image, headers:{Origin:'https://other.test', 'Content-Type':'image/jpeg', 'X-Admin-Key':secret},
  }), env);
  assert.equal(res.status, 403);
  assert.equal(writes, 0);
  const unavailable = await request(env);
  assert.equal(unavailable.status, 503);
  assert.equal(await unavailable.text(), '');
});
