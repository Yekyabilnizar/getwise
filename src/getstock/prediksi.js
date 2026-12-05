/* GetStock – menu Prediksi: beberapa metode prediksi harga (statistik deret waktu & analisis teknikal),
   grafik dengan pita ketidakpastian, uji mundur (backtest) akurasi, dan penjelasan sederhana.
   Semua perhitungan di browser memakai harga harian 2 tahun (forecast.js). Bukan saran investasi. */
{
const G = window.GS, F = window.Forecast, LW = window.LightweightCharts;
const { fmtNum, fmtPct, cls, esc, store, api } = G;
const $ = id => document.getElementById(id);

const METHODS = [
  { k: 'ens', g: 'Gabungan', name: 'Gabungan statistik (rata-rata 4 metode)', fn: null,
    how: 'Rata-rata dari Tren linear, Holt, AR(5), dan Monte Carlo. Menggabungkan beberapa model biasanya lebih stabil daripada mengandalkan satu model.' },
  { k: 'linear', g: 'Statistik deret waktu', name: 'Tren linear (regresi log-harga 120 hari)', fn: (d, H) => F.linear(d, H),
    how: 'Menarik garis lurus terbaik melalui harga 120 hari terakhir (skala logaritma), lalu memperpanjangnya. Cocok saat tren jelas, tapi lambat bereaksi ketika tren berbalik.' },
  { k: 'holt', g: 'Statistik deret waktu', name: 'Holt (pemulusan eksponensial dengan tren)', fn: (d, H) => F.holt(d, H),
    how: 'Menghitung level dan kecepatan tren yang diperbarui setiap hari; data terbaru diberi bobot lebih besar. Trennya "diredam" agar tidak terlalu jauh ke depan. Parameter dipilih otomatis dari error terkecil.' },
  { k: 'ar', g: 'Statistik deret waktu', name: 'AR(5) – autoregresi return harian', fn: (d, H) => F.ar(d, H),
    how: 'Model gaya ARIMA: memperkirakan return besok dari 5 return hari sebelumnya (regresi). Biasanya prediksinya cepat kembali ke rata-rata karena return saham sulit ditebak.' },
  { k: 'mc', g: 'Statistik deret waktu', name: 'Simulasi Monte Carlo (2.000 skenario)', fn: (d, H) => F.monteCarlo(d, H, 2000, 252, 12), bt: (d, H) => F.monteCarlo(d, H, 300),
    how: 'Mensimulasikan 2.000 kemungkinan jalur harga memakai rata-rata return dan volatilitas 1 tahun terakhir (gerak Brown geometris). Garis tengah = median, pita = rentang 50% dan 90% skenario.' },
  { k: 'naive', g: 'Statistik deret waktu', name: 'Naif (harga tetap) – pembanding', fn: (d, H) => F.naive(d, H),
    how: 'Menganggap harga tidak berubah. Ini patokan minimum: metode lain baru berguna kalau error-nya lebih kecil dari metode naif.' },
  { k: 'channel', g: 'Analisis teknikal', name: 'Kanal tren (regresi 60 hari ±2σ)', fn: (d, H) => F.channel(d, H),
    how: 'Membentuk kanal dari garis tren 60 hari dengan batas atas/bawah ±1σ dan ±2σ. Harga dekat batas atas sering tertahan, dekat batas bawah sering memantul selama kanal belum jebol.' },
  { k: 'sig', g: 'Analisis teknikal', name: 'Sinyal indikator (MA, RSI, MACD)', fn: (d, H) => F.signals(d, H, window.Ind),
    how: 'Menjumlahkan sinyal MA20/50/200, RSI, dan MACD menjadi skor −100 s.d. +100. Arah proyeksi mengikuti skor, besarnya memakai ATR (rata-rata rentang harian).' },
  { k: 'fib', g: 'Analisis teknikal', name: 'Fibonacci & support/resistance', fn: null,
    how: 'Mencari puncak & dasar 120 hari, lalu menghitung level retracement (23,6%–78,6%), ekstensi (127,2% & 161,8%), dan pivot lokal. Level-level ini sering menjadi target atau area pantulan.' },
];
const HORIZONS = [['5', '1 minggu'], ['10', '2 minggu'], ['20', '1 bulan'], ['60', '3 bulan']];
let st = { sym: null, H: +store.get('pdH', 20), m: store.get('pdM', 'ens'), data: null, res: {}, bt: {} };
let chart = null, series = {}, priceLines = [];

/* ---------- kontrol ---------- */
$('pdH').innerHTML = HORIZONS.map(([v, t]) => `<button type="button" data-h="${v}" aria-pressed="${+v === st.H}">${t}</button>`).join('');
$('pdMethod').innerHTML = [...new Set(METHODS.map(m => m.g))].map(g => `<optgroup label="${g}">${METHODS.filter(m => m.g === g).map(m => `<option value="${m.k}"${m.k === st.m ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>`).join('');
$('pdH').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b) return; st.H = +b.dataset.h; store.set('pdH', st.H); $('pdH').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); compute(); });
$('pdMethod').addEventListener('change', () => { st.m = $('pdMethod').value; store.set('pdM', st.m); render(); });
$('pdForm').addEventListener('submit', e => { e.preventDefault(); const s = G.normSym($('pdSym').value); if (s) loadSym(s); });
$('pdBt').addEventListener('click', e => { const tr = e.target.closest('tr[data-m]'); if (tr) { st.m = tr.dataset.m; $('pdMethod').value = st.m; store.set('pdM', st.m); render(); } });

/* ---------- data ---------- */
async function loadSym(sym) {
  st.sym = sym; $('pdSym').value = sym.replace(/\.JK$/, '');
  $('pdInfo').textContent = 'Memuat harga harian 2 tahun…'; $('pdOut').innerHTML = ''; $('pdBt').innerHTML = '';
  try {
    const d = await api(`/api/getstock/chart?symbol=${encodeURIComponent(sym)}&range=2y&interval=1d`);
    const cs = d.candles.filter(c => c.close != null && c.high != null && c.low != null);
    if (cs.length < 260) throw new Error('Data kurang dari 1 tahun, prediksi tidak bisa dihitung.');
    if (sym !== st.sym) return;
    const off = d.gmtoffset || 0;
    st.data = { sym, name: d.name || sym, cur: d.currency, t: cs.map(c => c.time + off), c: cs.map(c => c.close), h: cs.map(c => c.high), l: cs.map(c => c.low), o: cs.map(c => c.open) };
    compute();
  } catch (e) { $('pdInfo').textContent = 'Gagal memuat data: ' + e.message; }
}
function compute() {
  const d = st.data; if (!d) return;
  const H = st.H, res = {}, bt = {};
  $('pdInfo').textContent = 'Menghitung prediksi & uji mundur…';
  setTimeout(() => { // beri kesempatan browser menampilkan status dulu
    METHODS.forEach(m => { if (m.fn) { try { res[m.k] = m.fn(d, H); } catch { /* lewati */ } } });
    const parts = ['linear', 'holt', 'ar', 'mc'].map(k => res[k]).filter(Boolean);
    if (parts.length) res.ens = F.ensemble(parts);
    res.fib = F.levels(d);
    const ensFn = (s, h) => F.ensemble([F.linear(s, h), F.holt(s, h), F.ar(s, h), F.monteCarlo(s, h, 300)]);
    METHODS.forEach(m => { if (m.k === 'fib') return; const fn = m.k === 'ens' ? ensFn : m.bt || m.fn; try { bt[m.k] = F.backtest(d, H, fn); } catch { bt[m.k] = null; } });
    st.res = res; st.bt = bt;
    render();
  }, 30);
}

/* ---------- grafik ---------- */
function ensureChart() {
  if (chart) return;
  chart = G.regChart(LW.createChart($('cPred'), {
    layout: { background: { color: 'transparent' }, textColor: '#9DB8AF', fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', fontSize: 11, attributionLogo: false },
    grid: { vertLines: { color: 'rgba(157,184,175,.07)' }, horzLines: { color: 'rgba(157,184,175,.07)' } },
    rightPriceScale: { borderColor: '#1b4236' }, timeScale: { borderColor: '#1b4236', rightOffset: 4 }, autoSize: true, localization: { locale: 'id-ID' },
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
    crosshair: { mode: 0 },
  }));
  const ln = (color, w, style, extra) => chart.addLineSeries({ color, lineWidth: w, lineStyle: style, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, ...extra });
  series.candle = chart.addCandlestickSeries({ upColor: '#22c55e', downColor: '#ef4444', borderVisible: false, wickUpColor: '#22c55e', wickDownColor: '#ef4444', priceLineVisible: false });
  series.samples = Array.from({ length: 12 }, () => ln('rgba(167,139,250,.22)', 1, 0));
  series.hi90 = ln('rgba(232,169,12,.45)', 1, 2); series.lo90 = ln('rgba(232,169,12,.45)', 1, 2);
  series.hi50 = ln('rgba(232,169,12,.8)', 1, 1); series.lo50 = ln('rgba(232,169,12,.8)', 1, 1);
  series.mid = ln('#F6C343', 3, 0, { lastValueVisible: true, crosshairMarkerVisible: true, title: 'Prediksi' });
}
// hari bursa berikutnya (lewati Sabtu & Minggu)
function futureTimes(t0, H) {
  const out = []; let t = t0;
  while (out.length < H) { t += 86400; const wd = new Date(t * 1000).getUTCDay(); if (wd !== 0 && wd !== 6) out.push(t); }
  return out;
}
function drawChart(m, r) {
  ensureChart();
  const d = st.data, show = Math.min(d.c.length, Math.max(120, st.H * 4));
  const prec = d.cur === 'IDR' ? 0 : 2, pf = { type: 'price', precision: prec, minMove: prec ? 0.01 : 1 };
  [series.candle, series.mid, series.hi90, series.lo90, series.hi50, series.lo50, ...series.samples].forEach(x => x.applyOptions({ priceFormat: pf }));
  const from = d.c.length - show;
  series.candle.setData(d.t.slice(from).map((t, i) => ({ time: t, open: d.o[from + i], high: d.h[from + i], low: d.l[from + i], close: d.c[from + i] })));
  priceLines.forEach(pl => series.candle.removePriceLine(pl)); priceLines = [];
  const ft = futureTimes(d.t.at(-1), st.H), t0 = d.t.at(-1), p0 = d.c.at(-1);
  const line = arr => [{ time: t0, value: p0 }, ...ft.map((t, i) => ({ time: t, value: arr[i] }))];
  if (r && r.mid) {
    ['mid', 'hi90', 'lo90', 'hi50', 'lo50'].forEach(k => series[k].setData(line(r[k])));
  } else {
    ['mid', 'hi90', 'lo90', 'hi50', 'lo50'].forEach(k => series[k].setData([]));
  }
  series.samples.forEach((s, i) => s.setData(m.k === 'mc' && r.samples && r.samples[i] ? line(r.samples[i]) : []));
  if (m.k === 'fib') {
    const L = st.res.fib;
    L.all.filter(x => x.k !== 'pv').forEach(x => priceLines.push(series.candle.createPriceLine({ price: x.p, color: x.k === 'ext' ? '#a78bfa' : x.k === 'sr' ? '#38bdf8' : 'rgba(232,169,12,.8)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: x.t.replace('Retracement ', 'Fib ').replace('Ekstensi ', 'Ext ') })));
    // garis kosong tak terlihat supaya sumbu waktu tetap menyisakan ruang ke depan
    series.mid.setData(line(new Array(st.H).fill(p0)).map(x => ({ time: x.time })));
  }
  chart.timeScale().fitContent();
}

/* ---------- teks & tabel ---------- */
const fmtP = v => fmtNum(v, st.data.cur);
const chg = (a, b) => { const v = (a / b - 1) * 100; return Math.abs(v) < 0.005 ? 0 : v; };
function render() {
  const d = st.data; if (!d || !st.res) return;
  const m = METHODS.find(x => x.k === st.m) || METHODS[0], r = st.res[m.k], H = st.H, p0 = d.c.at(-1);
  const hz = HORIZONS.find(h => +h[0] === H)?.[1] || H + ' hari';
  $('pdTitle').textContent = `${d.sym.replace(/\.JK$/, '')} · ${d.name}`;
  drawChart(m, r);
  let html = `<h2>${esc(m.name)}</h2><p class="muted">${esc(m.how)}</p>`;
  if (m.k === 'fib') {
    const L = r, row = x => `<tr><td>${esc(x.t)}</td><td class="n">${fmtP(x.p)}</td><td class="n ${cls(x.p - p0)}">${fmtPct((x.p / p0 - 1) * 100)}</td></tr>`;
    html += `<p>Arah ayunan terakhir: <b>${L.up ? 'naik (dasar lalu puncak)' : 'turun (puncak lalu dasar)'}</b>. Puncak ${fmtP(L.hi)}, dasar ${fmtP(L.lo)}, harga sekarang ${fmtP(p0)}.</p>
      <div class="grid2 pd-lv"><div><h3>Resistance / target naik terdekat</h3><table class="tbl">${L.res.map(row).join('') || '<tr><td class="muted">Harga di atas semua level</td></tr>'}</table></div>
      <div><h3>Support / area pantulan terdekat</h3><table class="tbl">${L.sup.map(row).join('') || '<tr><td class="muted">Harga di bawah semua level</td></tr>'}</table></div></div>`;
  } else if (r) {
    const end = r.mid[H - 1], ch = chg(end, p0);
    html += `<div class="pd-kpi">
      <div><span>Harga sekarang</span><b>${fmtP(p0)}</b></div>
      <div><span>Perkiraan ${esc(hz)} lagi</span><b class="${cls(ch)}">${fmtP(end)}</b><small class="${cls(ch)}">${fmtPct(ch)}</small></div>
      <div><span>Rentang 50%</span><b>${fmtP(r.lo50[H - 1])} – ${fmtP(r.hi50[H - 1])}</b></div>
      <div><span>Rentang 90%</span><b>${fmtP(r.lo90[H - 1])} – ${fmtP(r.hi90[H - 1])}</b></div></div>`;
    html += `<p>${narrative(m, r, ch, hz)}</p>`;
    if (m.k === 'sig') html += `<ul class="pd-sig">${r.params.list.map(x => `<li class="${x.s > 0 ? 'up' : x.s < 0 ? 'dn' : ''}">${x.s > 0 ? '▲' : x.s < 0 ? '▼' : '•'} ${esc(x.t)}</li>`).join('')}</ul>`;
  } else html += '<p class="muted">Metode ini belum bisa dihitung untuk saham ini.</p>';
  $('pdOut').innerHTML = html;
  // tabel perbandingan akurasi
  const rows = METHODS.filter(x => x.k !== 'fib').map(x => ({ x, b: st.bt[x.k], r: st.res[x.k] })).filter(o => o.r);
  const naive = st.bt.naive?.mape, best = Math.min(...rows.map(o => o.b?.mape ?? Infinity));
  $('pdBt').innerHTML = `<thead><tr><th>Metode</th><th class="n">Perkiraan ${esc(hz)}</th><th class="n">Error rata² (MAPE)</th><th class="n">Arah benar</th><th class="n">Masuk pita 90%</th></tr></thead><tbody>${
    rows.map(({ x, b, r: rr }) => {
      const end = rr.mid[H - 1], ch = chg(end, p0);
      return `<tr data-m="${x.k}" class="${x.k === m.k ? 'sel' : ''}" tabindex="0"><td>${esc(x.name.replace(/ \(.*\)$/, '').replace(/ – .*$/, ''))}${b && b.mape === best ? ' <span class="pill-best">paling akurat</span>' : ''}</td>
        <td class="n ${cls(ch)}">${fmtP(end)} <small>(${fmtPct(ch)})</small></td>
        <td class="n ${b && naive != null ? (b.mape < naive ? 'up' : b.mape > naive * 1.05 ? 'dn' : '') : ''}">${b ? fmtNum(b.mape, '', 1) + '%' : '—'}</td>
        <td class="n">${b && b.dir != null ? fmtNum(b.dir, '', 0) + '%' : '—'}</td><td class="n">${b ? fmtNum(b.cover, '', 0) + '%' : '—'}</td></tr>`;
    }).join('')}</tbody>`;
  const n = st.bt.naive?.n || 0;
  $('pdBtNote').textContent = `Uji mundur: setiap metode diminta meramal ${H} hari bursa ke depan dari ${n} titik waktu di masa lalu (tiap 5 hari), lalu dibandingkan dengan harga yang benar-benar terjadi. MAPE hijau = lebih akurat dari metode naif. "Arah benar" = berapa persen tebakan naik/turunnya tepat (50% ≈ lempar koin).`;
  $('pdInfo').textContent = `Data harian sampai ${new Date(d.t.at(-1) * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ${d.c.length} hari bursa`;
}
function narrative(m, r, ch, hz) {
  const dir = Math.abs(ch) < 1 ? 'cenderung datar' : ch > 0 ? `cenderung naik sekitar ${fmtPct(ch).replace('+', '')}` : `cenderung turun sekitar ${fmtPct(ch).replace('-', '').replace('−', '')}`;
  let t = `Menurut metode ini, harga ${dir} dalam ${hz} ke depan. Dalam 9 dari 10 skenario, harga diperkirakan berada di rentang 90% di atas; makin lebar rentangnya, makin besar ketidakpastiannya.`;
  if (m.k === 'mc') t += ` Dari 2.000 simulasi, ${fmtNum(r.params.pUp * 100, '', 0)}% berakhir di atas harga sekarang. Volatilitas tahunan yang dipakai ${fmtNum(r.params.sigma * Math.sqrt(252) * 100, '', 0)}%.`;
  if (m.k === 'holt') t += ` Parameter terpilih: α=${r.params.alpha}, β=${r.params.beta}, peredam φ=${r.params.phi}.`;
  if (m.k === 'channel') t += ` Posisi harga sekarang ${fmtNum(r.params.pos, '', 1)}σ dari garis tengah kanal (${r.params.pos > 1.5 ? 'dekat batas atas, rawan tertahan' : r.params.pos < -1.5 ? 'dekat batas bawah, berpeluang memantul' : 'di tengah kanal'}).`;
  if (m.k === 'sig') t += ` Skor sinyal: ${fmtNum(r.params.score * 100, '', 0)} dari ±100 (${r.params.score > 0.3 ? 'condong naik' : r.params.score < -0.3 ? 'condong turun' : 'netral'}). ATR 14 hari: ${fmtP(r.params.atr)}.`;
  if (m.k === 'naive') t = `Metode naif selalu menebak harga tetap ${fmtP(st.data.c.at(-1))}. Pitanya hanya menunjukkan seberapa jauh harga biasanya bergerak dalam ${hz}.`;
  return t;
}

/* ---------- hubungan dengan halaman ---------- */
G.loadPrediksi = () => {
  const sym = G.state.symbol;
  if (!st.data || st.sym !== sym) loadSym(sym); else render();
};
if (G.view === 'prediksi') G.loadPrediksi();
}
