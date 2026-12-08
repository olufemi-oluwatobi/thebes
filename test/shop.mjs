// The shop: a seller sells a book here, a marketer's link brings the buyer, the sale is credited to the deal, the buyer can read it.
//   BASE=http://localhost:8787 node test/shop.mjs   (local: PAYMENTS_MODE=fake)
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
  return { req, jar, get: (p) => j(p), post: call('POST'), patch: call('PATCH'), put: call('PUT') };
}
async function signIn(who, email) { const s = await who.post('/api/auth/start', { email }); const l = new URL(s.body.link); return (await who.req(l.pathname + l.search)).status === 302; }

const sel = person(), mk = person(), buyer = person(), anon = person();
ok('everyone signs in', (await Promise.all([signIn(sel, `shop-s-${TAG}@ex.com`), signIn(mk, `shop-m-${TAG}@ex.com`), signIn(buyer, `shop-b-${TAG}@ex.com`)])).every(Boolean));
await sel.post('/api/squad/sellers', {});
await mk.post('/api/squad/marketers', { country: 'NG' });

const P = (await sel.post('/api/squad/products', { name: 'My First Novel', description: 'A novel about a long journey home.', category: 'digital', details: { kind: 'ebook' } })).product.id;
let r = await sel.patch(`/api/shop/products/${P}`, { hosted: true, price_cents: 1000, currency: 'USD' });
ok('the seller sets a price', r.status === 200 && r.shop.price_cents === 1000, JSON.stringify(r.body));
const up = async (role, name, type, text) => { const f = new FormData(); f.set('role', role); f.set('file', new Blob([text], { type }), name); const x = await sel.req(`/api/shop/products/${P}/files`, { method: 'POST', body: f }); return { status: x.status, ...(await x.json()) }; };
const BOOK = '%PDF-1.4 the whole book '.repeat(200), SAMPLE = '%PDF-1.4 chapter one';
const d = await up('deliverable', 'novel.pdf', 'application/pdf', BOOK), s = await up('sample', 'chapter-1.pdf', 'application/pdf', SAMPLE);
ok('the book and a sample upload', d.status === 201 && s.status === 201, JSON.stringify(d));
ok('an unsupported file is refused', (await up('deliverable', 'x.exe', 'application/x-msdownload', 'MZ')).status === 400);

r = await anon.get(`/api/shop/p/${P}`);
ok('anyone sees the page with the sample, not the book', r.status === 200 && r.product.samples.length === 1 && !r.product.files && !r.product.owned, JSON.stringify(r.body));
ok('the sample streams to anyone', (await anon.req(r.product.samples[0].url)).status === 200);
ok('the book does not stream without buying', (await anon.req(`/api/shop/p/${P}/file/${d.file.id}`)).status === 403);

// the seller lists it: 10% of every sale; the marketer joins and is accepted
const O = await sel.post('/api/squad/offers', { product_id: P, offer_type: 'sales', title: 'Help me sell my book for 10%', terms: { percent: 10 }, currency: 'USD', status: 'open' });
const OID = O.offer?.id;
ok('the offer is live', O.status === 201 && O.offer.status === 'open', JSON.stringify(O.body));
const i = await mk.post(`/api/squad/offers/${OID}/interests`, { message: 'I review books on TikTok' });
const acc = await sel.post(`/api/squad/interests/${i.interest.id}/accept`, {});
const RID = acc.relationship?.id;
ok('the marketer is taken on', !!RID, JSON.stringify(acc.body));
const code = (await mk.get(`/api/squad/relationships/${RID}/tracking`)).link?.code;

// the marketer's link goes to our product page and remembers itself
const hit = await buyer.req(`/s/${code}`, { headers: { 'user-agent': 'Mozilla/5.0 (iPhone) Safari', 'cf-connecting-ip': '198.51.100.7' } });
ok('the link opens our product page', hit.status === 302 && (hit.headers.get('location') || '').includes(`#p/${P}`), hit.headers.get('location'));
ok('and remembers the marketer', buyer.jar.get('gs_ref') === code, [...buyer.jar.keys()].join(','));

r = await buyer.post(`/api/shop/p/${P}/checkout`, {});
ok('checkout opens', r.status === 200 && !!r.checkout_url && !!r.order_id, JSON.stringify(r.body));
const ORDER = r.order_id;
const paid = await buyer.req(`/api/payments/fake/${ORDER}`, { method: 'POST', body: new URLSearchParams({ kind: 'paid' }) });
ok('paying returns to the product page', paid.status === 302 && (paid.headers.get('location') || '').includes(`#p/${P}/paid-${ORDER}`), paid.headers.get('location'));
r = await anon.get(`/api/shop/orders/${ORDER}`);
ok('the order is paid with an access token', r.order?.status === 'paid' && !!r.order.token, JSON.stringify(r.body));
const TOKEN = r.order.token;
ok('paying twice changes nothing', (await buyer.req(`/api/payments/fake/${ORDER}`, { method: 'POST', body: new URLSearchParams({ kind: 'paid' }) })).status === 302);

r = await buyer.get(`/api/shop/p/${P}`);
ok('the buyer owns it and sees the book', r.product.owned && r.product.files?.length === 1, JSON.stringify(r.body));
const full = await anon.req(`/api/shop/p/${P}/file/${d.file.id}?t=${TOKEN}`);
ok('the token opens the book', full.status === 200 && (await full.text()) === BOOK);
const part = await anon.req(`/api/shop/p/${P}/file/${d.file.id}?t=${TOKEN}`, { headers: { range: 'bytes=0-7' } });
ok('and seeks (Range)', part.status === 206 && (await part.text()) === '%PDF-1.4', part.status);
ok('the library lists it', (await buyer.get('/api/shop/library')).items?.some((x) => x.product_id === P));
ok('buying again just returns access', (await buyer.post(`/api/shop/p/${P}/checkout`, {})).owned === true);

r = await mk.get(`/api/shop/relationships/${RID}/sales`);
ok('the deal shows the sale: $1.00 commission waiting', r.sales?.n === 1 && r.sales.commission === 100 && r.sales.waiting === 100, JSON.stringify(r.body));

// reviews: only the buyer, once (changing it updates it)
ok('someone who did not buy cannot review', (await anon.post(`/api/shop/p/${P}/reviews`, { stars: 5 })).status === 403);
ok('the buyer reviews it', (await anon.post(`/api/shop/p/${P}/reviews?t=${TOKEN}`, { stars: 4, body: 'Could not put it down.' })).status === 200);
ok('and changes their mind', (await anon.post(`/api/shop/p/${P}/reviews?t=${TOKEN}`, { stars: 5, body: 'Could not put it down.' })).status === 200);
r = await anon.get(`/api/shop/p/${P}/reviews`);
ok('the page shows one 5-star review', r.summary?.count === 1 && r.summary.avg === 5 && r.summary.dist[0] === 1 && r.items[0].body === 'Could not put it down.', JSON.stringify(r.body));

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
