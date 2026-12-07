// Card, bank transfer and mobile money top-ups through Bachs (https://bachs.io), the same integration as Vana's Bay.
// Hosts: live https://api.bachs.io · sandbox https://sandbox-api.bachs.io (BACHS_API_BASE). Secrets: BACHS_SECRET_KEY, BACHS_WEBHOOKS_SECRET.
// Key scope: payments:write. Webhook events used: checkout.completed, collection.succeeded, collection.failed, checkout.expired.
// PAYMENTS_MODE "fake" (local): the checkout is a page on this Worker, and paying it runs the same crediting path as the webhook.
// Webhooks are the only thing that credits a wallet: never the return page.

const TOLERANCE_SEC = 300;
export const TOPUP_CURRENCIES = ['NGN', 'USD'];
const amountOf = (cents) => (cents / 100).toFixed(2); // Bachs takes decimal strings at the currency's precision

async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

/** X-Bachs-Signature-V2 ("t=<unix>,v1=<hex>[,v1=<hex>]"), or the older X-Bachs-Timestamp + X-Bachs-Signature pair, over "{t}.{raw}" */
export async function verifyBachs(secret, headers, raw, nowSec = Math.floor(Date.now() / 1000)) {
  let t = '', sigs = [];
  const v2 = headers.get('x-bachs-signature-v2');
  if (v2) for (const part of v2.split(',')) { const [k, v] = part.trim().split('='); if (k === 't') t = v || ''; else if (k === 'v1' && v) sigs.push(v); }
  else { t = headers.get('x-bachs-timestamp') || ''; const s = headers.get('x-bachs-signature') || headers.get('bachs-signature'); if (s) sigs = s.split(',').map((x) => x.trim().replace(/^v1=/, '')); }
  if (!/^\d+$/.test(t) || !sigs.length || Math.abs(nowSec - Number(t)) > TOLERANCE_SEC) return false;
  const want = await hmacHex(secret, `${t}.${raw}`);
  return sigs.some((s) => same(s.toLowerCase(), want));
}

async function call(env, path, init = {}) {
  if (!env.BACHS_SECRET_KEY) throw Object.assign(new Error('card payments are not set up yet'), { status: 503, code: 'payments_off' });
  const res = await fetch((env.BACHS_API_BASE || 'https://api.bachs.io') + path, { ...init, headers: { authorization: `Bearer ${env.BACHS_SECRET_KEY}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  const text = await res.text();
  if (!res.ok) { console.log('bachs', init.method || 'GET', path, res.status, text.slice(0, 500)); throw Object.assign(new Error(`Bachs said ${res.status}`), { status: 502, code: 'provider_error' }); }
  return JSON.parse(text);
}

const bachs = {
  async checkout(env, i) {
    const r = await call(env, '/v1/checkout-sessions', {
      method: 'POST', headers: { 'idempotency-key': i.id },
      body: JSON.stringify({ pricing: { currency: i.currency, amount: amountOf(i.amount_cents) }, customer: { email: i.email }, success_url: i.success_url, cancel_url: i.cancel_url,
        reference: i.id, metadata: { topup_id: i.id, title: i.title.slice(0, 200) }, expires_in_minutes: 60 }),
    });
    if (!r.checkout_id || !r.checkout_url) throw Object.assign(new Error('Bachs did not return a checkout'), { status: 502, code: 'provider_error' });
    return { ref: r.checkout_id, url: r.checkout_url };
  },
  async event(env, req, raw) {
    if (!env.BACHS_WEBHOOKS_SECRET || !(await verifyBachs(env.BACHS_WEBHOOKS_SECRET, req.headers, raw))) throw Object.assign(new Error('bad signature'), { status: 401, code: 'bad_signature' });
    const ev = JSON.parse(raw), d = ev.data || {};
    const refs = { topup_id: d.metadata?.topup_id || d.reference || null, ref: d.checkout_id || null };
    const kind = { 'checkout.completed': 'paid', 'collection.succeeded': 'paid', 'collection.failed': 'failed', 'checkout.expired': 'expired' }[ev.type] || 'ignored';
    return { kind, ...refs };
  },
};

const fake = {
  async checkout(_env, i) { return { ref: 'fake_' + i.id, url: `${new URL(i.success_url).origin}/api/payments/fake/${i.id}` }; },
  async event(_env, _req, raw) { const ev = JSON.parse(raw); return { kind: ev.kind, topup_id: ev.topup_id, ref: null }; },
};

export const provider = (env) => (env.PAYMENTS_MODE === 'fake' ? fake : env.PAYMENTS_MODE === 'bachs' && env.BACHS_SECRET_KEY ? bachs : null);
