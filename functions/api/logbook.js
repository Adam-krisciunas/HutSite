import { isCrossOrigin, readLimited } from '../lib/requests.js';

const KV_ENTRIES_KEY = 'logbook:entries';
const MAX_ENTRIES = 200;
const RATE_LIMIT_MS = 15_000;
const MAX_NAME_LEN = 40;
const MAX_FROM_LEN = 48;
const MAX_MESSAGE_LEN = 280;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: JSON_HEADERS,
  });
}

function cleanSingleLine(value, maxLen) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanMessage(value, maxLen) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function readEntries(kv) {
  const raw = await kv.get(KV_ENTRIES_KEY, 'json');
  return Array.isArray(raw) ? raw : [];
}

export function constantTimeEquals(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i += 1) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

export async function onRequestGet(context) {
  const kv = context.env?.LOGBOOK_KV;
  if (!kv) {
    return jsonResponse({
      ok: true,
      mode: 'unconfigured',
      entries: [],
    });
  }

  try {
    const entries = await readEntries(kv);
    return jsonResponse({
      ok: true,
      mode: 'shared',
      entries,
    });
  } catch {
    return jsonResponse(
      { ok: false, error: 'Could not read the shared logbook right now.' },
      500
    );
  }
}

export async function onRequestPost(context) {
  const kv = context.env?.LOGBOOK_KV;
  if (!kv) {
    return jsonResponse(
      {
        ok: false,
        mode: 'unconfigured',
        error: 'Shared logbook storage (LOGBOOK_KV) is not bound yet.',
      },
      503
    );
  }

  const { request } = context;
  if (isCrossOrigin(request)) return jsonResponse({ ok: false, error: 'Origin denied.' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return jsonResponse({ ok: false, error: 'Expected JSON.' }, 415);
  }
  let body;
  try {
    const bytes = await readLimited(request, 8192);
    if (!bytes) return jsonResponse({ ok: false, error: 'Note too large.' }, 413);
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!body || Array.isArray(body) || typeof body !== 'object' ||
        ['name', 'from', 'message', 'website'].some(key => key in body && typeof body[key] !== 'string')) {
      return jsonResponse({ ok: false, error: 'Invalid note fields.' }, 400);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  // Silently accept & discard honeypot spam submissions
  if (body && typeof body.website === 'string' && body.website.trim().length > 0) {
    return jsonResponse({ ok: true, mode: 'shared', ignored: true }, 200);
  }

  const name = cleanSingleLine(body?.name, MAX_NAME_LEN);
  const from = cleanSingleLine(body?.from, MAX_FROM_LEN);
  const message = cleanMessage(body?.message, MAX_MESSAGE_LEN);

  if (!name) {
    return jsonResponse({ ok: false, error: 'Please enter your name.' }, 400);
  }
  if (!message) {
    return jsonResponse({ ok: false, error: 'Please write a short note before signing.' }, 400);
  }

  // Friendly per-IP write cooldown (Cloudflare KV requires expirationTtl >= 60)
  const ip =
    context.request.headers.get('cf-connecting-ip') ||
    'unknown';
  const rateKey = `rl:${ip}`;

  try {
    const lastWriteRaw = await kv.get(rateKey);
    const lastWriteTs = Number(lastWriteRaw || 0);
    if (lastWriteTs > 0 && Date.now() - lastWriteTs < RATE_LIMIT_MS) {
      return jsonResponse(
        { ok: false, error: 'Please wait a few seconds before leaving another note.' },
        429
      );
    }

    const existing = await readEntries(kv);
    const entry = {
      id: generateId(),
      name,
      from,
      message,
      createdAt: new Date().toISOString(),
    };

    const nextEntries = [entry, ...existing].slice(0, MAX_ENTRIES);
    await kv.put(KV_ENTRIES_KEY, JSON.stringify(nextEntries));
    // The note is already persisted. A cooldown failure must not prompt a duplicate retry.
    try { await kv.put(rateKey, String(Date.now()), { expirationTtl: 60 }); }
    catch { console.warn('Logbook cooldown unavailable'); }

    return jsonResponse(
      {
        ok: true,
        mode: 'shared',
        entry,
        entries: nextEntries,
      },
      201
    );
  } catch {
    return jsonResponse(
      { ok: false, error: 'Could not save your note right now. Please try again.' },
      500
    );
  }
}

export async function onRequestDelete(context) {
  const kv = context.env?.LOGBOOK_KV;
  const adminKey = context.env?.LOGBOOK_ADMIN_KEY;

  if (!kv) {
    return jsonResponse({ ok: false, error: 'LOGBOOK_KV is not configured.' }, 503);
  }
  if (!adminKey) {
    return jsonResponse({ ok: false, error: 'Moderation key is not configured.' }, 403);
  }

  if (isCrossOrigin(context.request)) return jsonResponse({ ok: false, error: 'Origin denied.' }, 403);
  const provided = context.request.headers.get('x-admin-key') || '';
  if (!provided || !constantTimeEquals(provided, adminKey)) {
    return jsonResponse({ ok: false, error: 'Unauthorized.' }, 401);
  }

  const url = new URL(context.request.url);
  const id = (url.searchParams.get('id') || '').trim();
  if (!id) {
    return jsonResponse({ ok: false, error: 'Missing ?id= parameter.' }, 400);
  }

  try {
    const existing = await readEntries(kv);
    const nextEntries = existing.filter((item) => item?.id !== id);
    await kv.put(KV_ENTRIES_KEY, JSON.stringify(nextEntries));
    return jsonResponse({
      ok: true,
      mode: 'shared',
      removedId: id,
      entries: nextEntries,
    });
  } catch {
    return jsonResponse({ ok: false, error: 'Failed to delete entry.' }, 500);
  }
}
