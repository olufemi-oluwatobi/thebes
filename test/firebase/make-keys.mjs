// node test/firebase/make-keys.mjs, then start dev with:
//   npx wrangler dev --env local --var FIREBASE_PROJECT_ID:gs-test --var FIREBASE_API_KEY:test-key --var "FIREBASE_TEST_JWK:$(cat test/firebase/.keys/jwk.json)"
import { generateKeyPairSync } from 'node:crypto'; import fs from 'node:fs';
const mk = (kid) => { const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); const j = publicKey.export({ format: 'jwk' }); return { kid, priv: privateKey.export({ format: 'pem', type: 'pkcs8' }), jwk: { ...j, kid, alg: 'RS256', use: 'sig' } }; };
const good = mk('k1'), evil = mk('k1');
fs.mkdirSync('test/firebase/.keys', { recursive: true }); fs.writeFileSync('test/firebase/.keys/good.pem', good.priv); fs.writeFileSync('test/firebase/.keys/evil.pem', evil.priv); fs.writeFileSync('test/firebase/.keys/jwk.json', JSON.stringify(good.jwk));
