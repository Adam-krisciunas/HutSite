import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequestDelete,
  onRequestGet,
  onRequestPost,
} from '../functions/api/logbook.js';

function createMemoryKv() {
  const store = new Map();
  return {
    async get(key, type) {
      if (!store.has(key)) return null;
      const val = store.get(key);
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
  };
}

test('GET returns unconfigured mode gracefully when LOGBOOK_KV is unbound', async () => {
  const res = await onRequestGet({ env: {}, request: new Request('https://camp.test/api/logbook') });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'unconfigured');
  assert.deepEqual(body.entries, []);
});

test('POST saves entry, enforces rate limit, and persists across GET requests', async () => {
  const kv = createMemoryKv();
  const postReq = new Request('https://camp.test/api/logbook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.10' },
    body: JSON.stringify({
      name: '  Sam  ',
      from: 'Cimarron, NM',
      message: 'Stopped by after hiking Baldy.\nGreat view tonight.',
    }),
  });

  const postRes = await onRequestPost({ env: { LOGBOOK_KV: kv }, request: postReq });
  assert.equal(postRes.status, 201);
  const postBody = await postRes.json();
  assert.equal(postBody.ok, true);
  assert.equal(postBody.mode, 'shared');
  assert.equal(postBody.entry.name, 'Sam');
  assert.equal(postBody.entry.from, 'Cimarron, NM');
  assert.equal(postBody.entries.length, 1);

  // Second immediate POST from same IP hits rate limit
  const fastReq = new Request('https://camp.test/api/logbook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.10' },
    body: JSON.stringify({ name: 'Sam', message: 'Double post' }),
  });
  const fastRes = await onRequestPost({ env: { LOGBOOK_KV: kv }, request: fastReq });
  assert.equal(fastRes.status, 429);

  // Subsequent GET from another visitor returns the persisted note
  const getRes = await onRequestGet({
    env: { LOGBOOK_KV: kv },
    request: new Request('https://camp.test/api/logbook'),
  });
  const getBody = await getRes.json();
  assert.equal(getBody.mode, 'shared');
  assert.equal(getBody.entries.length, 1);
  assert.equal(getBody.entries[0].message, 'Stopped by after hiking Baldy.\nGreat view tonight.');
});

test('POST silently ignores honeypot spam and validates empty fields', async () => {
  const kv = createMemoryKv();
  const spamReq = new Request('https://camp.test/api/logbook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.11' },
    body: JSON.stringify({ name: 'Bot', message: 'Buy stuff', website: 'https://spam.invalid' }),
  });
  const spamRes = await onRequestPost({ env: { LOGBOOK_KV: kv }, request: spamReq });
  assert.equal(spamRes.status, 200);
  const spamBody = await spamRes.json();
  assert.equal(spamBody.ignored, true);

  const getRes = await onRequestGet({
    env: { LOGBOOK_KV: kv },
    request: new Request('https://camp.test/api/logbook'),
  });
  const getBody = await getRes.json();
  assert.equal(getBody.entries.length, 0);

  const emptyReq = new Request('https://camp.test/api/logbook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '   ', message: '' }),
  });
  const emptyRes = await onRequestPost({ env: { LOGBOOK_KV: kv }, request: emptyReq });
  assert.equal(emptyRes.status, 400);
});

test('DELETE requires matching LOGBOOK_ADMIN_KEY and removes entry by id', async () => {
  const kv = createMemoryKv();
  const env = { LOGBOOK_KV: kv, LOGBOOK_ADMIN_KEY: 'secret-camp-key' };

  const createRes = await onRequestPost({
    env,
    request: new Request('https://camp.test/api/logbook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.12' },
      body: JSON.stringify({ name: 'Alex', message: 'Hello from Zion!' }),
    }),
  });
  const created = await createRes.json();
  const entryId = created.entry.id;

  const badAuth = await onRequestDelete({
    env,
    request: new Request(`https://camp.test/api/logbook?id=${encodeURIComponent(entryId)}`, {
      method: 'DELETE',
      headers: { 'x-admin-key': 'wrong-key' },
    }),
  });
  assert.equal(badAuth.status, 401);

  const okDel = await onRequestDelete({
    env,
    request: new Request(`https://camp.test/api/logbook?id=${encodeURIComponent(entryId)}`, {
      method: 'DELETE',
      headers: { 'x-admin-key': 'secret-camp-key' },
    }),
  });
  assert.equal(okDel.status, 200);
  const delBody = await okDel.json();
  assert.equal(delBody.entries.length, 0);
});
