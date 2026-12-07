// Google sign-in through Firebase Authentication. Firebase only proves who someone is;
// accounts, sessions and everything else stay in D1. No Firebase secret is needed:
// the ID token is checked against Google's published public keys and our project id.
const GOOGLE_KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cache = { at: 0, keys: null };

export const firebaseConfig = (env) => env.FIREBASE_API_KEY && env.FIREBASE_PROJECT_ID
  ? { apiKey: env.FIREBASE_API_KEY, authDomain: env.FIREBASE_AUTH_DOMAIN || `${env.FIREBASE_PROJECT_ID}.firebaseapp.com`, projectId: env.FIREBASE_PROJECT_ID }
  : null;

const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (ch) => ch.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(b64(s)));

async function keys(env) {
  // local tests only: a key of our own instead of Google's (never set in production)
  if (env.EMAIL_MODE === 'show' && env.FIREBASE_TEST_JWK) return [JSON.parse(env.FIREBASE_TEST_JWK)];
  if (cache.keys && Date.now() - cache.at < 3600_000) return cache.keys;
  const r = await fetch(GOOGLE_KEYS);
  if (!r.ok) throw new Error('could not load Google keys (' + r.status + ')');
  cache = { at: Date.now(), keys: (await r.json()).keys };
  return cache.keys;
}

/** returns { email, uid, name } or throws with a reason */
export async function verifyFirebaseToken(token, env) {
  const project = env.FIREBASE_PROJECT_ID;
  if (!project) throw new Error('Google sign-in is not set up');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const head = json(parts[0]), body = json(parts[1]);
  if (head.alg !== 'RS256') throw new Error('bad token');
  const jwk = (await keys(env)).find((k) => k.kid === head.kid);
  if (!jwk) throw new Error('token signed with an unknown key');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('bad signature');
  const t = Math.floor(Date.now() / 1000);
  if (body.aud !== project || body.iss !== 'https://securetoken.google.com/' + project) throw new Error('token is for another project');
  if (!(body.exp > t - 60) || !(body.iat < t + 300) || !(body.auth_time < t + 300)) throw new Error('token expired');
  if (!body.sub) throw new Error('bad token');
  if (!body.email || body.email_verified !== true) throw new Error('that Google account has no verified email');
  return { email: String(body.email).toLowerCase(), uid: body.sub, name: body.name || null };
}
