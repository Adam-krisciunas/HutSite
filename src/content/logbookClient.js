const LOCAL_STORAGE_KEY = 'hutsite.logbook.local.v1';
const RECENT_SESSION_KEY = 'hutsite.logbook.recent.v1';
const RECENT_TTL_MS = 90_000;
const MAX_LOCAL_ENTRIES = 100;

export const LOGBOOK_LIMITS = {
  name: 40,
  from: 48,
  message: 280,
};

const FALLBACK_SEED_ENTRIES = [
  {
    id: 'seed-camp-host',
    name: 'Camp Host',
    from: 'Baldy Basin, NM',
    message:
      'Firewood is stacked dry by the cedar log. Leave a note, a trail recommendation, or just sign in to say you stopped by.',
    createdAt: '2026-12-01T04:00:00.000Z',
    pinned: true,
  },
];

let cachedSeedEntries = null;

function isFileProtocol() {
  return typeof window !== 'undefined' && window.location?.protocol === 'file:';
}

function getApiUrl() {
  if (typeof window === 'undefined') return '/api/logbook';
  try {
    return new URL('./api/logbook', window.location.href).toString();
  } catch {
    return '/api/logbook';
  }
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, LOGBOOK_LIMITS.name);
  const message = String(raw.message || '').trim().slice(0, LOGBOOK_LIMITS.message);
  if (!name || !message) return null;
  return {
    id: String(raw.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`),
    name,
    from: String(raw.from || '').trim().slice(0, LOGBOOK_LIMITS.from),
    message,
    createdAt: raw.createdAt || new Date().toISOString(),
    pinned: Boolean(raw.pinned),
  };
}

function readLocalEntries() {
  try {
    const raw = window.localStorage?.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeEntry).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writeLocalEntries(entries) {
  try {
    window.localStorage.setItem(
      LOCAL_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_LOCAL_ENTRIES))
    );
    return true;
  } catch {
    return false;
  }
}

function readRecentSharedEntries() {
  try {
    const raw = window.sessionStorage?.getItem(RECENT_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const fresh = parsed.filter(
      (item) => item && typeof item.savedAt === 'number' && now - item.savedAt < RECENT_TTL_MS
    );
    return fresh.map((item) => normalizeEntry(item.entry)).filter(Boolean);
  } catch {
    return [];
  }
}

function rememberRecentSharedEntry(entry) {
  try {
    const existingRaw = window.sessionStorage?.getItem(RECENT_SESSION_KEY);
    const parsed = existingRaw ? JSON.parse(existingRaw) : [];
    const now = Date.now();
    const fresh = (Array.isArray(parsed) ? parsed : []).filter(
      (item) => item && typeof item.savedAt === 'number' && now - item.savedAt < RECENT_TTL_MS
    );
    fresh.unshift({ savedAt: now, entry });
    window.sessionStorage?.setItem(RECENT_SESSION_KEY, JSON.stringify(fresh.slice(0, 10)));
  } catch {
    // Ignore sessionStorage restrictions
  }
}

async function loadSeedEntries() {
  if (cachedSeedEntries) return cachedSeedEntries;
  if (isFileProtocol()) {
    cachedSeedEntries = FALLBACK_SEED_ENTRIES;
    return cachedSeedEntries;
  }
  try {
    const res = await fetch('./content/logbook.json', { cache: 'no-store', signal: AbortSignal.timeout?.(5000) });
    if (!res.ok) throw new Error('Seed logbook missing');
    const data = await res.json();
    const list = Array.isArray(data?.entries)
      ? data.entries.map(normalizeEntry).filter(Boolean)
      : [];
    cachedSeedEntries = list.length > 0 ? list : FALLBACK_SEED_ENTRIES;
  } catch {
    cachedSeedEntries = FALLBACK_SEED_ENTRIES;
  }
  return cachedSeedEntries;
}

function mergeEntries(primaryList, extraList = []) {
  const byId = new Map();
  for (const item of [...primaryList, ...extraList]) {
    const clean = normalizeEntry(item);
    if (!clean) continue;
    if (!byId.has(clean.id)) {
      byId.set(clean.id, clean);
    }
  }

  const all = Array.from(byId.values());
  const regular = all
    .filter((e) => !e.pinned)
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
  const pinned = all
    .filter((e) => e.pinned)
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

  return [...regular, ...pinned];
}

/**
 * Fetch entries from the shared Cloudflare Pages Function (/api/logbook),
 * local Vite dev server middleware, or localStorage + seed fallback.
 */
export async function fetchLogbook() {
  const seed = await loadSeedEntries();

  if (!isFileProtocol()) {
    try {
      const res = await fetch(getApiUrl(), {
        method: 'GET',
        signal: AbortSignal.timeout?.(8000),
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (data?.ok && (data.mode === 'shared' || data.mode === 'local-dev')) {
            const remote = Array.isArray(data.entries) ? data.entries : [];
            const recent = data.mode === 'shared' ? readRecentSharedEntries() : [];
            return {
              mode: data.mode,
              entries: mergeEntries([...recent, ...remote], seed),
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to local-only preview mode
    }
  }

  const local = readLocalEntries();
  return {
    mode: 'local-only',
    entries: mergeEntries(local, seed),
  };
}

/**
 * Submit a new Trail Logbook signature.
 */
export async function signLogbook({ name, from = '', message, website = '' }) {
  const cleanName = String(name || '').replace(/\s+/g, ' ').trim().slice(0, LOGBOOK_LIMITS.name);
  const cleanFrom = String(from || '').replace(/\s+/g, ' ').trim().slice(0, LOGBOOK_LIMITS.from);
  const cleanMessage = String(message || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, LOGBOOK_LIMITS.message);

  if (!cleanName) {
    return { ok: false, error: 'Please enter your name.' };
  }
  if (!cleanMessage) {
    return { ok: false, error: 'Please write a note before signing.' };
  }

  const seed = await loadSeedEntries();

  if (!isFileProtocol()) {
    try {
      const res = await fetch(getApiUrl(), {
        method: 'POST',
        signal: AbortSignal.timeout?.(12000),
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          from: cleanFrom,
          message: cleanMessage,
          website: String(website || ''),
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

      if (res.ok && data?.ok) {
        if (data.mode === 'shared' && data.entry) {
          rememberRecentSharedEntry(data.entry);
        }
        const remote = Array.isArray(data.entries)
          ? data.entries
          : data.entry
            ? [data.entry]
            : [];
        return {
          ok: true,
          mode: data.mode || 'shared',
          entry: normalizeEntry(data.entry),
          entries: mergeEntries(remote, seed),
        };
      }

      // Surface validation / rate-limit errors directly to the visitor
      if (res.status >= 400 && res.status !== 503 && typeof data?.error === 'string') {
        return { ok: false, error: data.error };
      }

      // If unconfigured (503) or static host (404/405), fall through to local-only fallback
    } catch {
      // Network unavailable — fall through to local-only fallback
    }
  }

  // Local browser preview fallback when KV / API is not bound
  const entry = {
    id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    from: cleanFrom,
    message: cleanMessage,
    createdAt: new Date().toISOString(),
  };
  const nextLocal = [entry, ...readLocalEntries()].slice(0, MAX_LOCAL_ENTRIES);
  if (!writeLocalEntries(nextLocal)) {
    return { ok: false, error: 'Could not save this note. Check your connection or browser storage.' };
  }

  return {
    ok: true,
    mode: 'local-only',
    entry,
    entries: mergeEntries(nextLocal, seed),
  };
}

export function formatLogbookDate(isoString) {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return isoString.slice(0, 10);
  }
}
