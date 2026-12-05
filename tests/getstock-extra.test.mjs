// Uji fitur GetStock: mesin backtest (strategi.js) dan sentimen/RSS berita (worker/stockextra.js). Jalankan: node tests/getstock-extra.test.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../src/getstock/strategi.js');
const { sentiment, parseRss } = await import('../worker/stockextra.js');

// harga naik lurus 1%/hari: beli & tahan harus untung, strategi MA harus masuk pasar
const cs = Array.from({ length: 300 }, (_, i) => { const p = 100 * 1.01 ** i; return { time: 1.7e9 + i * 86400, open: p, high: p * 1.005, low: p * 0.995, close: p * 1.004 }; });
const bh = S.buyHold(cs, { feeBuy: 0.0015, feeSell: 0.0025 });
assert.ok(bh.stats.totalRet > 1000, 'beli & tahan naik');
assert.ok(Math.abs(bh.stats.maxDD) < 1e-9, 'tanpa drawdown');
const ma = S.run(cs, S.signals('ma', cs, { fast: 10, slow: 30 }), {});
assert.strictEqual(ma.trades.length, 0); assert.ok(ma.open, 'posisi masih dipegang');
// tidak melihat masa depan: sinyal hari terakhir tidak dieksekusi
const want = cs.map((_, i) => (i === cs.length - 1 ? 1 : 0));
assert.strictEqual(S.run(cs, want, {}).open, null);
// stop loss terpicu
const drop = cs.slice(0, 5).concat(Array.from({ length: 5 }, (_, i) => ({ time: 1.8e9 + i * 86400, open: 50, high: 51, low: 40, close: 45 })));
const sl = S.run(drop, drop.map(() => 1), { stop: 10 });
assert.strictEqual(sl.trades[0].why, 'stop loss');
for (const k of Object.keys(S.STRATS)) S.signals(k, cs, S.defaults(k));

assert.strictEqual(sentiment('Laba BBCA melonjak, saham menguat').tone, 'positif');
assert.strictEqual(sentiment('Saham anjlok setelah rugi').tone, 'negatif');
assert.strictEqual(sentiment('Saham tidak naik').tone, 'negatif');
assert.strictEqual(sentiment('Emiten umumkan RUPS').tone, 'netral');
const r = parseRss('<rss><item><title><![CDATA[BBCA naik &amp; kuat - Kontan]]></title><link>https://a.b/c</link><pubDate>Fri, 05 Dec 2026 10:00:00 GMT</pubDate><source url="x">Kontan</source></item><item><title>bad</title><link>javascript:alert(1)</link></item></rss>');
assert.deepStrictEqual(r.map(x => x.title), ['BBCA naik & kuat']);
console.log('getstock extra OK');
