/* GetStock – mesin riwayat transaksi portofolio (fungsi murni, bisa diuji di Node: tests/transaksi.test.mjs).
   Transaksi (kunci localStorage 'tx', tersinkron ke akun):
     { id, s, k: 'beli' | 'jual' | 'dividen', d: 'YYYY-MM-DD', lot, px, fee, amt }
     beli/jual: lot (1 lot = 100 lembar), px = harga per lembar, fee = biaya broker + pajak (opsional)
     dividen:   amt = jumlah dividen yang diterima (bersih)
   Metode biaya: harga rata-rata (average cost), sama seperti aplikasi sekuritas di Indonesia. Fee dicatat terpisah
   (tidak masuk harga rata-rata) supaya harga rata-rata sama dengan yang dimasukkan pengguna.
   Data lama di 'pf' ({ s, lot, avg, d }) tanpa transaksi dianggap satu transaksi beli pada tanggal mulainya. */
(function (root) {
  const LOT = 100;
  const KINDS = ['beli', 'jual', 'dividen'];
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  const fin = v => typeof v === 'number' && isFinite(v);

  // transaksi valid, urut tanggal lalu urutan input
  function clean(tx) {
    return (Array.isArray(tx) ? tx : []).filter(t => t && t.s && KINDS.includes(t.k) && isDate(t.d) &&
      (t.k === 'dividen' ? fin(t.amt) && t.amt > 0 : fin(t.lot) && t.lot > 0 && fin(t.px) && t.px >= 0))
      .slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.id || 0) - (b.id || 0)));
  }

  // gabungkan transaksi + kepemilikan lama (tanpa transaksi) jadi satu daftar kejadian
  function events(pf, tx, today) {
    const list = clean(tx), has = new Set(list.map(t => t.s));
    (Array.isArray(pf) ? pf : []).forEach(h => {
      if (h && h.s && !has.has(h.s) && h.lot > 0) list.push({ id: 'pf:' + h.s, s: h.s, k: 'beli', d: isDate(h.d) && (!today || h.d <= today) ? h.d : today, lot: h.lot, px: h.avg || 0, fee: 0, legacy: true });
    });
    return clean(list);
  }

  // satu langkah metode harga rata-rata
  function step(p, t) {
    if (t.k === 'beli') {
      if (p.lot <= 1e-9) { p.first = t.d; p.cost = 0; p.lot = 0; }
      p.cost += t.lot * LOT * t.px; p.lot += t.lot; p.fee += t.fee || 0; p.buys++;
    } else if (t.k === 'jual') {
      const avg = p.lot > 0 ? p.cost / (p.lot * LOT) : 0, q = Math.min(t.lot, p.lot);
      if (t.lot > p.lot + 1e-9) p.over = true;
      p.realized += q * LOT * (t.px - avg); p.cost -= q * LOT * avg; p.lot -= q; p.fee += t.fee || 0; p.sells++;
      if (p.lot <= 1e-9) { p.lot = 0; p.cost = 0; }
    } else if (t.k === 'dividen') p.div += t.amt;
    p.n++;
    return p;
  }
  const blank = s => ({ s, lot: 0, cost: 0, realized: 0, div: 0, fee: 0, first: null, n: 0, buys: 0, sells: 0, over: false });

  // posisi akhir per kode + total
  function replay(evs) {
    const by = {}, real = {}; // real: id transaksi jual -> untung/rugi terealisasi transaksi itu
    evs.forEach(t => { const p = by[t.s] || (by[t.s] = blank(t.s)), r0 = p.realized; step(p, t); if (t.k === 'jual') real[t.id] = p.realized - r0; });
    const pos = Object.values(by).map(p => ({ ...p, avg: p.lot > 0 ? p.cost / (p.lot * LOT) : 0 }));
    const tot = pos.reduce((a, p) => ({ realized: a.realized + p.realized, div: a.div + p.div, fee: a.fee + p.fee, cost: a.cost + p.cost }), { realized: 0, div: 0, fee: 0, cost: 0 });
    return { pos, tot, real };
  }

  // kepemilikan (format 'pf') dari transaksi; kode tanpa transaksi tetap memakai data lama
  function toPf(pf, tx) {
    const list = clean(tx), has = new Set(list.map(t => t.s));
    const legacy = (Array.isArray(pf) ? pf : []).filter(h => h && h.s && !has.has(h.s));
    const { pos } = replay(list);
    const order = (Array.isArray(pf) ? pf : []).map(h => h && h.s);
    const derived = pos.filter(p => p.lot > 1e-9).map(p => ({ s: p.s, lot: +p.lot.toFixed(4), avg: +p.avg.toFixed(4), d: p.first }));
    return [...legacy, ...derived].sort((a, b) => { const ia = order.indexOf(a.s), ib = order.indexOf(b.s); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
  }

  // periksa: tidak ada penjualan melebihi lot yang dimiliki pada saat itu
  function check(pf, tx, today) {
    const by = {};
    for (const t of events(pf, tx, today)) {
      const p = by[t.s] || (by[t.s] = blank(t.s));
      if (t.k === 'jual' && t.lot > p.lot + 1e-9) return { ok: false, t, held: p.lot };
      if (t.k === 'dividen' && p.lot <= 1e-9 && !p.buys) return { ok: false, t, held: 0, div: true };
      step(p, t);
    }
    return { ok: true };
  }

  /* Nilai harian portofolio. series: { kode: { t: [unix detik], c: [penutupan] } }, dayTs: 'YYYY-MM-DD' -> unix awal hari.
     Transaksi berlaku mulai candle pertama pada/sesudah tanggalnya; tanggal sesudah candle terakhir (hari ini saat bursa tutup,
     akhir pekan) berlaku di candle terakhir. Hasil: titik nilai, modal (biaya sisa), dan hasil kumulatif
     (untung terealisasi + dividen − fee) per tanggal. */
  function timeline(evs, series, dayTs) {
    const syms = [...new Set(evs.map(t => t.s))].filter(s => series[s] && series[s].t && series[s].t.length);
    const at = {}; // kode -> [{ bar, t }]
    syms.forEach(s => {
      const ts = series[s].t;
      at[s] = evs.filter(t => t.s === s).map(t => {
        const d0 = dayTs(t.d); let bar = ts.find(x => x >= d0);
        if (bar == null) bar = ts[ts.length - 1];
        return { bar, t };
      });
    });
    const firstBar = Math.min(...syms.map(s => at[s].length ? at[s][0].bar : Infinity));
    if (!isFinite(firstBar)) return { vals: [], costs: [], gains: [] };
    const times = [...new Set(syms.flatMap(s => series[s].t))].filter(t => t >= firstBar).sort((a, b) => a - b);
    const st = {}, k = {}, px = {}, ci = {};
    syms.forEach(s => { st[s] = blank(s); k[s] = 0; ci[s] = 0; });
    const vals = [], costs = [], gains = [];
    for (const t of times) {
      let v = 0, c = 0, g = 0, any = false;
      for (const s of syms) {
        const sr = series[s];
        while (ci[s] < sr.t.length && sr.t[ci[s]] <= t) { if (sr.c[ci[s]] != null) px[s] = sr.c[ci[s]]; ci[s]++; }
        while (k[s] < at[s].length && at[s][k[s]].bar <= t) { step(st[s], at[s][k[s]].t); k[s]++; }
        const p = st[s];
        if (p.n) any = true;
        if (p.lot > 0 && px[s] != null) v += p.lot * LOT * px[s];
        c += p.cost; g += p.realized + p.div - p.fee;
      }
      if (any) { vals.push({ time: t, value: v }); costs.push({ time: t, value: c }); gains.push({ time: t, value: g }); }
    }
    return { vals, costs, gains };
  }

  const api = { LOT, KINDS, clean, events, replay, toPf, check, timeline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Ledger = api;
})(typeof window !== 'undefined' ? window : globalThis);
