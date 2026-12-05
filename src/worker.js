// The Admit Masters website worker.
// Static files in /public are served directly. This script only handles the API routes.
import { createOrder } from './create-order.js';

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/geo') {
      // Visitor's country code (e.g. "IN", "AE", "US") for local-currency pricing.
      return json({ country: (request.cf && request.cf.country) || null });
    }
    if (pathname === '/api/create-order') {
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      return createOrder(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
