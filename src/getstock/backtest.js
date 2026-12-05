/* GetStock – menu Backtest: uji aturan beli/jual (golden cross, RSI, MACD, Bollinger, breakout) pada data historis,
   bandingkan dengan beli-dan-tahan, lihat drawdown, win rate, dan daftar transaksi. Mesin hitung ada di strategi.js. */
{
const G = window.GS, S = window.Strat, LW = window.LightweightCharts;
const { fmtNum, fmtPct, cls, esc, store, api } = G;
const $ = id => document.getElementById(id);
const PERIODS = [['1y', '1 tahun'], ['2y', '2 tahun'], ['5y', '5 tahun'], ['10y', '10 tahun']];
let st = { sym: null, strat: store.get('btS', 'ma'), period: store.get('btP', '5y'), params: store.get('btPar', {}), stop: store.get('btStop', ''), take: store.get('btTake', ''), data: null };
let cPx = null, cEq = null, sPx, sEq, sBh, req = 0;

$('btStrat').innerHTML = Object.entries(S.STRATS).map(([k, v]) => `<option value="${k}"${k === st.strat ? ' selected' : ''}>${esc(v.name)}</option>`).join('');
$('btPeriod').innerHTML = PERIODS.map(([v, t]) => `<button type="button" data-p="${v}" aria-pressed="${v === st.period}">${t}</button>`).join('');
$('btStop').value = st.stop; $('btTake').value = st.take;
function params() { return { ...S.defaults(st.strat), ...(st.params[st.strat] || {}) }; }
function renderParams() {
  const p = params();
  $('btParams').innerHTML = S.STRATS[st.strat].params.map(([id, label]) => `<label>${esc(label)}<input type="number" step="any" min="0" data-k="${id}" value="${p[id]}"></label>`).join('');
  $('btDesc').textContent = S.STRATS[st.strat].desc(p);
}
renderParams();
$('btStrat').addEventListener('change', () => { st.strat = $('btStrat').value; store.set('btS', st.strat); renderParams(); compute(); });
$('btParams').addEventListener('change', e => {
  const k = e.target.dataset.k; if (!k) return;
  const v = parseFloat(e.target.value); if (!(v > 0)) { renderParams(); return; }
  st.params[st.strat] = { ...params(), [k]: v }; store.set('btPar', st.params); renderParams(); compute();
});
['btStop', 'btTake'].forEach(id => $(id).addEventListener('change', () => { st[id === 'btStop' ? 'stop' : 'take'] = $(id).value; store.set(id, $(id).value); compute(); }));
$('btPeriod').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; st.period = b.dataset.p; store.set('btP', st.period); $('btPeriod').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); loadSym(st.sym); });
$('btForm').addEventListener('submit', e => { e.preventDefault(); let s = G.normSym($('btSym').value); if (s && G.state.market === 'id' && /^[A-Z]{4}$/.test(s)) s += '.JK'; if (s) loadSym(s); });
$('btReset').addEventListener('click', () => { delete st.params[st.strat]; store.set('btPar', st.params); renderParams(); compute(); });

function charts() {
  if (cPx) return;
  const base = { layout: { background: { color: 'transparent' }, fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', attributionLogo: false }, autoSize: true,
    rightPriceScale: { minimumWidth: 64 }, timeScale: { rightOffset: 2 }, localization: { locale: 'id-ID' }, crosshair: { mode: 0 },
    handleScroll: { mouseWheel: false, pressedMouseMove: true }, handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true } };
  cPx = G.regChart(LW.createChart($('cBtPx'), base));
  sPx = cPx.addCandlestickSeries({ upColor: '#22c55e', downColor: '#ef4444', borderVisible: false, wickUpColor: '#22c55e', wickDownColor: '#ef4444' });
  cEq = G.regChart(LW.createChart($('cBtEq'), base));
  sEq = cEq.addLineSeries({ color: '#E8A90C', lineWidth: 2, priceLineVisible: false, title: 'Strategi' });
  sBh = cEq.addLineSeries({ color: '#3b82f6', lineWidth: 1.5, priceLineVisible: false, title: 'Beli & tahan' });
  const sync = (a, b) => a.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && !sync.busy) { sync.busy = 1; b.timeScale().setVisibleLogicalRange(r); sync.busy = 0; } });
  sync(cPx, cEq); sync(cEq, cPx);
}

async function loadSym(sym) {
  sym = sym || st.sym || (G.state.market === 'us' ? 'AAPL' : 'BBCA.JK');
  st.sym = sym; $('btSym').value = sym.replace(/\.JK$/, '');
  const id = ++req; $('btTitle').textContent = 'Memuat ' + sym.replace(/\.JK$/, '') + '…';
  try {
    const d = await api(`/api/getstock/chart?symbol=${encodeURIComponent(sym)}&range=${st.period}&interval=1d`);
    if (id !== req) return;
    const off = d.gmtoffset || 0, seen = new Map();
    d.candles.forEach(k => seen.set(k.time + off, { ...k, time: k.time + off }));
    st.data = { ...d, candles: [...seen.values()].sort((a, b) => a.time - b.time) };
    compute();
  } catch (e) { if (id === req) { $('btTitle').textContent = 'Gagal memuat ' + sym + ': ' + e.message; $('btKpi').innerHTML = ''; } }
}

function compute() {
  const d = st.data; if (!d) return;
  charts();
  const cs = d.candles, idr = d.currency === 'IDR', cur = d.currency;
  const fee = idr ? { feeBuy: 0.0015, feeSell: 0.0025 } : { feeBuy: 0, feeSell: 0 };
  const o = { ...fee, stop: parseFloat(st.stop) || 0, take: parseFloat(st.take) || 0, capital: 1e8 };
  $('btTitle').textContent = `${d.symbol.replace(/\.JK$/, '')} · ${d.name}`;
  if (cs.length < 60) { $('btKpi').innerHTML = '<p class="muted">Data historis terlalu sedikit untuk backtest.</p>'; return; }
  const want = S.signals(st.strat, cs, params()), r = S.run(cs, want, o), bh = S.buyHold(cs, o), s = r.stats, b = bh.stats;
  $('btInfo').textContent = `${cs.length} hari bursa · ${new Date(cs[0].time * 1000).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })} – ${new Date(cs.at(-1).time * 1000).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })} · biaya ${idr ? 'beli 0,15% & jual 0,25%' : '0% (broker AS umumnya tanpa komisi)'}`;
  const diff = s.totalRet - b.totalRet, n1 = v => (v == null ? '—' : fmtNum(v, '', 1));
  const kpi = [
    ['Hasil strategi', fmtPct(s.totalRet), cls(s.totalRet), `CAGR ${fmtPct(s.cagr)} per tahun`],
    ['Beli & tahan', fmtPct(b.totalRet), cls(b.totalRet), `CAGR ${fmtPct(b.cagr)} per tahun`],
    ['Selisih vs beli & tahan', fmtPct(diff), cls(diff), diff >= 0 ? 'strategi lebih baik' : 'beli & tahan lebih baik'],
    ['Drawdown maksimum', fmtPct(s.maxDD), 'dn', `beli & tahan ${fmtPct(b.maxDD)}`],
    ['Win rate', s.winRate == null ? '—' : n1(s.winRate) + '%', '', `${s.trades} transaksi`],
    ['Rata-rata per transaksi', s.avgTrade == null ? '—' : fmtPct(s.avgTrade), cls(s.avgTrade), s.trades ? `terbaik ${fmtPct(s.best)}, terburuk ${fmtPct(s.worst)}` : ''],
    ['Rasio Sharpe', s.sharpe == null ? '—' : fmtNum(s.sharpe, '', 2), '', `beli & tahan ${b.sharpe == null ? '—' : fmtNum(b.sharpe, '', 2)}`],
    ['Waktu di pasar', n1(s.exposure) + '%', '', 'sisanya memegang kas'],
  ];
  $('btKpi').innerHTML = kpi.map(([k, v, c, sub]) => `<div class="card kpi"><span class="muted small">${k}</span><b class="${c}">${v}</b><span class="muted small">${sub}</span></div>`).join('');
  // grafik harga + tanda beli/jual
  const prec = idr ? 0 : 2;
  sPx.applyOptions({ priceFormat: { type: 'price', precision: prec, minMove: prec ? 0.01 : 1 } });
  sPx.setData(cs.map(k => ({ time: k.time, open: k.open, high: k.high, low: k.low, close: k.close })));
  const all = r.trades.concat(r.open ? [r.open] : []), mk = [];
  all.forEach(t => {
    mk.push({ time: t.entryTime, position: 'belowBar', color: '#22c55e', shape: 'arrowUp', text: 'B' });
    if (t.exitTime) mk.push({ time: t.exitTime, position: 'aboveBar', color: t.ret >= 0 ? '#E8A90C' : '#ef4444', shape: 'arrowDown', text: t.why === 'sinyal' ? 'S' : t.why === 'stop loss' ? 'SL' : 'TP' });
  });
  sPx.setMarkers(mk.sort((a, b) => a.time - b.time));
  const pts = eq => eq.map((v, i) => ({ time: cs[i].time, value: (v / o.capital - 1) * 100 }));
  const pf = { type: 'custom', formatter: v => fmtNum(v, '', 1) + '%' };
  sEq.applyOptions({ priceFormat: pf }); sBh.applyOptions({ priceFormat: pf });
  sEq.setData(pts(r.equity)); sBh.setData(pts(bh.equity));
  cPx.timeScale().fitContent(); cEq.timeScale().fitContent();
  // tabel transaksi
  const dt = t => (t ? new Date(t * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' }) : '—');
  $('btTrades').innerHTML = all.length ? `<thead><tr><th>#</th><th>Beli</th><th class="n">Harga beli</th><th>Jual</th><th class="n">Harga jual</th><th class="n">Hari</th><th class="n">Hasil</th><th>Alasan keluar</th></tr></thead><tbody>${
    all.map((t, i) => `<tr><td>${i + 1}</td><td>${dt(t.entryTime)}</td><td class="n">${fmtNum(t.entryPx, cur)}</td><td>${dt(t.exitTime)}</td><td class="n">${fmtNum(t.exitPx, cur)}</td><td class="n">${t.bars}</td><td class="n ${cls(t.ret)}">${fmtPct(t.ret)}</td><td>${esc(t.why)}</td></tr>`).reverse().join('')}</tbody>`
    : '<tbody><tr><td class="muted">Tidak ada sinyal beli pada periode ini. Coba ubah parameter atau periode.</td></tr></tbody>';
  $('btSum').innerHTML = `Dengan modal ${idr ? 'Rp100 juta' : '100 juta'}, strategi ini berakhir di <b>${fmtNum(r.equity.at(-1), cur)}</b>, sedangkan beli & tahan di <b>${fmtNum(bh.equity.at(-1), cur)}</b>. ${
    s.trades ? `Dari ${s.trades} transaksi, ${Math.round((s.winRate / 100) * s.trades)} untung.` : ''} ${s.maxDD > b.maxDD ? 'Penurunan terdalam strategi lebih kecil dari beli & tahan, jadi risikonya lebih ringan.' : 'Penurunan terdalam strategi lebih besar dari beli & tahan.'}`;
}

G.loaders = G.loaders || {};
G.loaders.backtest = () => { if (!st.data) loadSym(G.state.market === 'id' ? 'BBCA.JK' : 'AAPL'); };
G.backtestWith = sym => { location.hash = 'backtest'; loadSym(sym); };
if (G.view === 'backtest') G.loaders.backtest();
}
