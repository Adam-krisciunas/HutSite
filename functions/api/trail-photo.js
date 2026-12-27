import { isCrossOrigin, readLimited } from '../lib/requests.js';
import { constantTimeEquals } from './logbook.js';

const limit = 2 * 1024 * 1024;

export async function onRequest({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  const kv = env?.LOGBOOK_KV;
  const secret = env?.TRAIL_PHOTO_KEY;
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const empty = status => new Response(null, { status, headers });
  if (!id || !/^[a-z0-9-]{1,80}$/.test(id)) return empty(400);
  const key = 'photo:' + id;
  try {
    if (request.method === 'GET') {
      if (kv && secret) headers['X-Trail-Publishing'] = 'on';
      const bytes = await kv?.get(key, 'arrayBuffer');
      if (!bytes) return empty(204);
      headers['Content-Type'] = 'image/jpeg';
      return new Response(bytes, { headers });
    }

    if (!['PUT','DELETE'].includes(request.method)) return empty(405);
    if (isCrossOrigin(request)) return empty(403);
    if (!kv || !secret) return empty(503);
    if (!constantTimeEquals(request.headers.get('X-Admin-Key'), secret)) return empty(401);
    if (request.method === 'DELETE') {
      await kv.delete(key);
      return empty(204);
    }
    if (request.headers.get('Content-Type') !== 'image/jpeg') return empty(415);
    const data = await readLimited(request, limit);
    if (!data) return empty(413);
    if (data[0] !== 255 || data[1] !== 216 || data[2] !== 255 ||
        data.at(-2) !== 255 || data.at(-1) !== 217) return empty(415);
    await kv.put(key, data.buffer);
    return empty(204);
  } catch {
    return empty(503);
  }
}
