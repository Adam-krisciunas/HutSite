import { onRequest as trailPhoto } from '../functions/api/trail-photo.js';
import {
  onRequestDelete,
  onRequestGet,
  onRequestPost,
} from '../functions/api/logbook.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api/trail-photo') return trailPhoto({ request, env });

    if (url.pathname === '/api/logbook' || url.pathname === '/api/logbook/') {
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
