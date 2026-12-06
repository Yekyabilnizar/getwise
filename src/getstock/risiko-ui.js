/* GetStock – tampilan analisis risiko portofolio (menu Portofolio), peringkat kekuatan relatif vs indeks
   dan pola musiman bulanan (menu Korelasi & kekuatan). Rumus ada di risiko.js (window.Risk). */
{
const G = window.GS, K = window.Risk;
const { fmtNum, fmtPct, cls, esc, store } = G;
const $ = id => document.getElementById(id);
const pc = v => (v == null || !isFinite(v) ? null : v * 100); // pecahan → persen
const P = v => fmtPct(pc(v));
const P0 = v => (v == null || !isFinite(v) ? '—' : fmtNum(v * 100, '', 1) + '%');
const short = s => s.replace(/\.JK$/, '');
const idxOf = cur => (cur === 'IDR' ? { sym: '^JKSE', name: 'IHSG' } : { sym: '^GSPC', name: 'S&P 500' });
const NOTE = '<p class="pd-warn small"><b>Bukan rekomendasi.</b> Semua angka dihitung dari harga masa lalu (Yahoo Finance) dan tidak menjamin hasil di masa depan. Gunakan sebagai bahan pertimbangan, bukan saran jual/beli.</p>';

/* ======================= RISIKO PORTOFOLIO ======================= */
const rk = { range: store.get('rkR', '1y'), rf: store.get('rkRf', null), cap: store.get('rkCap', '0.4'), req: 0, cache: {} };
$('rkRange').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === rk.range));
$('rkCap').value = rk.cap;
$('rkRange').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; rk.range = b.dataset.r; store.set('rkR', rk.range); $('rkRange').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); loadRisk(); });
$('rkRf').addEventListener('change', () => { const v = parseFloat(String($('rkRf').value).replace(',', '.')); rk.rf = isFinite(v) ? v : null; store.set('rkRf', rk.rf); loadRisk(); });
$('rkCap').addEventListener('change', () => { rk.cap = $('rkCap').value; store.set('rkCap', rk.cap); loadRisk(); });
// muat ulang saat kepemilikan berubah (formulir, tombol hapus, atau sinkron dari cloud/tab lain)
const later = () => setTimeout(() => { if (G.view === 'portofolio') loadRisk(); }, 50);
$('pfForm').addEventListener('submit', later);
$('pfTable').addEventListener('click', e => { if (e.target.closest('[data-rm]')) later(); });
window.addEventListener('storage', e => { if (e.key === 'pf') later(); });
$('rkOut').addEventListener('click', e => { const tr = e.target.closest('tr[data-s]'); if (tr) G.open(tr.dataset.s); });

async function fetchBulk(syms, range) {
  const key = range + '|' + syms.slice().sort().join(','), c = rk.cache[key];
  if (c && Date.now() - c.t < 10 * 60e3) return c.items;
  const items = await G.bulk(syms, range);
  rk.cache = { [key]: { t: Date.now(), items } };
  return items;
}

async function loadRisk() {
  const out = $('rkOut'), id = ++rk.req;
  const pf = store.get('pf', []).filter(h => h && h.s && h.lot > 0);
  if (!pf.length) { out.innerHTML = '<p class="muted">Tambahkan kepemilikan di atas untuk melihat volatilitas, drawdown, Sharpe, beta, dan saran alokasi portofolio.</p>'; return; }
  out.innerHTML = '<p class="muted">Menghitung risiko portofolio…</p>';
  // kelompok mata uang: rupiah bila ada, kalau tidak pakai saham asing (dianggap USD)
  const idr = pf.filter(h => h.s.endsWith('.JK')), group = idr.length ? idr : pf.filter(h => !h.s.startsWith('^'));
  const cur = idr.length ? 'IDR' : 'USD', ix = idxOf(cur);
  const items = await fetchBulk([...group.map(h => h.s), ix.sym], rk.range).catch(() => []);
  if (id !== rk.req) return;
  const ixItem = items.find(x => x.symbol === ix.sym);
  const hold = group.map(h => ({ h, it: items.find(x => x.symbol === h.s) })).filter(x => x.it && x.it.c.length > 30);
  if (!ixItem || !hold.length) { out.innerHTML = '<p class="muted">Data harga belum tersedia. Coba lagi beberapa saat lagi.</p>'; return; }
  const al = K.align([...hold.map(x => x.it), ixItem]);
  if (al.days.length < 40) { out.innerHTML = '<p class="muted">Riwayat harga bersama terlalu pendek (kurang dari 40 hari bursa). Pilih periode yang lebih panjang.</p>'; return; }
  const R = al.R.slice(0, -1), B = al.R.at(-1), n = hold.length;
  const val = hold.map(x => x.h.lot * 100 * x.it.c.at(-1)), tv = val.reduce((s, v) => s + v, 0), w = val.map(v => v / tv);
  const rfPct = rk.rf ?? (cur === 'IDR' ? 6 : 4), rf = rfPct / 100;
  if ($('rkRf').value === '') $('rkRf').value = rfPct;
  const pr = K.portRet(R, w), ps = K.stats(pr, { rf, bench: B }), bs = K.stats(B, { rf });
  const S = K.covMatrix(R), rc = K.riskContrib(w, S);
  const per = hold.map((x, i) => ({ ...x, w: w[i], rc: rc[i], st: K.stats(R[i], { rf, bench: B }) }));
  // korelasi rata-rata antar saham (makin tinggi, makin kecil manfaat diversifikasi)
  let cs = 0, cn = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const c = K.corr(R[i], R[j]); if (c != null) { cs += c; cn++; } }
  const avgCorr = cn ? cs / cn : null;
  const wsum = per.reduce((s, p) => s + p.w * p.st.vol, 0), divRatio = ps.vol ? wsum / ps.vol : null;
  const money = v => (cur === 'IDR' ? 'Rp' + Math.round(v).toLocaleString('id-ID') : 'US$' + fmtNum(v, '', 0));
  const years = { '6mo': '6 bulan', '1y': '1 tahun', '2y': '2 tahun' }[rk.range];

  const kpi = (k, v, c = '', sub = '') => `<div class="card kpi"><span class="muted small">${k}</span><b class="${c}">${v}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  const level = ps.vol < 0.15 ? 'rendah' : ps.vol < 0.25 ? 'sedang' : ps.vol < 0.4 ? 'tinggi' : 'sangat tinggi';
  let html = `<div class="rk-kpi">${[
    kpi('Return tahunan', P(ps.annRet), cls(ps.annRet), `${ix.name}: ${P(bs.annRet)}`),
    kpi('Volatilitas tahunan', P0(ps.vol), '', `risiko ${level} · ${ix.name} ${P0(bs.vol)}`),
    kpi('Max drawdown', P(ps.maxDD), 'dn', `${ix.name}: ${P(bs.maxDD)}`),
    kpi('Rasio Sharpe', fmtNum(ps.sharpe, '', 2), cls(ps.sharpe), `${ix.name}: ${fmtNum(bs.sharpe, '', 2)}`),
    kpi(`Beta vs ${ix.name}`, fmtNum(ps.beta, '', 2), '', ps.beta > 1.1 ? 'lebih liar dari indeks' : ps.beta < 0.9 ? 'lebih tenang dari indeks' : 'mirip indeks'),
    kpi(`Korelasi vs ${ix.name}`, fmtNum(ps.corr, '', 2), '', `alpha ${P(ps.alpha)}/thn`),
    kpi('VaR 95% harian', ps.var95 != null ? money(ps.var95 * tv) : '—', '', ps.var95 != null ? `${P0(ps.var95)} dari nilai` : ''),
    kpi('Korelasi antar saham', fmtNum(avgCorr, '', 2), '', divRatio ? `rasio diversifikasi ${fmtNum(divRatio, '', 2)}×` : 'perlu ≥2 saham'),
  ].join('')}</div>`;

  html += `<div class="rk-chart">${curve(pr, B, al.days, ix.name)}</div>`;

  html += `<h3 class="rk-h">Risiko tiap saham</h3><div class="scroll"><table class="tbl rk-tbl"><thead><tr><th>Kode</th><th class="n">Porsi</th><th class="n">Return/thn</th><th class="n">Volatilitas</th><th class="n">Max DD</th><th class="n">Sharpe</th><th class="n">Beta</th><th class="n">Sumbang risiko</th></tr></thead><tbody>${
    per.map(p => `<tr data-s="${esc(p.h.s)}"><td><b>${esc(short(p.h.s))}</b><span class="nm">${esc(G.INFO?.[p.h.s]?.name || p.it.name || '')}</span></td>
      <td class="n">${P0(p.w)}</td><td class="n ${cls(p.st.annRet)}">${P(p.st.annRet)}</td><td class="n">${P0(p.st.vol)}</td><td class="n dn">${P(p.st.maxDD)}</td>
      <td class="n">${fmtNum(p.st.sharpe, '', 2)}</td><td class="n">${fmtNum(p.st.beta, '', 2)}</td>
      <td class="n"><span class="rk-bar"><i style="width:${Math.max(0, Math.min(100, p.rc * 100))}%"></i></span>${P0(p.rc)}${p.rc > p.w * 1.3 && p.rc > 0.15 ? ' <span class="pill sm dn" title="Sumbangan risikonya jauh lebih besar dari porsinya">!</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">"Sumbang risiko" = bagian volatilitas portofolio yang berasal dari saham itu. Saham bertanda <b>!</b> menyumbang risiko jauh lebih besar dari porsi uangnya.</p>`;

  if (n >= 2) {
    const mu = K.shrinkMu(R.map(r => K.mean(r) * 252)), cap = +rk.cap;
    const wMin = K.optimize(mu, S, { kind: 'minvar', cap }), wSh = K.optimize(mu, S, { kind: 'sharpe', rf, cap });
    const sets = [['Sekarang', w], ['Risiko terkecil', wMin], ['Sharpe terbaik', wSh]].map(([name, ww]) => ({ name, w: ww, s: K.portStats(ww, mu, S, rf), dd: K.maxDD(K.portRet(R, ww)).dd }));
    const capTxt = cap < 1 ? `, maks. ${cap * 100}% per saham` : '';
    html += `<h3 class="rk-h">Saran alokasi</h3>
      <p class="muted small">Dua alternatif pembobotan saham yang sama, dihitung dari data ${years} terakhir (tanpa short${capTxt}). <b>Risiko terkecil</b> = volatilitas serendah mungkin. <b>Sharpe terbaik</b> = imbal hasil per unit risiko tertinggi.</p>
      <div class="scroll"><table class="tbl rk-tbl rk-alloc"><thead><tr><th>Kode</th>${sets.map(x => `<th class="n">${x.name}</th>`).join('')}</tr></thead><tbody>${
        per.map((p, i) => `<tr data-s="${esc(p.h.s)}"><td><b>${esc(short(p.h.s))}</b></td>${sets.map((x, k) => `<td class="n">${P0(x.w[i])}${k ? diff(x.w[i] - w[i]) : ''}</td>`).join('')}</tr>`).join('')}
        <tr class="rk-sum"><td>Perkiraan return/thn</td>${sets.map(x => `<td class="n ${cls(x.s.ret)}">${P(x.s.ret)}</td>`).join('')}</tr>
        <tr class="rk-sum"><td>Volatilitas</td>${sets.map(x => `<td class="n">${P0(x.s.vol)}</td>`).join('')}</tr>
        <tr class="rk-sum"><td>Sharpe</td>${sets.map(x => `<td class="n">${fmtNum(x.s.sharpe, '', 2)}</td>`).join('')}</tr>
        <tr class="rk-sum"><td>Max drawdown (uji mundur)</td>${sets.map(x => `<td class="n dn">${P(x.dd)}</td>`).join('')}</tr>
      </tbody></table></div>
      ${Math.max(...mu) <= rf ? `<p class="small">⚠️ Perkiraan return semua saham di bawah bunga bebas risiko, jadi kolom "Sharpe terbaik" kurang bermakna untuk periode ini.</p>` : ''}
      <p class="muted small">Perkiraan return memakai rata-rata historis yang disusutkan 50% ke rata-rata semua saham, karena return masa lalu sangat berisik. Alokasi hanya menimbang ulang saham yang sudah kamu punya. Bunga bebas risiko ${fmtNum(rfPct, '', 2)}%/thn.</p>`;
  } else html += '<p class="muted small">Tambahkan minimal 2 saham untuk melihat korelasi dan saran alokasi.</p>';

  const skip = pf.length - hold.length;
  html += `<p class="muted small">Dihitung dari return harian ${years} terakhir (${al.days.length} hari bursa), bobot sesuai nilai pasar saat ini, dibanding ${ix.name}.${skip ? ` ${skip} saham tidak ikut dihitung (mata uang berbeda atau data kurang).` : ''}</p>${NOTE}`;
  out.innerHTML = html;
}
const diff = d => (Math.abs(d) < 0.005 ? '' : `<span class="nm ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d) * 100, '', 1)}</span>`);

/* grafik nilai portofolio vs indeks (atas) dan drawdown portofolio (bawah) */
function curve(pr, B, days, ixName) {
  const grow = r => { let v = 1; return [1, ...r.map(x => (v *= 1 + x))]; };
  const a = grow(pr), b = grow(B), n = a.length;
  let pk = 1; const dd = a.map(v => { pk = Math.max(pk, v); return v / pk - 1; });
  const W = 720, H1 = 190, H2 = 70, PL = 44, PR = 8, gap = 14;
  const lo = Math.min(...a, ...b), hi = Math.max(...a, ...b), ddLo = Math.min(-0.01, ...dd);
  const X = i => PL + (i / (n - 1)) * (W - PL - PR), Y = v => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H1 - 16), Y2 = v => H1 + gap + (v / ddLo) * H2;
  const path = (arr, f) => arr.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${f(v).toFixed(1)}`).join('');
  const ticks = [1, lo, hi].filter((v, i, s) => s.slice(0, i).every(u => Math.abs(Y(u) - Y(v)) > 14)); // label tidak bertumpuk
  const d0 = days[0], dN = days.at(-1), dt = d => new Date(d * 864e5).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
  return `<svg viewBox="0 0 ${W} ${H1 + gap + H2 + 18}" class="rk-svg" role="img" aria-label="Pertumbuhan portofolio dibanding ${esc(ixName)} dan drawdown">
    ${ticks.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end" class="tl">${fmtPct((v - 1) * 100).replace(/,\d\d%/, '%')}</text>`).join('')}
    <path d="${path(b, Y)}" class="ln-ix"/><path d="${path(a, Y)}" class="ln-pf"/>
    <path d="${path(dd, Y2)}L${X(n - 1)},${H1 + gap}L${X(0)},${H1 + gap}Z" class="ar-dd"/>
    <line x1="${PL}" x2="${W - PR}" y1="${H1 + gap}" y2="${H1 + gap}" class="gl"/>
    <text x="${PL - 6}" y="${H1 + gap + 4}" text-anchor="end" class="tl">0%</text><text x="${PL - 6}" y="${Y2(ddLo) + 4}" text-anchor="end" class="tl">${fmtNum(ddLo * 100, '', 0)}%</text>
    <text x="${PL}" y="${H1 + gap + H2 + 16}" class="tl">${dt(d0)}</text><text x="${W - PR}" y="${H1 + gap + H2 + 16}" text-anchor="end" class="tl">${dt(dN)}</text>
  </svg><div class="rk-leg"><span><i class="pf"></i>Portofolio ${fmtPct((a.at(-1) - 1) * 100)}</span><span><i class="ix"></i>${esc(ixName)} ${fmtPct((b.at(-1) - 1) * 100)}</span><span><i class="dd"></i>Drawdown portofolio</span></div>`;
}

/* ======================= KEKUATAN RELATIF ======================= */
const rs = { src: store.get('rsSrc', 'uni'), sort: 'rating', dir: -1, q: '', data: null, m: null, req: 0 };
$('rsSrc').value = rs.src;
$('rsSrc').addEventListener('change', () => { rs.src = $('rsSrc').value; store.set('rsSrc', rs.src); rs.data = null; loadRS(); });
$('rsQ').addEventListener('input', () => { rs.q = $('rsQ').value.trim().toUpperCase(); renderRS(); });
$('rsTable').addEventListener('click', e => {
  const th = e.target.closest('th[data-k]');
  if (th) { const k = th.dataset.k; rs.dir = rs.sort === k ? -rs.dir : (k === 'symbol' ? 1 : -1); rs.sort = k; return renderRS(); }
  const tr = e.target.closest('tr[data-s]'); if (tr) G.open(tr.dataset.s);
});
$('rsTable').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('th[data-k]')) { e.preventDefault(); e.target.click(); } });

async function loadRS() {
  const m = G.state.market, M = G.mk(), id = ++rs.req;
  if (rs.data && rs.m === m && Date.now() - rs.at < 10 * 60e3) return renderRS();
  const syms = rs.src === 'watch' ? G.state.watch.filter(s => !s.startsWith('^')).slice(0, 40) : M.uni;
  if (!syms.length) { $('rsTable').innerHTML = '<tbody><tr><td class="muted">Watchlist kosong. Tambahkan saham ke watchlist, atau pilih "Semua saham pilihan".</td></tr></tbody>'; return; }
  $('rsTable').innerHTML = '<tbody><tr><td class="muted">Mengambil data harga 1 tahun…</td></tr></tbody>';
  const items = await G.bulk([...syms, M.idx], '1y').catch(() => []);
  if (id !== rs.req || G.state.market !== m) return;
  const ix = items.find(x => x.symbol === M.idx);
  if (!ix) { $('rsTable').innerHTML = '<tbody><tr><td class="muted">Data indeks belum tersedia. Coba lagi nanti.</td></tr></tbody>'; return; }
  rs.data = K.relStrength(items.filter(x => x.symbol !== M.idx && x.c.length > 60), ix); rs.m = m; rs.at = Date.now();
  renderRS();
}
function spark(line) {
  if (!line || line.length < 5) return '';
  const lo = Math.min(...line), hi = Math.max(...line), W = 80, H = 24;
  const d = line.map((v, i) => `${i ? 'L' : 'M'}${(i / (line.length - 1) * W).toFixed(1)},${(H - 2 - (v - lo) / (hi - lo || 1) * (H - 4)).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="rs-sp" aria-hidden="true"><path d="${d}" class="${line.at(-1) >= line[0] ? 'up' : 'dn'}"/></svg>`;
}
function renderRS() {
  if (!rs.data) return;
  const M = G.mk(), cols = [['symbol', 'Kode', ''], ['rating', 'Rating RS', 'n'], ...K.RS_PER.map(([n, t]) => [String(n), `${t} vs indeks`, 'n']), ['trend', 'Garis RS 6 bln', 'n']];
  const val = (r, k) => (k === 'symbol' ? r.symbol : k === 'rating' ? r.rating : k === 'trend' ? r.trend : r.ex[k]);
  const rows = rs.data.rows.filter(r => !rs.q || short(r.symbol).includes(rs.q) || String(G.INFO?.[r.symbol]?.name || r.name || '').toUpperCase().includes(rs.q))
    .sort((a, b) => { const x = val(a, rs.sort), y = val(b, rs.sort); if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * rs.dir; });
  const tone = v => (v == null ? '' : v >= 80 ? 'up' : v <= 30 ? 'dn' : '');
  $('rsTable').innerHTML = `<thead><tr><th class="n">#</th>${cols.map(([k, t, c]) => `<th class="${c}" data-k="${k}" tabindex="0" aria-sort="${rs.sort === k ? (rs.dir > 0 ? 'ascending' : 'descending') : 'none'}">${t}${rs.sort === k ? (rs.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r, i) => `<tr data-s="${esc(r.symbol)}"><td class="n muted">${i + 1}</td><td><b>${esc(short(r.symbol))}</b><span class="nm">${esc(G.INFO?.[r.symbol]?.name || r.name || '')}</span></td>
      <td class="n"><span class="pill ${tone(r.rating)}">${r.rating ?? '—'}</span></td>
      ${K.RS_PER.map(([n]) => `<td class="n ${cls(r.ex[n])}">${P(r.ex[n])}<span class="nm">saham ${P(r.r[n])}</span></td>`).join('')}
      <td class="n">${spark(r.line)}<span class="nm ${cls(r.trend)}">${r.trend == null ? '—' : r.trend > 0 ? 'menguat' : 'melemah'}</span></td></tr>`).join('') || `<tr><td colspan="${cols.length + 1}" class="muted">Tidak ada saham yang cocok.</td></tr>`}
    <tr class="kr-ix"><td></td><td><b>${esc(M.idxName)}</b><span class="nm">acuan</span></td><td></td>${K.RS_PER.map(([n]) => `<td class="n">${P(rs.data.ix[n])}</td>`).join('')}<td></td></tr></tbody>`;
  const top = rs.data.rows.filter(r => r.rating != null).sort((a, b) => b.rating - a.rating).slice(0, 5).map(r => `<b>${esc(short(r.symbol))}</b>`).join(', ');
  $('rsNote').innerHTML = `${top ? `Terkuat saat ini: ${top}. ` : ''}<b>Rating RS</b> (1–99) membandingkan kenaikan harga 12 bulan antar saham dalam daftar ini, dengan kuartal terakhir berbobot 40% dan tiga kuartal sebelumnya masing-masing 20%; 99 = terkuat. Kolom periode = return saham dikurangi return ${esc(M.idxName)}. <b>Garis RS</b> = harga saham dibagi ${esc(M.idxName)}; "menguat" bila di atas rata-rata 50 harinya. Saham dengan RS tinggi cenderung tetap memimpin dalam jangka pendek, tetapi bisa berbalik kapan saja.`;
}

/* ======================= MUSIMAN BULANAN ======================= */
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const ms = { sym: null, req: 0 };
$('msForm').addEventListener('submit', e => { e.preventDefault(); const s = msSym($('msSym').value); if (s) loadMS(s); });
function msSym(v) { let s = G.normSym(v); if (s && G.state.market === 'id' && /^[A-Z]{4}$/.test(s)) s += '.JK'; return s; }
async function loadMS(sym) {
  const id = ++ms.req, out = $('msOut'), M = G.mk();
  ms.sym = sym; $('msSym').value = short(sym);
  out.innerHTML = '<p class="muted">Mengambil data bulanan 10 tahun…</p>';
  const ixSym = G.symMarket && G.symMarket(sym) === 'us' ? '^GSPC' : sym.endsWith('.JK') ? '^JKSE' : M.idx;
  const get = s => G.api(`${G.API}/chart?symbol=${encodeURIComponent(s)}&range=10y&interval=1mo`).catch(() => null);
  const [d, di] = await Promise.all([get(sym), sym === ixSym ? null : get(ixSym)]);
  if (id !== ms.req) return;
  if (!d || !d.candles?.length) { out.innerHTML = `<p class="muted">Data bulanan ${esc(short(sym))} tidak ditemukan.</p>`; return; }
  const s = K.seasonality(d.candles), si = di ? K.seasonality(di.candles) : null;
  const yrs = Object.keys(s.years).map(Number).sort((a, b) => b - a);
  if (!yrs.length) { out.innerHTML = '<p class="muted">Riwayat harga terlalu pendek untuk melihat pola musiman.</p>'; return; }
  const ixName = ixSym === '^JKSE' ? 'IHSG' : 'S&P 500';
  // grafik batang rata-rata return per bulan
  const W = 720, H = 200, PL = 40, mx = Math.max(0.02, ...s.months.map(m => Math.abs(m.avg ?? 0)), ...(si ? si.months.map(m => Math.abs(m.avg ?? 0)) : [])) * 1.15;
  const bw = (W - PL) / 12, Y = v => H / 2 - (v / mx) * (H / 2 - 18), nowM = new Date().getMonth();
  const bars = s.months.map((m, i) => {
    const x = PL + i * bw, v = m.avg ?? 0, y = Math.min(Y(v), H / 2), h = Math.abs(Y(v) - H / 2), iv = si?.months[i].avg;
    return `<g><rect x="${x + bw * 0.18}" y="${y}" width="${bw * 0.64}" height="${Math.max(1, h)}" rx="3" class="${v >= 0 ? 'b-up' : 'b-dn'}${i === nowM ? ' now' : ''}"><title>${BULAN[i]}: rata-rata ${P(m.avg)}, median ${P(m.med)}, naik ${m.n ? Math.round(m.win * 100) : 0}% dari ${m.n} tahun${iv != null ? `; ${ixName} ${P(iv)}` : ''}</title></rect>
      ${iv != null ? `<line x1="${x + bw * 0.12}" x2="${x + bw * 0.88}" y1="${Y(iv)}" y2="${Y(iv)}" class="ix-mark"/>` : ''}
      <text x="${x + bw / 2}" y="${H - 2}" text-anchor="middle" class="tl${i === nowM ? ' cur' : ''}">${BLN[i]}</text>
      <text x="${x + bw / 2}" y="${v >= 0 ? y - 4 : y + h + 12}" text-anchor="middle" class="vl">${m.avg == null ? '' : fmtNum(m.avg * 100, '', 1)}</text></g>`;
  }).join('');
  const valid = s.months.filter(m => m.avg != null), best = valid.slice().sort((a, b) => b.avg - a.avg), next = (nowM + 1) % 12;
  const say = m => `<b>${BULAN[m.m]}</b> (rata-rata ${P(m.avg)}, naik ${Math.round(m.win * 100)}% dari ${m.n} tahun)`;
  const heat = v => (v == null ? 'transparent' : v >= 0 ? `rgba(34,197,94,${Math.min(0.75, 0.1 + Math.abs(v) * 5)})` : `rgba(239,68,68,${Math.min(0.75, 0.1 + Math.abs(v) * 5)})`);
  out.innerHTML = `<p><b>${esc(short(d.symbol))}</b> <span class="muted">${esc(d.name || '')}</span></p>
    <svg viewBox="0 0 ${W} ${H}" class="ms-svg" role="img" aria-label="Rata-rata return per bulan ${esc(short(d.symbol))}"><line x1="${PL}" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="gl"/>
      <text x="${PL - 6}" y="${Y(mx / 1.15) + 4}" text-anchor="end" class="tl">${fmtNum(mx / 1.15 * 100, '', 0)}%</text><text x="${PL - 6}" y="${H / 2 + 4}" text-anchor="end" class="tl">0%</text><text x="${PL - 6}" y="${Y(-mx / 1.15) + 4}" text-anchor="end" class="tl">−${fmtNum(mx / 1.15 * 100, '', 0)}%</text>${bars}</svg>
    <div class="rk-leg"><span><i class="pf"></i>Rata-rata return bulanan ${esc(short(d.symbol))}</span>${si ? `<span><i class="ixm"></i>${ixName}</span>` : ''}</div>
    <p class="small">${best.length ? `Bulan terbaik secara historis: ${say(best[0])}${best[1] ? `, lalu ${say(best[1])}` : ''}. Terlemah: ${say(best.at(-1))}.` : ''}
      ${s.months[next].avg != null ? ` Bulan depan (${BULAN[next]}) rata-rata ${P(s.months[next].avg)}.` : ''}</p>
    <div class="scroll"><table class="tbl ms-tbl"><thead><tr><th>Tahun</th>${BLN.map(b => `<th class="n">${b}</th>`).join('')}</tr></thead><tbody>${
      yrs.map(y => `<tr><td><b>${y}</b></td>${s.years[y].map(v => `<td class="n" style="background:${heat(v)}">${v == null ? '' : fmtNum(v * 100, '', 1)}</td>`).join('')}</tr>`).join('')}
      <tr class="rk-sum"><td>Rata-rata</td>${s.months.map(m => `<td class="n ${cls(m.avg)}">${m.avg == null ? '—' : fmtNum(m.avg * 100, '', 1)}</td>`).join('')}</tr>
      <tr class="rk-sum"><td>Naik</td>${s.months.map(m => `<td class="n">${m.n ? Math.round(m.win * 100) + '%' : '—'}</td>`).join('')}</tr>
    </tbody></table></div>
    <p class="muted small">Return per bulan kalender (dalam %) dari harga penutupan bulanan ${yrs.length} tahun terakhir; bulan berjalan belum dihitung. Tiap bulan hanya punya ±${Math.max(...s.months.map(m => m.n))} data, jadi pola ini mudah berubah dan bisa kebetulan. Harga belum disesuaikan dengan dividen.</p>${NOTE}`;
}

/* ---------- pemuatan ---------- */
G.loaders = G.loaders || {};
const prevPf = G.loaders.portofolio, prevKr = G.loaders.korelasi;
G.loaders.portofolio = () => { prevPf && prevPf(); loadRisk(); };
function loadKr() {
  loadRS();
  const cur = G.state.symbol, ok = G.symMarket?.(cur) === G.state.market && !cur.startsWith('^');
  if (!ms.sym || G.symMarket?.(ms.sym) !== G.state.market) loadMS(ok ? cur : G.mk().uni[0]);
}
// korelasi.js sudah memanggil ulang G.loaders.korelasi saat pasar diganti, jadi cukup dibungkus di sini
G.loaders.korelasi = () => { prevKr && prevKr(); loadKr(); };
if (G.view === 'portofolio') loadRisk();
if (G.view === 'korelasi') loadKr();
}
