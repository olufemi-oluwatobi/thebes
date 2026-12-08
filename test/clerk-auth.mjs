// Clerk sign-in: server checks. Setup is in test/clerk/make-keys.mjs
import { createSign } from 'node:crypto'; import fs from 'node:fs';
const B = 'http://localhost:8787', ISS = 'https://ready-hippo-9996.clerk.accounts.dev', t = Math.floor(Date.now() / 1000);
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tok = (claims = {}, key = 'good', head = {}) => { const h = enc({ alg: 'RS256', kid: 'ins_test', typ: 'JWT', ...head }), b = enc({ iss: ISS, azp: B, sub: 'user_' + Math.random().toString(36).slice(2), sid: 'sess_x', iat: t, nbf: t - 5, exp: t + 60, email: 'newclerk' + t + '@gmail.com', name: 'Bisi Clerk', ...claims }); const s = createSign('RSA-SHA256').update(h + '.' + b).sign(fs.readFileSync(`test/clerk/.keys/${key}.pem`)).toString('base64url'); return `${h}.${b}.${s}`; };
const post = (token) => fetch(B + '/api/auth/clerk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
const me = async (r) => (await fetch(B + '/api/squad/me', { headers: { cookie: (r.headers.get('set-cookie') || '').split(';')[0] } })).json();
let pass = 0, fail = 0; const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n, extra); };
const cfg = await (await fetch(B + '/api/auth/config')).json(); check('config names the Clerk app', cfg.clerk?.frontendApi === 'ready-hippo-9996.clerk.accounts.dev');
let r = await post(tok()); let m = await me(r); check('new person signs up', r.status === 200 && m.user?.display_name === 'Bisi Clerk', m.user?.email);
// someone who signed up before (old email link) and is a seller: Clerk with the same email lands in that account
const old = 'oldseller' + t + '@example.com';
{ const s = await (await fetch(B + '/api/auth/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: old }) })).json();
  const l = new URL(s.link), v = await fetch(B + l.pathname + l.search, { redirect: 'manual' }), ck = (v.headers.get('set-cookie') || '').split(';')[0];
  await fetch(B + '/api/squad/sellers', { method: 'POST', headers: { cookie: ck, 'content-type': 'application/json' }, body: '{}' }); }
r = await post(tok({ email: old.toUpperCase() })); m = await me(r); check('existing email = same account', m.user?.email === old && !!m.seller);
r = await post(tok({ iss: 'https://clerk.gorillasquad.xyz', email: 'live' + t + '@gmail.com' })); check('production Clerk token accepted (when its key is set)', r.status === 200 || !process.env.LIVE, r.status);
for (const [n, x] of [['another Clerk app', tok({ iss: 'https://evil.clerk.accounts.dev' })], ['another site', tok({ azp: 'https://evil.example' })], ['expired', tok({ exp: t - 120 })], ['not yet valid', tok({ nbf: t + 600 })], ['forged key', tok({}, 'evil')], ['no email', tok({ email: '' })], ['unknown key id', tok({}, 'good', { kid: 'zz' })], ['HS256', tok({}, 'good', { alg: 'HS256' })], ['garbage', 'a.b.c'], ['missing', undefined]]) {
  r = await post(x); check('rejects ' + n, r.status === 401 && !r.headers.get('set-cookie'), r.status + ' ' + (await r.json()).error);
}
console.log(`${pass} passed, ${fail} failed`);
