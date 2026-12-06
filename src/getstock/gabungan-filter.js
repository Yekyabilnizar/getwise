/* GetStock – aturan filter & kombinasi siap pakai Screener gabungan (fungsi murni).
   Dipakai halaman (gabungan.js, lewat window.GbFilter) dan Worker (worker/beranda.js) supaya hasil di Beranda
   sama persis dengan menu Screener gabungan. Tidak ada akses DOM di file ini. */
(function (root) {
  const DEF = { mos: '', f: '', sig: '', agree: false, pat: '', rs: '', sector: '', liq: '', pe: '', roe: '', trend: false, q: '', fundOnly: false };
  // sort: kolom & arah urutan hasil (1 = naik, -1 = turun), sama seperti saat kartu diklik di menu Screener gabungan
  const PRESETS = [
    { id: 'murah-naik', ic: '💎', name: 'Murah & teknikal membaik', desc: 'MoS ≥ 15%, F-score ≥ 6, sinyal gabungan beli', f: { mos: '15', f: '6', sig: '1' } },
    { id: 'kualitas-momentum', ic: '🚀', name: 'Kualitas + momentum', desc: 'F-score ≥ 7 dan RS ≥ 80', f: { f: '7', rs: '80' } },
    { id: 'rebound', ic: '🪃', name: 'Murah dengan pola pembalikan', desc: 'MoS ≥ 30% dan pola bullish 10 hari terakhir', f: { mos: '30', pat: 'bull' } },
    { id: 'pemimpin', ic: '🏆', name: 'Pemimpin pasar', desc: 'RS ≥ 90, sinyal beli searah 3 timeframe', f: { rs: '90', sig: '1', agree: true } },
    { id: 'aman', ic: '🛡️', name: 'Fundamental kuat, tidak mahal', desc: 'F-score ≥ 7, MoS ≥ 0%, ROE ≥ 12%', f: { f: '7', mos: '0', roe: '12' } },
    { id: 'hindari', ic: '⚠️', name: 'Mahal & melemah', desc: 'MoS ≤ −30% dan sinyal gabungan jual', f: { mos: '-30', sig: '-1' } },
  ];
  const presetSort = p => (p.f.rs ? ['rs', -1] : ['mos', +(p.f.mos || 0) < 0 ? 1 : -1]);
  const SORT_KEY = {
    rs: r => r.rs && r.rs.rating,
    mos: r => r.mos,
  };

  /** Apakah baris r lolos filter F. market: 'id' | 'us' (satuan nilai transaksi). */
  function pass(r, F, market) {
    const n = v => (v === '' || v == null ? null : +v);
    if (F.mos !== '' && F.mos != null) { const m = n(F.mos) / 100; if (r.mos == null || (m < 0 ? r.mos > m : r.mos < m)) return false; }
    if (F.f !== '' && F.f != null && !(r.fund && r.fund.f != null && r.fund.fN >= 5 && r.fund.f >= n(F.f))) return false;
    if (F.sig !== '' && F.sig != null) {
      const a = r.sig && r.sig.all, v = n(F.sig); if (!a || a.level == null) return false;
      if (v === 2 && a.level < 2) return false; if (v === 1 && a.level < 1) return false; if (v === 0 && a.level !== 0) return false;
      if (v === -1 && a.level > -1) return false; if (v === -2 && a.level > -2) return false;
    }
    if (F.agree && !(r.sig && r.sig.all && r.sig.all.agree && r.sig.all.n === 3)) return false;
    if (F.pat) {
      const ps = r.pats || [];
      if (F.pat === 'bull' ? !ps.some(p => p.dir > 0) : F.pat === 'bear' ? !ps.some(p => p.dir < 0) : F.pat === 'any' ? !ps.length : !ps.some(p => p.type === F.pat)) return false;
    }
    if (F.rs !== '' && F.rs != null && !(r.rs && r.rs.rating >= n(F.rs))) return false;
    if (F.sector && r.sector !== F.sector) return false;
    if (F.liq !== '' && F.liq != null && !(r.value >= n(F.liq) * (market === 'us' ? 1e6 : 1e9))) return false;
    if (F.pe !== '' && F.pe != null && !(r.fund && r.fund.pe > 0 && r.fund.pe <= n(F.pe))) return false;
    if (F.roe !== '' && F.roe != null && !(r.fund && r.fund.roe != null && r.fund.roe * 100 >= n(F.roe))) return false;
    if (F.trend && r.trend !== 1) return false;
    if (F.fundOnly && !r.fund) return false;
    if (F.q) { const q = F.q.toLowerCase(); if (!r.code.toLowerCase().includes(q) && !(r.name || '').toLowerCase().includes(q)) return false; }
    return true;
  }

  /** Jalankan satu kombinasi siap pakai: { count, rows } diurutkan seperti di menu Screener gabungan. */
  function runPreset(rows, p, market) {
    const F = { ...DEF, ...p.f }, [k, d] = presetSort(p), key = SORT_KEY[k];
    const list = rows.filter(r => pass(r, F, market));
    list.sort((a, b) => { const x = key(a), y = key(b); if (x == null) return 1; if (y == null) return -1; return d * (x - y); });
    return { count: list.length, rows: list };
  }

  const api = { DEF, PRESETS, presetSort, pass, runPreset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GbFilter = api;
})(typeof window !== 'undefined' ? window : globalThis);
