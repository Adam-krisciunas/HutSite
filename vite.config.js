import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { defineConfig } from 'vite';
import { embeddedContent } from './scripts/embedded-content.mjs';

const DEV_LOGBOOK_FILE = path.resolve(process.cwd(), '.vite/logbook-dev.json');
const MAX_DEV_ENTRIES = 200;

function readDevLogbookEntries() {
  try {
    if (!fs.existsSync(DEV_LOGBOOK_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(DEV_LOGBOOK_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDevLogbookEntries(entries) {
  fs.mkdirSync(path.dirname(DEV_LOGBOOK_FILE), { recursive: true });
  fs.writeFileSync(DEV_LOGBOOK_FILE, JSON.stringify(entries.slice(0, MAX_DEV_ENTRIES), null, 2));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16_384) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function attachCampMiddleware(middlewares) {
  middlewares.use('/api/trail-photo', (_req, res) => {
    res.statusCode = 204;
    res.end();
  });
  middlewares.use('/api/logbook', async (req, res, next) => {
    if (req.method === 'GET') {
      const entries = readDevLogbookEntries();
      return sendJson(res, 200, { ok: true, mode: 'local-dev', entries });
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Invalid JSON request body.' });
      }

      if (body && typeof body.website === 'string' && body.website.trim().length > 0) {
        return sendJson(res, 200, { ok: true, mode: 'local-dev', ignored: true });
      }

      const name = String(body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const from = String(body?.from || '').replace(/\s+/g, ' ').trim().slice(0, 48);
      const message = String(body?.message || '')
        .replace(/\r\n?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, 280);

      if (!name) return sendJson(res, 400, { ok: false, error: 'Please enter your name.' });
      if (!message) {
        return sendJson(res, 400, { ok: false, error: 'Please write a short note before signing.' });
      }

      const entry = {
        id: crypto.randomUUID(),
        name,
        from,
        message,
        createdAt: new Date().toISOString(),
      };
      const nextEntries = [entry, ...readDevLogbookEntries()].slice(0, MAX_DEV_ENTRIES);
      writeDevLogbookEntries(nextEntries);
      return sendJson(res, 201, { ok: true, mode: 'local-dev', entry, entries: nextEntries });
    }

    return next();
  });
}

function localLogbookPlugin() {
  return {
    name: 'hutsite-local-logbook',
    configureServer(server) {
      attachCampMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachCampMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [embeddedContent(), localLogbookPlugin()],
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    // Keep the rarely changing renderer cacheable across journal and trail edits.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]build[\\/]/ }],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
});
