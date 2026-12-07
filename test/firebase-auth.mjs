// Firebase Google sign-in: server checks. Setup is in test/firebase/make-keys.mjs
import { createSign } from 'node:crypto'; import fs from 'node:fs';
const B = 'http://localhost:8787', P = 'gs-test', t = Math.floor(Date.now() / 1000);
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tok = (claims = {}, key = 'good', head = {}) => { const h = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...head }), b = enc({ iss: 'https://securetoken.google.com/' + P, aud: P, sub: 'g-' + Math.random(), iat: t, exp: t + 3600, auth_time: t, email: 'newgoogle' + t + '@gmail.com', email_verified: true, name: 'Amaka Google', ...claims }); const s = createSign('RSA-SHA256').update(h + '.' + b).sign(fs.readFileSync(`test/firebase/.keys/${key}.pem`)).toString('base64url'); return `${h}.${b}.${s}`; };
const post = (idToken) => fetch(B + '/api/auth/firebase', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken }) });
const me = async (r) => { const ck = (r.headers.get('set-cookie') || '').split(';')[0]; return (await fetch(B + '/api/squad/me', { headers: { cookie: ck } })).json(); };
let pass = 0, fail = 0; const check = (n, ok, extra = '') => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + n, extra); };
const cfg = await (await fetch(B + '/api/auth/config')).json(); check('config shows Google', cfg.google?.projectId === P && cfg.google.authDomain === P + '.firebaseapp.com');
let r = await post(tok()); let m = await me(r); check('new Google user signs in', r.status === 200 && m.user?.display_name === 'Amaka Google', m.user?.email);
r = await post(tok({ email: 'Ngozi@Example.com' })); m = await me(r); check('existing email = same account', m.user?.email === 'ngozi@example.com' && !!m.seller, m.user?.id);
for (const [n, x] of [['wrong project', tok({ aud: 'other' })], ['wrong issuer', tok({ iss: 'https://securetoken.google.com/other' })], ['expired', tok({ exp: t - 3600 })], ['forged key', tok({}, 'evil')], ['unverified email', tok({ email_verified: false })], ['no email', tok({ email: undefined })], ['unknown key id', tok({}, 'good', { kid: 'zz' })], ['HS256', tok({}, 'good', { alg: 'HS256' })], ['garbage', 'abc'], ['missing', undefined]]) {
  r = await post(x); check('rejects ' + n, r.status === 401 && !r.headers.get('set-cookie'), r.status + ' ' + (await r.json()).error);
}
console.log(`${pass} passed, ${fail} failed`);
