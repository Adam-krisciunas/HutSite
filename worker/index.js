import { onRequest as trailPhoto } from '../functions/api/trail-photo.js';
import {
  onRequestDelete,
  onRequestGet,
  onRequestPost,
} from '../functions/api/logbook.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Bound write bursts at the edge before parsing uploads or accessing KV.
    // Keep public submissions separate from owner actions and from previews.
    const note = url.pathname === '/api/logbook' || url.pathname === '/api/logbook/';
    const photo = url.pathname === '/api/trail-photo';
    const posting = note && request.method === 'POST';
    const moderating = (note || photo) && request.method === 'DELETE';
    if (env?.WRITE_LIMITER && (posting || moderating || (photo && request.method === 'PUT'))) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const key = [url.hostname, posting ? 'sign' : 'owner', ip].join(':');
      try {
        const { success } = await env.WRITE_LIMITER.limit({ key });
        if (!success) return Response.json({ ok: false, error: 'Please try again in a minute.' }, {
          status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60', 'X-Content-Type-Options': 'nosniff' },
        });
      } catch {
        return new Response(null, {status: 503, headers: {'Cache-Control': 'no-store'}});
      }
    }

    if (photo) return trailPhoto({ request, env });

    if (note) {
      const context = { request, env, ctx };
      if (request.method === 'GET') return onRequestGet(context);
      if (request.method === 'POST') return onRequestPost(context);
      if (request.method === 'DELETE') return onRequestDelete(context);

      return new Response(
        JSON.stringify({ ok: false, error: 'Method not allowed.' }),
        {
          status: 405,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            Allow: 'GET, POST, DELETE',
          },
        }
      );
    }

    if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
