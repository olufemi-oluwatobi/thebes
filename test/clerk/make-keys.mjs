// Test keys standing in for Clerk's. Then start dev with:
//   npx wrangler dev --env local --var "CLERK_TEST_JWK:$(cat test/clerk/.keys/jwk.json)"
import { generateKeyPairSync } from 'node:crypto'; import fs from 'node:fs';
const mk = () => { const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); return { priv: privateKey.export({ format: 'pem', type: 'pkcs8' }), jwk: { ...publicKey.export({ format: 'jwk' }), kid: 'ins_test', alg: 'RS256', use: 'sig' } }; };
const good = mk(), evil = mk();
fs.mkdirSync('test/clerk/.keys', { recursive: true });
fs.writeFileSync('test/clerk/.keys/good.pem', good.priv); fs.writeFileSync('test/clerk/.keys/evil.pem', evil.priv); fs.writeFileSync('test/clerk/.keys/jwk.json', JSON.stringify(good.jwk));
