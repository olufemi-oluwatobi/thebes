// Gorilla Squad tracking, end to end, against a running dev Worker:  BASE=http://localhost:8787 node test/squad-tracking.mjs
// Links count real clicks, store pings record sales, fixed proofs are paid after 24 hours unless flagged, and it all pays out of the job's money.
const BASE = process.env.BASE || 'http://localhost:8787';
let pass = 0, failed = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : failed++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + String(info).slice(0, 300)}`); };
const TAG = Date.now().toString(36), DAY = 86400000;
function person() {
  const jar = new Map();
  const req = async (p, opts = {}) => {
    const r = await fetch(BASE + p, { redirect: 'manual', ...opts,
      headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(typeof opts.body === 'string' && !opts.form ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); v.join('=') ? jar.set(k.trim(), v.join('=')) : jar.delete(k.trim()); }
    return r;
  };
  const j = async (p, opts) => { const r = await req(p, opts); const b = await r.json().catch(() => ({})); return { status: r.status, body: b, ...b }; };
  const call = (m) => (p, b) => j(p, { method: m, body: JSON.stringify(b || {}) });
  return { req, get: (p) => j(p), post: call('POST'), put: call('PUT') };
}
const signIn = async (who, email) => { const s = await who.post('/api/auth/start', { email }); const l = new URL(s.body.link); return (await who.req(l.pathname + l.search)).status === 302; };
const admin = person(), sel = person(), mk = person(), other = person();
ok('everyone signs in', (await Promise.all([signIn(admin, 'admin@thebes.local'), signIn(sel, `ts-${TAG}@ex.com`), signIn(mk, `tm-${TAG}@ex.com`), signIn(other, `to-${TAG}@ex.com`)])).every(Boolean));
const me = (await sel.get('/api/squad/me')).user;
await sel.post('/api/squad/sellers', {});
await admin.post(`/api/admin/squad/users/${me.id}/adjust`, { amount_cents: 10000000, currency: 'USD', note: 'test' });
await mk.post('/api/squad/marketers', { country: 'NG' });
const soc = (await mk.post('/api/squad/socials', { platform: 'instagram', handle: `tm${TAG}`, followers: 60000 })).social;
const P = (await sel.post('/api/squad/products', { name: 'The Quiet Book', description: 'A book for people who work alone.', category: 'digital', url: 'https://store.example/quiet' })).product.id;
const offer = async (type, terms, job) => (await sel.post('/api/squad/offers', { product_id: P, offer_type: type, title: `${type} ${TAG}`, terms, status: 'open', currency: 'USD', job_budget_cents: job })).offer;
const deal = async (o) => { const i = (await mk.post(`/api/squad/offers/${o.id}/interests`, { social_id: soc.id, message: 'hi' })).interest; return (await sel.post(`/api/squad/interests/${i.id}/accept`, {})).relationship.id; };

// ---------- clicks ----------
const T = await offer('traffic', { rate_cents: 10, daily_cap: 3 }, 1000);
const RT = await deal(T);
let r = await mk.get(`/api/squad/relationships/${RT}/tracking`);
ok('a deal gets its own link', r.status === 200 && /\/s\/[a-z0-9]{7}$/.test(r.link.url) && r.pay === 'performance', JSON.stringify(r.body));
const code = r.link.code;
ok('strangers cannot see a deal’s tracking', (await other.get(`/api/squad/relationships/${RT}/tracking`)).status === 404);
const hit = (ip, ua = 'Mozilla/5.0 (iPhone) Safari') => fetch(`${BASE}/s/${code}`, { redirect: 'manual', headers: { 'user-agent': ua, 'cf-connecting-ip': ip, 'x-forwarded-for': ip } });
let h = await hit('10.0.0.1');
ok('the link sends the visitor to the product with the code', h.status === 302 && h.headers.get('location') === `https://store.example/quiet?gs=${code}`, h.headers.get('location'));
await hit('10.0.0.1'); await hit('10.0.0.2'); await hit('10.0.0.3'); await hit('10.0.0.4');
await hit('10.0.0.5', 'WhatsApp/2.23 A'); await hit('10.0.0.6', 'facebookexternalhit/1.1');
r = await mk.get(`/api/squad/relationships/${RT}/tracking`);
ok('a repeat visit and link previews do not count', r.clicks.total === 7 && r.clicks.real === 4 && r.clicks.bots === 2, JSON.stringify(r.clicks));
ok('the seller can point the link elsewhere', (await sel.put(`/api/squad/relationships/${RT}/tracking`, { destination: 'https://amazon.example/dp/1?tag=x' })).status === 200);
ok('the creator cannot', (await mk.put(`/api/squad/relationships/${RT}/tracking`, { destination: 'https://evil.example' })).status === 403);
h = await hit('10.0.0.9');
ok('and visitors follow it', h.headers.get('location').startsWith('https://amazon.example/dp/1?tag=x&gs='), h.headers.get('location'));
r = await admin.post('/api/admin/squad/tracking/sweep', {});
let dels = (await sel.get(`/api/squad/relationships/${RT}/deliveries`)).deliveries;
const paid = dels.find((d) => d.is_tracked);
ok('clicks are paid per unit, up to the daily cap', paid && paid.status === 'verified' && paid.amount_cents === 30 && /3 unique clicks/.test(paid.note), JSON.stringify(dels));
ok('the creator cannot report a tracked result by hand', (await mk.post(`/api/squad/relationships/${RT}/deliveries`, { delivery_type: 'tracked', note: 'x' })).status === 400);

// ---------- store sales ----------
const S = await offer('sales', { percent: 20 }, 5000);
const RS = await deal(S);
const scode = (await mk.get(`/api/squad/relationships/${RS}/tracking`)).link.code;
const src = (await sel.post('/api/squad/track/sources', { kind: 'gumroad' })).source;
ok('a seller connects Gumroad and gets a ping address', /\/api\/track\/gumroad\/[0-9a-f]{36}$/.test(src.ping_url), JSON.stringify(src));
const ping = (fields) => fetch(new URL(src.ping_url).pathname.replace(/^/, BASE), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
ok('an unknown ping address is refused', (await fetch(`${BASE}/api/track/gumroad/nope`, { method: 'POST', body: new URLSearchParams({ sale_id: 'x' }) })).status === 404);
await ping({ sale_id: `s1-${TAG}`, price: '1500', currency: 'usd', 'url_params[gs]': scode, email: 'reader@ex.com', product_name: 'The Quiet Book' });
await ping({ sale_id: `s1-${TAG}`, price: '1500', currency: 'usd', 'url_params[gs]': scode, email: 'reader@ex.com' });
await ping({ sale_id: `s2-${TAG}`, price: '1500', currency: 'usd', url_params: JSON.stringify({ gs: scode }), email: 'reader2@ex.com' });
await ping({ sale_id: `s3-${TAG}`, price: '1500', currency: 'usd', 'url_params[gs]': scode, email: `tm-${TAG}@ex.com` });
await ping({ sale_id: `s4-${TAG}`, price: '1500', currency: 'usd', email: 'walkin@ex.com' });
r = await sel.get(`/api/squad/relationships/${RS}/tracking`);
ok('sales arrive once each, tied to the creator', r.sales.n === 3 && r.sales.orders === 3, JSON.stringify(r.sales));
ok('a creator buying through their own link is flagged', r.sales.flagged === 1, JSON.stringify(r.sales));
await ping({ sale_id: `s2-${TAG}`, refunded: 'true', 'url_params[gs]': scode });
await admin.post('/api/admin/squad/tracking/sweep', {});
ok('sales wait out the refund window', !(await sel.get(`/api/squad/relationships/${RS}/deliveries`)).deliveries.some((d) => d.is_tracked));
await admin.post('/api/admin/squad/tracking/sweep', { at: Date.now() + 8 * DAY });
dels = (await sel.get(`/api/squad/relationships/${RS}/deliveries`)).deliveries;
const sale = dels.find((d) => d.is_tracked);
ok('then the commission is paid on what was not refunded or flagged', sale && sale.amount_cents === 300 && /1 sale/.test(sale.note), JSON.stringify(dels));
r = await sel.post(`/api/squad/relationships/${RS}/sales`, { orders: 4, amount_cents: 6000, period: 'Amazon week 49' });
ok('the seller reports Amazon orders for the creator', r.status === 201);
ok('the creator cannot', (await mk.post(`/api/squad/relationships/${RS}/sales`, { orders: 99 })).status === 403);

// ---------- fixed: a story, paid 24 hours later unless flagged ----------
const ST = await offer('story', { fee_cents: 500, tiers: [[50000, 900], [10000, 700]] }, 2000);
const RST = await deal(ST);
r = await mk.post(`/api/squad/relationships/${RST}/deliveries`, { delivery_type: 'social_post', social_id: soc.id, proof_url: `https://instagram.com/stories/${TAG}/1` });
ok('a story is logged with its 24-hour check and the fee for this audience', r.status === 201 && r.delivery.check_due_at > Date.now() + DAY - 60000 && r.delivery.auto_amount_cents === 900, JSON.stringify(r.body));
const d1 = r.delivery.id;
const d2 = (await mk.post(`/api/squad/relationships/${RST}/deliveries`, { delivery_type: 'social_post', social_id: soc.id, proof_url: `https://instagram.com/stories/${TAG}/2` })).delivery.id;
ok('the seller flags one before the time is up', (await sel.post(`/api/squad/deliveries/${d2}/reject`, { note: 'Taken down after an hour' })).status === 200);
await admin.post('/api/admin/squad/tracking/sweep', {});
ok('nothing is paid early', (await sel.get(`/api/squad/relationships/${RST}/deliveries`)).deliveries.find((d) => d.id === d1).status === 'submitted');
await admin.post('/api/admin/squad/tracking/sweep', { at: Date.now() + DAY + 60000 });
dels = (await sel.get(`/api/squad/relationships/${RST}/deliveries`)).deliveries;
ok('after 24 hours the story is paid its fixed fee', dels.find((d) => d.id === d1)?.status === 'verified' && dels.find((d) => d.id === d1).amount_cents === 900, JSON.stringify(dels));
ok('the flagged one stays rejected', dels.find((d) => d.id === d2)?.status === 'rejected');
ok('tiers are checked', (await sel.post('/api/squad/offers', { product_id: P, offer_type: 'story', title: 'x', terms: { fee_cents: 500, tiers: [[0, 1]] } })).status === 400);

// ---------- admin ----------
r = await admin.get('/api/admin/squad/tracking');
ok('the admin sees the tracking picture', r.status === 200 && r.links.n >= 2 && r.sales.n >= 4 && r.flagged >= 1, JSON.stringify(r.body));
for (const t of ['links', 'clicks', 'sales', 'checks', 'sources']) {
  r = await admin.get(`/api/admin/squad/table/${t}?q=${TAG}`);
  ok(`the admin can search ${t}`, r.status === 200 && Array.isArray(r.rows), JSON.stringify(r.body));
}
ok('unmatched sales are findable', (await admin.get('/api/admin/squad/table/sales?status=unmatched')).rows.some((x) => x.external_id === `s4-${TAG}`));
ok('only admins see it', (await sel.get('/api/admin/squad/tracking')).status === 403);
console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
