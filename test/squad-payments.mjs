// Paying for listings (first free, then a flat fee from the wallet), admin free listings, Bachs top-ups and payout batches.
//   BASE=http://localhost:8787 node test/squad-payments.mjs   (local: PAYMENTS_MODE "fake", LISTING_PRICES NGN 3000 / USD 8)
import { verifyBachs } from '../src/payments.js';
import { createHmac } from 'node:crypto';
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
  return { req, get: (p) => j(p), post: call('POST') };
}
async function signIn(who, email) { const s = await who.post('/api/auth/start', { email }); const l = new URL(s.body.link); return (await who.req(l.pathname + l.search)).status === 302; }
const fakePay = (id, kind = 'paid') => fetch(`${BASE}/api/payments/fake/${id}`, { method: 'POST', body: new URLSearchParams({ kind }), redirect: 'manual' });

const admin = person(), sel = person(), mk = person();
ok('everyone signs in', (await Promise.all([signIn(admin, 'admin@thebes.local'), signIn(sel, `pay-${TAG}@ex.com`), signIn(mk, `paym-${TAG}@ex.com`)])).every(Boolean));
await sel.post('/api/squad/sellers', {});
const SEL_ID = (await sel.get('/api/squad/me')).user.id;
let me = await sel.get('/api/squad/me');
ok('a new seller has one free listing', me.listing?.free_left === 1, JSON.stringify(me.listing));
ok('prices are NGN 3,000 and USD 8', me.listing.prices.NGN === 300000 && me.listing.prices.USD === 800);
await sel.post('/api/squad/sellers', {});
ok('becoming a seller again does not give another', (await sel.get('/api/squad/me')).listing.free_left === 1);

const P = (await sel.post('/api/squad/products', { name: 'Atomic Habits (signed)', description: 'A signed copy, shipped from Lagos.' })).product.id;
const list = (title, extra = {}) => sel.post('/api/squad/offers', { product_id: P, offer_type: 'traffic', title, terms: { rate_cents: 10 }, currency: 'NGN', ...extra });

// ---------- the first listing is free ----------
let r = await list('Send readers to the shop', { status: 'open' });
ok('the first listing goes live free', r.status === 201 && r.offer.status === 'open' && r.offer.listing.paid_with === 'credit' && r.offer.listing.charge_cents === 0, JSON.stringify(r.body));
ok('the free listing is used up', (await sel.get('/api/squad/me')).listing.free_left === 0);

// ---------- the second costs NGN 3,000 from the wallet ----------
r = await list('Second listing', { status: 'open' });
ok('no money: the listing is refused with the price', r.status === 402 && r.code === 'listing_fee_due' && r.currency === 'NGN' && r.amount_cents === 300000 && /₦3,000/.test(r.error), JSON.stringify(r.body));
const O2 = r.offer_id;
ok('...and kept as a draft', !!O2 && (await sel.get(`/api/squad/offers/${O2}`)).offer?.status === 'draft');

r = await sel.post('/api/squad/wallet/topups', { amount_cents: 300000, currency: 'NGN' });
ok('a card top-up starts a checkout', r.status === 201 && r.topup.provider === 'bachs' && /\/api\/payments\/fake\//.test(r.checkout_url), JSON.stringify(r.body));
const TP = r.topup.id;
ok('starting a checkout is not money yet', ((await sel.get('/api/squad/wallet')).balance.NGN || 0) === 0);
ok('a stranger cannot read the top-up', (await mk.get(`/api/squad/wallet/topups/${TP}`)).status === 404);
await fakePay(TP); await fakePay(TP);
ok('paying credits the wallet once, even if told twice', (await sel.get('/api/squad/wallet')).balance.NGN === 300000 && (await sel.get(`/api/squad/wallet/topups/${TP}`)).topup.status === 'credited');
ok('the admin cannot credit it again', (await admin.post(`/api/admin/squad/topups/${TP}/credit`)).status === 404 && (await sel.get('/api/squad/wallet')).balance.NGN === 300000);
r = await sel.post('/api/squad/wallet/topups', { amount_cents: 500000, currency: 'NGN' });
await fakePay(r.topup.id, 'expired');
ok('a cancelled checkout credits nothing', (await sel.get(`/api/squad/wallet/topups/${r.topup.id}`)).topup.status === 'cancelled' && (await sel.get('/api/squad/wallet')).balance.NGN === 300000);
ok('card top-ups are naira or dollars', (await sel.post('/api/squad/wallet/topups', { amount_cents: 1000, currency: 'GBP' })).status === 400);

r = await sel.post(`/api/squad/offers/${O2}/status`, { status: 'open' });
ok('now the draft opens, paid from the wallet', r.offer?.status === 'open' && r.offer.listing.paid_with === 'wallet' && r.offer.listing.charge_cents === 300000, JSON.stringify(r.body));
let w = await sel.get('/api/squad/wallet');
ok('the wallet paid ₦3,000, shown as a listing fee', w.balance.NGN === 0 && w.entries.some((e) => e.kind === 'fee' && e.note === 'Listing fee' && e.amount_cents === -300000 && e.currency === 'NGN'));
await sel.post(`/api/squad/offers/${O2}/status`, { status: 'paused' });
ok('pausing and reopening does not charge again', (await sel.post(`/api/squad/offers/${O2}/status`, { status: 'open' })).offer?.status === 'open' && (await sel.get('/api/squad/wallet')).balance.NGN === 0);
r = await list('Dollar listing', { currency: 'USD', status: 'open' });
ok('a dollar listing needs $8 in the dollar wallet', r.status === 402 && r.currency === 'USD' && r.amount_cents === 800 && /\$8/.test(r.error), JSON.stringify(r.body));

// ---------- free listings from an admin ----------
ok('only an admin gives free listings', (await sel.post(`/api/admin/squad/users/${SEL_ID}/listing-credits`, { delta: 5, reason: 'promo' })).status === 403);
ok('a reason is needed', (await admin.post(`/api/admin/squad/users/${SEL_ID}/listing-credits`, { delta: 5 })).status === 400);
r = await admin.post(`/api/admin/squad/users/${SEL_ID}/listing-credits`, { delta: 2, reason: 'Launch promo' });
ok('an admin gives 2 free listings', r.free_left === 2 && (await sel.get('/api/squad/me')).listing.free_left === 2, JSON.stringify(r.body));
ok('cannot take back more than they have', (await admin.post(`/api/admin/squad/users/${SEL_ID}/listing-credits`, { delta: -3, reason: 'oops' })).code === 'insufficient');
r = await list('Free from promo', { currency: 'USD', status: 'open' });
ok('a free listing works in any currency', r.offer?.status === 'open' && r.offer.listing.paid_with === 'credit' && (await sel.get('/api/squad/me')).listing.free_left === 1, JSON.stringify(r.body));

// ---------- Bachs webhook signatures ----------
const secret = 'whsec_test', raw = JSON.stringify({ type: 'collection.succeeded', data: { reference: 'tp-x' } }), t = Math.floor(Date.now() / 1000);
const sig = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
ok('a good Bachs signature passes', await verifyBachs(secret, new Headers({ 'x-bachs-signature-v2': `t=${t},v1=${sig}` }), raw));
ok('a wrong one fails', !(await verifyBachs(secret, new Headers({ 'x-bachs-signature-v2': `t=${t},v1=${sig.replace(/^./, sig[0] === 'a' ? 'b' : 'a')}` }), raw)));
ok('an old one fails', !(await verifyBachs(secret, new Headers({ 'x-bachs-signature-v2': `t=${t - 3600},v1=${createHmac('sha256', secret).update(`${t - 3600}.${raw}`).digest('hex')}` }), raw)));
ok('a changed body fails', !(await verifyBachs(secret, new Headers({ 'x-bachs-signature-v2': `t=${t},v1=${sig}` }), raw.replace('tp-x', 'tp-y'))));

// ---------- payout batches ----------
await mk.post('/api/squad/marketers', { country: 'NG' });
const MK_ID = (await mk.get('/api/squad/me')).user.id;
await admin.post(`/api/admin/squad/users/${MK_ID}/adjust`, { amount_cents: 1000000, currency: 'NGN', note: 'test earnings' });
await admin.post(`/api/admin/squad/users/${MK_ID}/adjust`, { amount_cents: 5000, currency: 'USD', note: 'test earnings' });
const wd = (amount_cents, currency) => mk.post('/api/squad/wallet/payouts', { amount_cents, currency, method: 'bank', details: 'GTBank 0123456789 Ama Mensah' });
const [W1, W2, W3] = [(await wd(200000, 'NGN')).payout.id, (await wd(300000, 'NGN')).payout.id, (await wd(2000, 'USD')).payout.id];
let bl = await admin.get('/api/admin/squad/payout-batches');
ok('admins see what is waiting, by currency', bl.waiting?.some((x) => x.currency === 'NGN' && x.count >= 2) && bl.waiting.some((x) => x.currency === 'USD'), JSON.stringify(bl.body).slice(0, 300));
ok('only an admin starts a batch', (await mk.post('/api/admin/squad/payout-batches', { currency: 'NGN' })).status === 403);
r = await admin.post('/api/admin/squad/payout-batches', { currency: 'NGN' });
const B = r.batch?.id;
ok('a batch gathers the waiting naira withdrawals', r.status === 201 && r.batch.count >= 2 && r.batch.currency === 'NGN', JSON.stringify(r.body));
ok('nothing left to batch in naira', (await admin.post('/api/admin/squad/payout-batches', { currency: 'NGN' })).code === 'empty');
let bd = await admin.get(`/api/admin/squad/payout-batches/${B}`);
ok('the batch lists who to pay', bd.payouts?.some((p) => p.id === W1) && bd.payouts.some((p) => p.id === W2) && !bd.payouts.some((p) => p.id === W3));
const csv = await (await admin.req(`/api/admin/squad/payout-batches/${B}?format=csv`)).text();
ok('the batch downloads as a spreadsheet', csv.startsWith('payout_id,name,email,currency,amount') && csv.includes(W1) && csv.includes('"2000.00"'), csv.slice(0, 200));
ok('a seller cannot download it', (await mk.req(`/api/admin/squad/payout-batches/${B}?format=csv`)).status === 403);
ok('one withdrawal comes out of the batch', (await admin.post(`/api/admin/squad/payout-batches/${B}/remove/${W2}`)).ok === true);
r = await admin.post(`/api/admin/squad/payout-batches/${B}/paid`, { note: 'Sent through GTBank bulk transfer' });
ok('marking the batch paid pays everything in it', r.batch?.status === 'paid');
const mine = (await mk.get('/api/squad/wallet')).payouts;
ok('...the creator sees it paid, and the removed one still waiting', mine.find((p) => p.id === W1)?.status === 'paid' && mine.find((p) => p.id === W2)?.status === 'requested');
ok('a paid batch cannot be paid again', (await admin.post(`/api/admin/squad/payout-batches/${B}/paid`)).status === 404);
r = await admin.post('/api/admin/squad/payout-batches', { currency: 'NGN' });
ok('the removed withdrawal goes in the next batch', r.batch?.count === 1, JSON.stringify(r.body));

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
