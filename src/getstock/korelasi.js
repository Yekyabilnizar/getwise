/* GetStock – menu Korelasi & sektor: heatmap korelasi return harian antar saham dan peta rotasi sektor
   (sektor mana yang sedang memimpin, melemah, tertinggal, atau mulai membaik dibanding indeks). */
{
const G = window.GS;
const { fmtNum, fmtPct, cls, esc, store } = G;
const $ = id => document.getElementById(id);
let st = { src: store.get('krSrc', 'watch'), range: store.get('krR', '6mo'), custom: store.get('krC', ''), rot: null, rotM: null, req: 0 };
const PER = [['5', '1 mgg'], ['21', '1 bln'], ['63', '3 bln'], ['126', '6 bln'], ['245', '1 thn']];

$('krSrc').value = st.src; $('krCustom').value = st.custom; $('krCustom').hidden = st.src !== 'custom';
$('krRange').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === st.range));
$('krSrc').addEventListener('change', () => { st.src = $('krSrc').value; store.set('krSrc', st.src); $('krCustom').hidden = st.src !== 'custom'; if (st.src !== 'custom') loadCorr(); else $('krCustom').focus(); });
$('krCustom').addEventListener('change', () => { st.custom = $('krCustom').value; store.set('krC', st.custom); loadCorr(); });
$('krRange').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; st.range = b.dataset.r; store.set('krR', st.range); $('krRange').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); loadCorr(); });
$('krHeat').addEventListener('click', e => { const a = e.target.closest('[data-s]'); if (a) G.open(a.dataset.s); });

function symbols() {
  const m = G.state.market;
  if (st.src === 'watch') return G.state.watch.filter(s => !s.startsWith('^')).slice(0, 20);
  if (st.src === 'custom') return [...new Set(st.custom.split(/[\s,;]+/).map(s => { let x = G.normSym(s); if (x && m === 'id' && /^[A-Z]{4}$/.test(x)) x += '.JK'; return x; }).filter(Boolean))].slice(0, 20);
  const secs = {}; G.mk().uni.forEach(s => { const k = G.INFO[s]?.sector || '-'; (secs[k] = secs[k] || []).push(s); });
  return Object.values(secs).flatMap(l => l.slice(0, 2)).slice(0, 20); // 'sector': 2 saham dari tiap sektor
}
const dkey = t => Math.floor(t / 86400);
function returns(it) { const m = new Map(); for (let i = 1; i < it.c.length; i++) if (it.c[i] && it.c[i - 1]) m.set(dkey(it.t[i]), Math.log(it.c[i] / it.c[i - 1])); return m; }
function corr(a, b) {
  const xs = [], ys = []; a.forEach((v, k) => { const w = b.get(k); if (w != null) { xs.push(v); ys.push(w); } });
  const n = xs.length; if (n < 20) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
const color = v => {
  if (v == null) return 'transparent';
  const a = Math.min(1, Math.abs(v)); return v >= 0 ? `rgba(34,197,94,${0.12 + a * 0.7})` : `rgba(239,68,68,${0.12 + a * 0.7})`;
};

async function loadCorr() {
  const syms = symbols(), id = ++st.req;
  if (syms.length < 2) { $('krHeat').innerHTML = `<p class="muted">${st.src === 'watch' ? 'Watchlist berisi kurang dari 2 saham. Tambahkan saham ke watchlist, atau pilih sumber lain.' : 'Masukkan minimal 2 kode saham.'}</p>`; $('krPairs').innerHTML = ''; return; }
  $('krHeat').innerHTML = '<p class="muted">Menghitung korelasi…</p>';
  const items = await G.bulk(syms, st.range);
  if (id !== st.req) return;
  const ok = syms.map(s => items.find(x => x.symbol === s)).filter(Boolean);
  if (ok.length < 2) { $('krHeat').innerHTML = '<p class="muted">Data tidak cukup untuk menghitung korelasi.</p>'; return; }
  const R = ok.map(returns), n = ok.length, M = ok.map((_, i) => ok.map((_, j) => (i === j ? 1 : null)));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) M[i][j] = M[j][i] = corr(R[i], R[j]);
  const code = s => esc(G.short(s));
  $('krHeat').innerHTML = `<table class="corr"><thead><tr><th></th>${ok.map(x => `<th><span>${code(x.symbol)}</span></th>`).join('')}</tr></thead><tbody>${
    ok.map((x, i) => `<tr><th><button type="button" class="linkbtn" data-s="${esc(x.symbol)}">${code(x.symbol)}</button></th>${M[i].map((v, j) => `<td style="background:${i === j ? 'rgba(var(--hiR),.06)' : color(v)}" title="${code(x.symbol)} vs ${code(ok[j].symbol)}: ${v == null ? '—' : fmtNum(v, '', 2)}">${i === j ? '' : v == null ? '—' : fmtNum(v, '', 2)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const pairs = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (M[i][j] != null) pairs.push([ok[i].symbol, ok[j].symbol, M[i][j]]);
  pairs.sort((a, b) => b[2] - a[2]);
  const avg = pairs.reduce((s, p) => s + p[2], 0) / (pairs.length || 1);
  const li = p => `<li><b>${code(p[0])}</b> &amp; <b>${code(p[1])}</b> <span class="pill sm ${p[2] >= 0 ? 'up' : 'dn'}">${fmtNum(p[2], '', 2)}</span></li>`;
  $('krPairs').innerHTML = `<div><h3>Paling searah</h3><ul class="kr-ul">${pairs.slice(0, 5).map(li).join('')}</ul></div>
    <div><h3>Paling tidak searah</h3><ul class="kr-ul">${pairs.slice(-5).reverse().map(li).join('')}</ul></div>
    <p class="muted small">Rata-rata korelasi: <b>${fmtNum(avg, '', 2)}</b>. ${avg > 0.6 ? 'Saham-saham ini cenderung bergerak bersama, jadi kurang memberi efek diversifikasi.' : avg > 0.3 ? 'Keterkaitannya sedang; diversifikasi cukup.' : 'Keterkaitannya rendah, cukup baik untuk diversifikasi.'}
    Korelasi 1 berarti selalu bergerak searah, 0 tidak berhubungan, −1 selalu berlawanan. Dihitung dari return harian ${{ '3mo': '3 bulan', '6mo': '6 bulan', '1y': '1 tahun' }[st.range]} terakhir.</p>`;
}

/* ---------- rotasi sektor ---------- */
async function loadRot() {
  const m = G.state.market;
  if (st.rotM === m && st.rot) return renderRot();
  $('krRotTable').innerHTML = '<tbody><tr><td class="muted">Mengambil data semua saham…</td></tr></tbody>';
  const uni = G.mk().uni, idx = G.mk().idx;
  const items = await G.bulk([...uni, idx], '1y');
  if (G.state.market !== m) return;
  const ix = items.find(x => x.symbol === idx);
  const ret = (it, n) => { const c = it.c, L = c.length; return L > n ? (c[L - 1] / c[L - 1 - n] - 1) * 100 : null; };
  const secs = {};
  items.filter(x => x.symbol !== idx).forEach(it => { const s = G.INFO[it.symbol]?.sector; if (s) (secs[s] = secs[s] || []).push(it); });
  const avg = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  st.rot = Object.entries(secs).map(([sec, l]) => {
    const r = Object.fromEntries(PER.map(([n]) => [n, avg(l.map(it => ret(it, +n)))]));
    return { sec, n: l.length, r };
  });
  st.ix = ix ? Object.fromEntries(PER.map(([n]) => [n, ret(ix, +n)])) : null;
  st.rotM = m; renderRot();
}
function renderRot() {
  const rot = st.rot, ix = st.ix || {}; if (!rot) return;
  const heat = v => (v == null ? 'transparent' : v >= 0 ? `rgba(34,197,94,${Math.min(0.75, 0.1 + Math.abs(v) / 25)})` : `rgba(239,68,68,${Math.min(0.75, 0.1 + Math.abs(v) / 25)})`);
  const rows = rot.slice().sort((a, b) => (b.r['21'] ?? -999) - (a.r['21'] ?? -999));
  $('krRotTable').innerHTML = `<thead><tr><th>Sektor</th>${PER.map(([, t]) => `<th class="n">${t}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr><td><b>${esc(r.sec)}</b><span class="nm">${r.n} saham</span></td>${PER.map(([n]) => `<td class="n" style="background:${heat(r.r[n])}">${fmtPct(r.r[n])}</td>`).join('')}</tr>`).join('')}
    <tr class="kr-ix"><td><b>${esc(G.mk().idxName)}</b><span class="nm">acuan</span></td>${PER.map(([n]) => `<td class="n">${fmtPct(ix[n])}</td>`).join('')}</tr></tbody>`;
  // peta rotasi: x = kekuatan relatif 3 bulan, y = momentum relatif 1 bulan
  const pts = rot.map(r => ({ sec: r.sec, x: r.r['63'] != null && ix['63'] != null ? r.r['63'] - ix['63'] : null, y: r.r['21'] != null && ix['21'] != null ? r.r['21'] - ix['21'] : null })).filter(p => p.x != null && p.y != null);
  const W = 640, H = 420, P = 36, mx = Math.max(5, ...pts.map(p => Math.abs(p.x))) * 1.15, my = Math.max(3, ...pts.map(p => Math.abs(p.y))) * 1.15;
  const X = v => W / 2 + (v / mx) * (W / 2 - P), Y = v => H / 2 - (v / my) * (H / 2 - P);
  const quad = p => (p.x >= 0 ? (p.y >= 0 ? ['Memimpin', '#22c55e'] : ['Melemah', '#E8A90C']) : (p.y >= 0 ? ['Membaik', '#3b82f6'] : ['Tertinggal', '#ef4444']));
  $('krRot').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="rrg" role="img" aria-label="Peta rotasi sektor">
    <rect x="${W / 2}" y="0" width="${W / 2}" height="${H / 2}" fill="rgba(34,197,94,.07)"/><rect x="${W / 2}" y="${H / 2}" width="${W / 2}" height="${H / 2}" fill="rgba(232,169,12,.07)"/>
    <rect x="0" y="${H / 2}" width="${W / 2}" height="${H / 2}" fill="rgba(239,68,68,.07)"/><rect x="0" y="0" width="${W / 2}" height="${H / 2}" fill="rgba(59,130,246,.07)"/>
    <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" class="ax"/><line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" class="ax"/>
    <text x="${W - 8}" y="18" text-anchor="end" class="ql" fill="#22c55e">MEMIMPIN</text><text x="${W - 8}" y="${H - 8}" text-anchor="end" class="ql" fill="#E8A90C">MELEMAH</text>
    <text x="8" y="${H - 8}" class="ql" fill="#ef4444">TERTINGGAL</text><text x="8" y="18" class="ql" fill="#3b82f6">MEMBAIK</text>
    ${pts.map(p => { const [q, c] = quad(p); return `<g><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="6" fill="${c}"><title>${esc(p.sec)}: ${q}. 3 bln vs indeks ${fmtPct(p.x)}, 1 bln vs indeks ${fmtPct(p.y)}</title></circle><text x="${X(p.x) + 9}" y="${Y(p.y) + 4}" class="pl">${esc(p.sec)}</text></g>`; }).join('')}
  </svg>`;
  const by = q => pts.filter(p => quad(p)[0] === q).map(p => esc(p.sec)).join(', ') || '—';
  $('krRotNote').innerHTML = `<b>Memimpin:</b> ${by('Memimpin')}. <b>Membaik:</b> ${by('Membaik')}. <b>Melemah:</b> ${by('Melemah')}. <b>Tertinggal:</b> ${by('Tertinggal')}.<br>
    Sumbu mendatar = kinerja 3 bulan dibanding ${esc(G.mk().idxName)}, sumbu tegak = kinerja 1 bulan dibanding ${esc(G.mk().idxName)}. Sektor biasanya berputar searah jarum jam: membaik → memimpin → melemah → tertinggal. Dihitung dari rata-rata ${G.mk().uni.length} saham pilihan.`;
}

G.loaders = G.loaders || {};
G.loaders.korelasi = () => { loadCorr(); loadRot(); };
const prevMarket = G.onMarket;
G.onMarket = (m, x) => { prevMarket && prevMarket(m, x); if (G.view === 'korelasi') G.loaders.korelasi(); };
if (G.view === 'korelasi') G.loaders.korelasi();
}
