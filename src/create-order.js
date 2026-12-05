// POST /api/create-order (called from src/worker.js)
// Recalculates the package price on the server (never trusts the browser),
// checks the coupon with Supabase, and creates a Razorpay order.
// Needs two variables in Cloudflare > Workers > theadmitmasters > Settings > Variables and Secrets:
//   RAZORPAY_KEY_ID      (e.g. rzp_live_xxx)
//   RAZORPAY_KEY_SECRET  (mark as Secret)
const PRICES = {"USD": {"40000": 650, "30000": 500, "60000": 950, "10000": 160, "15000": 250, "20000": 300, "2000": 30}, "EUR": {"40000": 600, "30000": 450, "60000": 900, "10000": 150, "15000": 200, "20000": 300, "2000": 30}, "GBP": {"40000": 500, "30000": 350, "60000": 750, "10000": 120, "15000": 190, "20000": 250, "2000": 25}, "AED": {"40000": 2400, "30000": 1800, "60000": 3550, "10000": 600, "15000": 900, "20000": 1200, "2000": 120}, "SAR": {"40000": 2450, "30000": 1800, "60000": 3650, "10000": 600, "15000": 900, "20000": 1200, "2000": 120}, "QAR": {"40000": 2350, "30000": 1750, "60000": 3550, "10000": 600, "15000": 900, "20000": 1200, "2000": 120}, "SGD": {"40000": 850, "30000": 650, "60000": 1250, "10000": 200, "15000": 300, "20000": 400, "2000": 40}, "CAD": {"40000": 900, "30000": 700, "60000": 1400, "10000": 250, "15000": 350, "20000": 450, "2000": 45}, "AUD": {"40000": 1000, "30000": 750, "60000": 1450, "10000": 250, "15000": 350, "20000": 500, "2000": 50}, "INR": {"40000": 40000, "30000": 30000, "60000": 60000, "10000": 10000, "15000": 15000, "20000": 20000, "2000": 2000}};
const INDIAN = {"isb": ["ISB PGP", 40000], "iima": ["IIM A PGPX", 30000], "iimb": ["IIM B EPGP", 30000], "iimc": ["IIM C MBAx", 30000], "bitsom": ["BITSoM MBA", 30000], "spj": ["SP Jain", 30000]};
const ABROAD = 60000, IV_IN = 10000, IV_AB = 15000;
const SB_URL = 'https://qzhxuuyucifblpiimrkc.supabase.co', SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF6aHh1dXl1Y2lmYmxwaWltcmtjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1MTAwNzQsImV4cCI6MjExMTA4NjA3NH0.zh87mTGHBm77i1jhTYK37OXRjyXmumz0sZ6A-rr7qhA';
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const rate = c => c >= 5 ? 25 : c >= 3 ? 20 : c === 2 ? 15 : 0;

export async function createOrder(request, env) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ error: 'not_configured' }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const cur = PRICES[b.currency] ? b.currency : 'INR';
  const px = inr => PRICES[cur][String(inr)];
  const ind = [...new Set(Array.isArray(b.indian) ? b.indian : [])].filter(id => INDIAN[id]);
  const abr = (Array.isArray(b.abroad) ? b.abroad : []).map(n => String(n).slice(0, 80).trim()).filter(Boolean).slice(0, 15);
  const count = ind.length + abr.length;
  if (!count) return json({ error: 'empty' }, 400);
  let sub = ind.reduce((s, id) => s + px(INDIAN[id][1]), 0) + abr.length * px(ABROAD);
  let total = sub - sub * rate(count) / 100;
  if (b.interview) total += (ind.length * px(IV_IN) + abr.length * px(IV_AB)) / 2;
  let couponPct = 0, couponCode = null;
  if (b.coupon) {
    const code = String(b.coupon).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30);
    try {
      const r = await fetch(SB_URL + '/rest/v1/rpc/validate_coupon', { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
      const p = r.ok ? Number(await r.json()) : 0;
      if (p > 0 && p <= 90) { couponPct = p; couponCode = code; }
    } catch {}
  }
  total = Math.round(total - total * couponPct / 100);
  const schools = ind.map(id => INDIAN[id][0]).concat(abr);
  const order = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET) },
    body: JSON.stringify({ amount: total * 100, currency: cur, receipt: 'tam_' + Date.now(),
      notes: { schools: schools.join(', ').slice(0, 250), interview_addon: b.interview ? 'yes' : 'no', coupon: couponCode || 'none' } }),
  });
  if (!order.ok) return json({ error: 'gateway' }, 502);
  const o = await order.json();
  return json({ order_id: o.id, key: env.RAZORPAY_KEY_ID, amount: o.amount, currency: o.currency,
    description: count + (count > 1 ? ' schools' : ' school') + (b.interview ? ' + interview prep' : '') });
}
