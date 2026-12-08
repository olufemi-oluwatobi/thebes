// Open affiliate programs: listed by admins only, joined at once, the marketer points their link at their own affiliate link,
// and nothing is ever paid through Gorilla Squad.   BASE=http://localhost:8787 node test/squad-open.mjs
const BASE = process.env.BASE || 'http://localhost:8787';
let pass = 0, failed = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : failed++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + String(info).slice(0, 300)}`); };
const TAG = Date.now().toString(36);
function person() {
  const jar = new Map();
  const req = async (p, opts = {}) => {
    const r = await fetch(BASE + p, { redirect: 'manual', ...opts, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(typeof opts.body === 'string' ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); v.join('=') ? jar.set(k.trim(), v.join('=')) : jar.delete(k.trim()); }
    return r;
  };
  const j = async (p, opts) => { const r = await req(p, opts); const b = await r.json().catch(() => ({})); return { status: r.status, body: b, ...b }; };
  const call = (m) => (p, b) => j(p, { method: m, body: JSON.stringify(b || {}) });
  return { req, get: (p) => j(p), post: call('POST'), put: call('PUT') };
}
async function signIn(who, email) { const s = await who.post('/api/auth/start', { email }); const l = new URL(s.body.link); return (await who.req(l.pathname + l.search)).status === 302; }

const admin = person(), sel = person(), mk = person();
ok('everyone signs in', (await Promise.all([signIn(admin, 'admin@thebes.local'), signIn(sel, `open-s-${TAG}@ex.com`), signIn(mk, `open-m-${TAG}@ex.com`)])).every(Boolean));
await sel.post('/api/squad/sellers', {});
await admin.post('/api/squad/sellers', {});
await mk.post('/api/squad/marketers', { country: 'NG' });
const ADMIN_ID = (await admin.get('/api/squad/me')).user.id;
await admin.post(`/api/admin/squad/users/${ADMIN_ID}/listing-credits`, { delta: 5, reason: 'Open program seeding' });

const terms = { percent: 10, program: 'gumroad' };
const spr = await sel.post('/api/squad/products', { name: 'Some ebook', description: 'An ebook about something.', url: 'https://someone.gumroad.com/l/x', category: 'digital' });
if (!spr.product) console.log(JSON.stringify(spr.body));
const sp = spr.product.id;
let r = await sel.post('/api/squad/offers', { product_id: sp, offer_type: 'open', title: 'Sell this ebook', terms, status: 'open' });
ok('a seller cannot list an open program', r.status === 403, JSON.stringify(r.body));

const P = (await admin.post('/api/squad/products', { name: 'Authority', description: 'Nathan Barry on writing and selling your own book.', url: 'https://nathanbarry.gumroad.com/l/authority', category: 'digital' })).product.id;
r = await admin.post('/api/squad/offers', { product_id: P, offer_type: 'open', title: 'Authority by Nathan Barry', terms: { percent: 10, program: 'amazon' } });
ok('the program must be one we list from', r.status === 400, JSON.stringify(r.body));
r = await admin.post('/api/squad/offers', { product_id: P, offer_type: 'open', title: 'Authority by Nathan Barry', terms, currency: 'USD', status: 'open' });
ok('an admin lists an open program', r.status === 201 && r.offer.status === 'open', JSON.stringify(r.body));
const O = r.offer.id;
ok('it shows in the feed', (await mk.get('/api/squad/offers?type=open')).offers?.some((o) => o.id === O));

r = await mk.post(`/api/squad/offers/${O}/interests`, {});
ok('a marketer joins at once: accepted, with a deal', r.status === 201 && r.interest.status === 'accepted' && !!r.relationship?.id, JSON.stringify(r.body));
const R = r.relationship.id;
ok('joining twice is refused', (await mk.post(`/api/squad/offers/${O}/interests`, {})).status === 409);

r = await mk.get(`/api/squad/relationships/${R}/tracking`);
ok('the deal is paid outside Gorilla Squad', r.pay === 'external' && r.terms.program === 'gumroad', JSON.stringify(r.body));
const code = r.link.code;
ok('a link that is not Gumroad is refused', (await mk.put(`/api/squad/relationships/${R}/tracking`, { destination: 'https://evil.example/x' })).status === 400);
ok('a look-alike host is refused', (await mk.put(`/api/squad/relationships/${R}/tracking`, { destination: 'https://gumroad.com.evil.example/x' })).status === 400);
ok('the marketer sets their own Gumroad link', (await mk.put(`/api/squad/relationships/${R}/tracking`, { destination: 'https://nathanbarry.gumroad.com/l/authority?a=123456' })).status === 200);
const hit = await fetch(`${BASE}/s/${code}`, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (iPhone) Safari', 'cf-connecting-ip': '203.0.113.9' } });
const to = hit.headers.get('location') || '';
ok('the link sends visitors to their affiliate link', hit.status === 302 && to.startsWith('https://nathanbarry.gumroad.com/l/authority?a=123456'), to);
r = await mk.get(`/api/squad/relationships/${R}/tracking`);
ok('the click is counted', r.clicks.real === 1, JSON.stringify(r.clicks));

await admin.post('/api/admin/squad/tracking/sweep', {});
r = await mk.get(`/api/squad/relationships/${R}/deliveries`);
ok('nothing is paid through Gorilla Squad', (r.deliveries || []).length === 0, JSON.stringify(r.body));

// the seller of an ordinary deal still cannot be overridden by its creator
console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
