// Uji enkripsi notifikasi push (vektor uji RFC 8291 lampiran A) dan tanda tangan VAPID.
import assert from 'node:assert/strict';
import { encrypt, b64u, unb64u, vapidAuth } from '../worker/push.js';

const S = crypto.subtle;
const ecKey = async (d, pub, usage, alg = 'ECDH') => {
  const p = unb64u(pub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), ext: true };
  return {
    privateKey: await S.importKey('jwk', { ...jwk, d }, { name: alg, namedCurve: 'P-256' }, true, usage),
    publicKey: await S.importKey('raw', p, { name: alg, namedCurve: 'P-256' }, true, alg === 'ECDH' ? [] : ['verify']),
  };
};

// RFC 8291 Appendix A
const asKeys = await ecKey('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', ['deriveBits']);
const out = await encrypt('When I grow up, I want to be a watermelon',
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
  { asKeys, salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw') });
assert.equal(b64u(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');

// kunci acak: dua kali enkripsi menghasilkan isi berbeda, panjang = 86 + isi + 1 + 16
const ua = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPub = b64u(new Uint8Array(await S.exportKey('raw', ua.publicKey)));
const auth = b64u(crypto.getRandomValues(new Uint8Array(16)));
const a = await encrypt('{"title":"x"}', uaPub, auth), b = await encrypt('{"title":"x"}', uaPub, auth);
assert.equal(a.length, 86 + 13 + 1 + 16);
assert.notEqual(b64u(a), b64u(b));
await assert.rejects(() => encrypt('x', 'AAAA', auth));

// VAPID: JWT ES256 bisa diverifikasi dengan kunci publik, aud = origin layanan push, dipakai ulang (cache)
const kp = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pub = b64u(new Uint8Array(await S.exportKey('raw', kp.publicKey)));
const v = { pub, key: kp.privateKey, jwt: {} };
const h = await vapidAuth(v, 'https://fcm.googleapis.com/fcm/send/abc', 'https://stock.getcomput.com/');
const m = h.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/);
assert.ok(m, h);
assert.equal(m[4], pub);
const claims = JSON.parse(new TextDecoder().decode(unb64u(m[2])));
assert.equal(claims.aud, 'https://fcm.googleapis.com');
assert.equal(claims.sub, 'https://stock.getcomput.com/');
assert.ok(claims.exp > Date.now() / 1000 + 11 * 3600 && claims.exp <= Date.now() / 1000 + 12 * 3600 + 1);
assert.ok(await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, unb64u(m[3]), new TextEncoder().encode(m[1] + '.' + m[2])));
assert.equal(await vapidAuth(v, 'https://fcm.googleapis.com/fcm/send/def', 'x'), h);

console.log('push: semua uji lulus');
