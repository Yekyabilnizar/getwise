/* GetStock – menu Valuasi & keuangan: harga wajar (Graham, DCF, PER/PBV historis), tren laporan keuangan
   5 tahun (pendapatan, laba, ROE, DER, margin), dan Piotroski F-score.
   Data dari /api/getstock/financials (worker/valuasi.js), rumus di valuasi-calc.js. Bukan rekomendasi. */
{
const G = window.GS, V = window.Valuasi;
const { fmtNum, esc, store, api } = G;
const $ = id => document.getElementById(id);
const cache = {};
let st = { sym: null, d: null, rows: null, mult: null, dcf: store.get('vlDcf', null), loading: null };

/* ---------- format ---------- */
const big = v => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v), f = (x, u) => (x).toLocaleString('id-ID', { maximumFractionDigits: Math.abs(x) >= 100 ? 0 : 1 }) + ' ' + u;
  return a >= 1e12 ? f(v / 1e12, 'T') : a >= 1e9 ? f(v / 1e9, 'M') : a >= 1e6 ? f(v / 1e6, 'jt') : fmtNum(v, '', 0);
};
const pc = (v, d = 1) => (v == null || !isFinite(v) ? '—' : (v * 100).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%');
const x2 = v => (v == null || !isFinite(v) ? '—' : v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '×');
const px = v => fmtNum(v, st.d ? st.d.priceCurrency : '');
const isFin = d => /financial/i.test(d.sector) || /bank|insurance|asuransi|credit|capital markets/i.test(d.industry);

/* ---------- kontrol ---------- */
$('vlForm').addEventListener('submit', e => { e.preventDefault(); const s = G.normSym($('vlSym').value); if (s) load(s); });
$('vlDcfIn').addEventListener('input', () => { readDcf(); renderDcf(); renderSummary(); });
$('vlDcfIn').addEventListener('change', e => { if (e.target.id === 'vlBasis') { readDcf(); renderDcf(); renderSummary(); } });
$('vlReset').addEventListener('click', () => { st.dcf = null; store.set('vlDcf', null); fillDcf(); renderDcf(); renderSummary(); });

// tooltip bersama untuk semua grafik di menu ini (elemen ber-atribut data-tip)
const tip = document.createElement('div'); tip.className = 'vl-tip'; tip.hidden = true; document.body.appendChild(tip);
$('v-valuasi').addEventListener('pointermove', e => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.hidden = true; return; }
  tip.innerHTML = t.dataset.tip; tip.hidden = false;
  const w = tip.offsetWidth, x = Math.min(window.innerWidth - w - 8, e.clientX + 14);
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = (e.clientY - tip.offsetHeight - 12) + 'px';
});
$('v-valuasi').addEventListener('pointerleave', () => { tip.hidden = true; });

async function load(sym) {
  if (!sym) return;
  if (/^\^/.test(sym) || /=X$|-USD$/.test(sym)) { st.sym = sym; st.d = null; showMsg(`${esc(sym)} adalah indeks/valas/kripto yang tidak punya laporan keuangan. Masukkan kode saham, mis. BBCA atau AAPL.`); return; }
  st.sym = sym; $('vlSym').value = G.short(sym);
  if (cache[sym]) return setData(cache[sym]);
  st.loading = sym; showMsg(`Mengambil laporan keuangan ${esc(G.short(sym))}…`);
  try {
    const d = await api(`${G.API}/financials?symbol=${encodeURIComponent(sym)}`);
    cache[sym] = d;
    if (st.sym === sym) setData(d);
  } catch (e) {
    if (st.sym === sym) showMsg(`Gagal memuat laporan keuangan ${esc(G.short(sym))}: ${esc(e.message)}`);
  } finally { if (st.loading === sym) st.loading = null; }
}
function showMsg(html) {
  $('vlBody').hidden = true; $('vlMsg').hidden = false; $('vlMsg').innerHTML = html;
}
function setData(d) {
  st.d = d; st.rows = V.annual(d); st.mult = V.multiples(d.prices, st.rows);
  $('vlMsg').hidden = true; $('vlBody').hidden = false;
  fillDcf(); render();
}

/* ---------- ringkasan ---------- */
function latest() { return st.rows.filter(r => r.eps != null || r.bvps != null).at(-1) || st.rows.at(-1); }
function values() {
  const d = st.d, L = latest(), m = st.mult, out = [];
  out.push({ k: 'graham', name: 'Graham number', v: V.graham(L.eps, L.bvps), why: 'EPS atau ekuitas negatif' });
  const dc = dcfResult();
  out.push({ k: 'dcf', name: 'DCF (arus kas terdiskonto)', v: dc ? dc.value : null, why: 'arus kas dasar negatif atau asumsi tidak valid' });
  out.push({ k: 'pe', name: 'PER historis (median)', v: m.pe && L.eps > 0 ? m.pe.median * L.eps : null, why: 'riwayat PER belum cukup atau laba negatif' });
  out.push({ k: 'pbv', name: 'PBV historis (median)', v: m.pbv && L.bvps > 0 ? m.pbv.median * L.bvps : null, why: 'riwayat PBV belum cukup' });
  return out;
}
function render() {
  const d = st.d, L = latest();
  $('vlTitle').textContent = `${G.short(d.symbol)} · ${d.name}`;
  const cc = d.currency && d.currency !== d.priceCurrency;
  $('vlNote').innerHTML = `Laporan tahunan ${esc(st.rows[0].year)}–${esc(L.year)} · harga ${px(d.price)} · angka laporan dalam ${esc(d.currency || '—')}${cc ? (d.fx ? `, per saham dikonversi ke ${esc(d.priceCurrency)} dengan kurs ${fmtNum(d.fx, '', d.fx > 100 ? 0 : 4)}` : ', <b>kurs tidak tersedia, nilai per saham belum dikonversi</b>') : ''}${isFin(d) ? ' · <b>sektor keuangan</b>: PBV & Graham lebih relevan dari DCF' : ''}`;
  renderSummary(); renderGraham(); renderMult(); renderDcf(); renderTrend(); renderPio();
}
function renderSummary() {
  if (!st.d) return;
  const d = st.d, vs = values(), vd = V.verdict(vs.map(v => v.v), d.price);
  const all = vs.map(v => v.v).filter(v => v > 0).concat(d.price || []);
  const mx = Math.max(...all) * 1.12 || 1;
  const pos = v => Math.max(0, Math.min(100, (v / mx) * 100));
  $('vlSum').innerHTML = `
    <div class="vl-verdict">
      <div><span class="muted small">Harga sekarang</span><b>${px(d.price)}</b></div>
      <div><span class="muted small">Nilai wajar (median metode)</span><b>${vd ? px(vd.fair) : '—'}</b></div>
      <div><span class="muted small">Margin of safety</span><b class="${vd ? vd.tone : ''}">${vd ? pc(vd.mos) : '—'}</b></div>
      <div class="vl-badge ${vd ? vd.tone : ''}">${vd ? esc(vd.label) : 'Data belum cukup'}</div>
    </div>
    <div class="vl-ff" role="img" aria-label="Perbandingan nilai wajar tiap metode dengan harga sekarang">
      ${vs.map(v => `<div class="vl-ff-row"><span class="vl-ff-n">${esc(v.name)}</span><div class="vl-ff-track">${v.v > 0
        ? `<div class="vl-ff-bar ${d.price && v.v >= d.price ? 'hi' : 'lo'}" style="width:${pos(v.v)}%" data-tip="<b>${esc(v.name)}</b><br>${px(v.v)} · ${d.price ? (v.v >= d.price ? 'harga ' + pc(1 - d.price / v.v) + ' di bawahnya' : 'harga ' + pc(d.price / v.v - 1) + ' di atasnya') : ''}"></div><span class="vl-ff-v">${px(v.v)}</span>`
        : `<span class="muted small vl-ff-na">Tidak bisa dihitung: ${esc(v.why)}</span>`}</div></div>`).join('')}
      ${d.price ? `<div class="vl-ff-px" style="left:calc(var(--ffn) + (100% - var(--ffn)) * ${pos(d.price) / 100})"><span>Harga ${px(d.price)}</span></div>` : ''}
    </div>
    <p class="muted small">Batang hijau: nilai wajar di atas harga (terlihat murah menurut metode itu). Merah: di bawah harga. Selisih ±15% dari median dianggap wajar.</p>`;
}

/* ---------- Graham ---------- */
function renderGraham() {
  const L = latest(), g = V.graham(L.eps, L.bvps), p = st.d.price;
  $('vlGraham').innerHTML = `<h2>Graham number</h2>
    <p class="vl-big">${g ? px(g) : '—'}${g && p ? ` <span class="small ${g >= p ? 'up' : 'dn'}">${g >= p ? 'harga ' + pc(1 - p / g) + ' di bawahnya' : 'harga ' + pc(p / g - 1) + ' di atasnya'}</span>` : ''}</p>
    <table class="vl-kv"><tr><th>EPS ${esc(L.year)}</th><td>${fmtNum(L.eps, st.d.priceCurrency)}</td></tr><tr><th>Nilai buku per saham</th><td>${fmtNum(L.bvps, st.d.priceCurrency)}</td></tr><tr><th>Rumus</th><td>√(22,5 × EPS × BVPS)</td></tr></table>
    <p class="muted small">Benjamin Graham: saham defensif sebaiknya dibeli di PER ≤ 15 dan PBV ≤ 1,5 (15 × 1,5 = 22,5). Cocok untuk perusahaan stabil yang untung; kurang pas untuk saham bertumbuh cepat.${g ? '' : ' <b>Tidak bisa dihitung karena laba atau ekuitas negatif.</b>'}</p>`;
}

/* ---------- PER / PBV historis ---------- */
function renderMult() {
  const m = st.mult, L = latest(), p = st.d.price;
  const peNow = L.eps > 0 && p ? p / L.eps : null, pbvNow = L.bvps > 0 && p ? p / L.bvps : null;
  const box = (k, label, now, ttm) => {
    const s = m[k];
    if (!s) return `<div class="vl-mult"><h3>${label}</h3><p class="muted small">Riwayat belum cukup (butuh minimal 6 bulan data dengan ${k === 'pe' ? 'laba positif' : 'ekuitas positif'}).</p></div>`;
    const pctl = V.percentile(now, m.series.map(x => x[k]));
    return `<div class="vl-mult"><h3>${label}</h3>
      <div class="vl-mrow"><span>Sekarang <b>${x2(now)}</b>${ttm ? `<span class="muted small"> (TTM Yahoo ${x2(ttm)})</span>` : ''}</span><span>Median <b>${x2(s.median)}</b></span><span>Rentang <b>${x2(s.min)} – ${x2(s.max)}</b></span></div>
      ${lineChart(m.series, k, s, now)}
      <p class="small">${pctl == null ? '' : `Lebih tinggi dari <b>${fmtNum(pctl, '', 0)}%</b> riwayat ${G.short(st.d.symbol)} sejak ${new Date(m.series[0].t * 1000).getFullYear()} → ${pctl < 25 ? '<span class="up">murah dibanding biasanya</span>' : pctl > 75 ? '<span class="dn">mahal dibanding biasanya</span>' : 'di kisaran biasanya'}.`}</p></div>`;
  };
  const t = st.d.ttm || {};
  $('vlMult').innerHTML = `<h2>PER &amp; PBV dibanding riwayatnya</h2>
    <p class="muted small">Harga akhir bulan dibagi EPS/nilai buku dari laporan tahunan terakhir yang sudah terbit (±3 bulan setelah tutup buku). Pita = 50% nilai tengah riwayat.</p>
    <div class="vl-mgrid">${box('pe', 'PER (harga / laba per saham)', peNow, t.pe)}${box('pbv', 'PBV (harga / nilai buku per saham)', pbvNow, t.pbv)}</div>`;
}
function lineChart(series, k, s, now) {
  const pts = series.filter(x => x[k] != null);
  if (pts.length < 2) return '';
  const W = 320, H = 120, L = 34, R = 8, T = 8, B = 18;
  const vals = pts.map(x => x[k]).concat(now ?? []), lo = Math.min(...vals) * 0.95, hi = Math.max(...vals) * 1.05;
  const t0 = pts[0].t, t1 = pts.at(-1).t;
  const X = t => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p[k]).toFixed(1)}`).join('');
  const ticks = [lo, (lo + hi) / 2, hi];
  const yrs = [...new Set(pts.map(p => new Date(p.t * 1000).getFullYear()))].filter((y, i, a) => a.length < 7 || i % 2 === 0);
  const step = (W - L - R) / pts.length;
  return `<svg class="vl-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Riwayat ${k === 'pe' ? 'PER' : 'PBV'}">
    ${ticks.map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${v.toFixed(v < 10 ? 1 : 0)}</text>`).join('')}
    ${yrs.map(y => { const t = Date.UTC(y, 0, 1) / 1000; return t >= t0 && t <= t1 ? `<text class="ax" x="${X(t)}" y="${H - 4}" text-anchor="middle">${y}</text>` : ''; }).join('')}
    <rect class="band" x="${L}" width="${W - L - R}" y="${Y(s.p75)}" height="${Math.max(0, Y(s.p25) - Y(s.p75))}"/>
    <line class="med" x1="${L}" x2="${W - R}" y1="${Y(s.median)}" y2="${Y(s.median)}"/>
    <path class="ln" d="${path}"/>
    ${now != null ? `<circle class="now" cx="${X(t1)}" cy="${Y(now)}" r="4"/>` : ''}
    ${pts.map(p => `<rect class="hit" x="${(X(p.t) - step / 2).toFixed(1)}" y="${T}" width="${step.toFixed(1)}" height="${H - T - B}" data-tip="${new Date(p.t * 1000).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })}<br><b>${k === 'pe' ? 'PER' : 'PBV'} ${x2(p[k])}</b> · harga ${px(p.price)}"/>`).join('')}
  </svg>`;
}

/* ---------- DCF ---------- */
function defaults() { return V.dcfDefaults(st.rows, G.symMarket(st.d.symbol) || G.state.market, isFin(st.d)); }
function fillDcf() {
  if (!st.d) return;
  const df = defaults(), u = st.dcf && st.dcf.sym === st.d.symbol ? st.dcf : null;
  $('vlBasis').value = u ? u.basis : df.basis; $('vlG').value = u ? u.g : df.g; $('vlGT').value = u ? u.gT : df.gT; $('vlR').value = u ? u.r : df.r;
  $('vlBasis').querySelector('[value=fcf]').disabled = !(df.fcfAvg > 0);
}
function readDcf() {
  if (!st.d) return;
  st.dcf = { sym: st.d.symbol, basis: $('vlBasis').value, g: +$('vlG').value, gT: +$('vlGT').value, r: +$('vlR').value };
  store.set('vlDcf', st.dcf);
}
function dcfInput() {
  const df = defaults(), L = latest();
  const basis = $('vlBasis').value, base = basis === 'fcf' ? df.fcfAvg : L.eps;
  return { base, basis, g: +$('vlG').value / 100, gT: +$('vlGT').value / 100, r: +$('vlR').value / 100 };
}
function dcfResult() { return st.d ? V.dcf(dcfInput()) : null; }
function renderDcf() {
  if (!st.d) return;
  const i = dcfInput(), r = V.dcf(i), p = st.d.price;
  let msg = '';
  if (!(i.base > 0)) msg = `Arus kas dasar (${i.basis === 'fcf' ? 'FCF' : 'EPS'}) negatif atau kosong, DCF tidak bisa dihitung.`;
  else if (i.r <= i.gT) msg = 'Tingkat diskonto harus lebih besar dari pertumbuhan terminal.';
  $('vlDcfOut').innerHTML = r ? `
    <p class="vl-big">${px(r.value)}${p ? ` <span class="small ${r.value >= p ? 'up' : 'dn'}">${r.value >= p ? 'harga ' + pc(1 - p / r.value) + ' di bawahnya' : 'harga ' + pc(p / r.value - 1) + ' di atasnya'}</span>` : ''}</p>
    <table class="vl-kv"><tr><th>Arus kas dasar per saham</th><td>${fmtNum(i.base, st.d.priceCurrency)}</td></tr>
    <tr><th>Nilai kini arus kas 10 tahun</th><td>${px(r.pvFlows)}</td></tr><tr><th>Nilai kini nilai terminal</th><td>${px(r.pvTerminal)} (${pc(r.terminalShare, 0)})</td></tr></table>
    ${r.terminalShare > 0.75 ? '<p class="small dn">Lebih dari 75% nilai berasal dari nilai terminal, jadi hasil sangat sensitif terhadap asumsi.</p>' : ''}`
    : `<p class="muted">${esc(msg)}</p>`;
}

/* ---------- tren laporan keuangan ---------- */
const METRICS = [
  { k: 'revenue', t: 'Pendapatan', f: big, money: true },
  { k: 'netIncome', t: 'Laba bersih', f: big, money: true },
  { k: 'roe', t: 'ROE', f: v => pc(v) },
  { k: 'der', t: 'DER (utang / ekuitas)', f: x2 },
  { k: 'npm', t: 'Margin laba bersih', f: v => pc(v) },
  { k: 'opm', t: 'Margin operasi', f: v => pc(v) },
  { k: 'gpm', t: 'Margin laba kotor', f: v => pc(v) },
  { k: 'fcf', t: 'Arus kas bebas (FCF)', f: big, money: true },
];
function renderTrend() {
  const rows = st.rows, ms = METRICS.filter(m => rows.some(r => r[m.k] != null));
  const cg = k => V.cagr(rows.map(r => r[k]));
  $('vlCagr').innerHTML = [['Pendapatan', cg('revenue')], ['Laba bersih', cg('netIncome')], ['Nilai buku', cg('equity')]]
    .map(([t, v]) => `<span>CAGR ${t} <b class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${pc(v)}</b></span>`).join('') + `<span class="muted">dalam ${esc(st.d.currency || '')}, ${rows.length} tahun buku</span>`;
  $('vlTrend').innerHTML = ms.map(m => `<figure class="vl-mini"><figcaption>${esc(m.t)}${m.money ? ` <span class="muted">(${esc(st.d.currency)})</span>` : ''}<b>${m.f(rows.at(-1)[m.k])}</b></figcaption>${bars(rows, m)}</figure>`).join('');
  $('vlTbl').innerHTML = `<thead><tr><th>Tahun buku</th>${rows.map(r => `<th class="n">${esc(r.date.slice(0, 7))}</th>`).join('')}</tr></thead><tbody>${
    ms.concat([{ k: 'revGrowth', t: 'Pertumbuhan pendapatan', f: v => pc(v) }, { k: 'niGrowth', t: 'Pertumbuhan laba', f: v => pc(v) }, { k: 'eps', t: `EPS (${st.d.priceCurrency})`, f: v => fmtNum(v, st.d.priceCurrency) }, { k: 'bvps', t: `Nilai buku per saham (${st.d.priceCurrency})`, f: v => fmtNum(v, st.d.priceCurrency) }])
      .map(m => `<tr><th>${esc(m.t)}</th>${rows.map(r => `<td class="n">${m.f(r[m.k])}</td>`).join('')}</tr>`).join('')}</tbody>`;
}
function bars(rows, m) {
  const W = 240, H = 110, T = 16, B = 18, pad = 6;
  const vs = rows.map(r => r[m.k]), fin = vs.filter(v => v != null && isFinite(v));
  const hi = Math.max(0, ...fin), lo = Math.min(0, ...fin), span = hi - lo || 1;
  const Y = v => T + ((hi - v) / span) * (H - T - B), y0 = Y(0);
  const bw = (W - pad * 2) / rows.length, w = Math.max(6, Math.min(34, bw - 8));
  return `<svg viewBox="0 0 ${W} ${H}" class="vl-bars" role="img" aria-label="${esc(m.t)} per tahun">
    <line class="base" x1="${pad}" x2="${W - pad}" y1="${y0}" y2="${y0}"/>
    ${rows.map((r, i) => {
      const v = r[m.k], cx = pad + bw * i + bw / 2;
      const lab = `<text class="ax" x="${cx}" y="${H - 4}" text-anchor="middle">${r.year}</text>`;
      if (v == null || !isFinite(v)) return lab + `<text class="ax" x="${cx}" y="${y0 - 4}" text-anchor="middle">—</text>`;
      const y = Math.min(Y(v), y0), h = Math.max(1.5, Math.abs(Y(v) - y0));
      const tipTxt = `<b>${esc(m.t)} ${r.year}</b><br>${m.f(v)}${m.money ? ' ' + esc(st.d.currency) : ''}`;
      return `<g data-tip="${esc(tipTxt)}"><rect class="hit" x="${cx - bw / 2}" y="0" width="${bw}" height="${H}"/><path class="${v < 0 ? 'neg' : 'pos'}" d="${barPath(cx - w / 2, y, w, h, v < 0)}"/></g>${lab}`;
    }).join('')}
  </svg>`;
}
// batang dengan ujung data membulat 4px, menempel di garis nol
function barPath(x, y, w, h, down) {
  const r = Math.min(4, w / 2, h);
  return down
    ? `M${x},${y}h${w}v${h - r}q0,${r} ${-r},${r}h${-(w - 2 * r)}q${-r},0 ${-r},${-r}z`
    : `M${x},${y + h}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`;
}

/* ---------- Piotroski ---------- */
function renderPio() {
  const p = V.piotroski(st.d.years);
  if (!p) { $('vlPio').innerHTML = '<h2>Piotroski F-score</h2><p class="muted">Butuh minimal dua laporan tahunan.</p>'; return; }
  const lv = { kuat: ['Kuat', 'up'], sedang: ['Sedang', ''], lemah: ['Lemah', 'dn'] }[p.level] || ['Data kurang', ''];
  let g0 = '';
  $('vlPio').innerHTML = `<h2>Piotroski F-score <span class="muted small">tahun buku ${esc(p.year.slice(0, 4))} vs ${esc(p.prevYear.slice(0, 4))}</span></h2>
    <div class="vl-pio-head"><div class="vl-score ${lv[1]}"><b>${p.score}</b><span>/ ${p.available}</span></div>
      <div><b class="${lv[1]}">${lv[0]}</b><p class="muted small">${p.available < 9 ? `${9 - p.available} dari 9 kriteria tidak bisa dinilai karena datanya tidak ada (umum untuk bank/asuransi). ` : ''}Skor 8–9 = fundamental membaik kuat, 0–3 = melemah. Skor ini mengukur <b>arah perubahan</b> kondisi keuangan, bukan murah/mahalnya saham.</p></div></div>
    <ul class="vl-pio">${p.criteria.map(c => { const h = c.g !== g0 ? `<li class="vl-pio-g">${esc(c.g)}</li>` : ''; g0 = c.g;
      return h + `<li><span class="vl-ck ${c.ok == null ? 'na' : c.ok ? 'ok' : 'no'}" aria-label="${c.ok == null ? 'tidak ada data' : c.ok ? 'lolos' : 'tidak lolos'}">${c.ok == null ? '–' : c.ok ? '✓' : '✗'}</span><span>${esc(c.label)}</span><span class="muted small">${esc(c.detail)}</span></li>`; }).join('')}</ul>`;
}

/* ---------- hubungan dengan halaman ---------- */
G.loaders = G.loaders || {};
G.loaders.valuasi = () => { const s = G.state.symbol; if (s !== st.sym || (!st.d && !st.loading)) load(s); };
if (G.view === 'valuasi') G.loaders.valuasi();
}
