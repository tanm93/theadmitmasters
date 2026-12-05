// Cloudflare Pages Function: returns the visitor's country code (e.g. "IN", "AE", "US").
// Used by the Packages page to show local-currency pricing.
export function onRequest(context) {
  const country = (context.request.cf && context.request.cf.country) || null;
  return new Response(JSON.stringify({ country }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
