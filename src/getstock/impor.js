/* GetStock – impor riwayat transaksi dari CSV (fungsi murni, bisa diuji di Node: tests/impor.test.mjs).
   Membaca CSV/TSV apa saja (template GetStock atau ekspor sekuritas yang disimpan sebagai CSV, mis. Stockbit, Ajaib, IPOT):
   - pemisah koma, titik koma, atau tab dikenali otomatis; baris judul boleh didahului baris info akun
   - kolom dikenali dari namanya (Indonesia/Inggris); kalau salah tebak, pengguna bisa memilih kolom sendiri
   - angka format Indonesia (1.234.567,89) maupun Inggris (1,234,567.89), "Rp", tanda kurung = negatif
   - tanggal 2026-01-05, 05/01/2026 (hari dulu), 05-Jan-2026, 5 Januari 2026, serial Excel
   - jumlah dalam lot atau lembar; fee dari kolom fee, atau selisih nilai kotor dan nilai bersih
   Hasil berbentuk transaksi transaksi.js: { s, k, d, lot, px, fee } atau { s, k: 'dividen', d, amt }. */
(function (root) {
  const LOT = 100;

  /* ---------- CSV ---------- */
  function sniff(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 30);
    let best = ',', score = -1;
    for (const d of [',', ';', '\t', '|']) {
      const counts = lines.map(l => splitLine(l, d).length);
      const many = counts.filter(c => c > 1);
      if (!many.length) continue;
      const mode = many.sort((a, b) => many.filter(x => x === b).length - many.filter(x => x === a).length)[0];
      const s = many.filter(c => c === mode).length * mode;
      if (s > score) { score = s; best = d; }
    }
    return best;
  }
  function splitLine(line, d) { return parse(line, d)[0] || []; }

  // CSV standar (RFC 4180): tanda kutip ganda, pemisah di dalam kutip, baris baru di dalam kutip
  function parse(text, d) {
    text = String(text || '').replace(/^﻿/, '');
    if (!d) d = sniff(text);
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"' && cell.trim() === '') { q = true; cell = ''; }
      else if (ch === d) { row.push(cell.trim()); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell.trim()); cell = '';
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell.trim());
    if (row.some(c => c !== '')) rows.push(row);
    return rows;
  }

  /* ---------- kolom ---------- */
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // urutan penting: kecocokan pertama yang menang; 'not' mencegah salah tebak (mis. "harga rata-rata", "tanggal settlement")
  const FIELDS = {
    date: { re: /^(tanggal|tgl|date|trade date|tanggal transaksi|tgl transaksi|transaction date|tanggal order|order date|waktu|time|datetime|tanggal waktu|date time)( .*)?$/, not: /settle|jatuh|due|expir|valid/ },
    sym: { re: /(^| )(kode|kode saham|kode efek|saham|stock|stock code|symbol|simbol|ticker|emiten|efek|instrument|instrumen|code|security|securities)( |$)/, not: /nama|name|desc/ },
    kind: { re: /(^| )(jenis|tipe|type|side|action|aksi|b s|bs|buy sell|beli jual|transaksi|transaction|trx|order type|jenis transaksi|posisi|keterangan|description|deskripsi)( |$)/, not: /order id|no |nomor|number|status|tipe order|market|nilai|value|amount|harga|price|tanggal|date|biaya|fee/ },
    lot: { re: /(^| )(lot|lots|jumlah lot|qty lot|vol lot|volume lot|done lot|lot done)( |$)/ },
    shares: { re: /(^| )(lembar|shares|share|qty|quantity|jumlah|volume|vol|unit|units|jumlah saham|done qty|filled qty|qty done)( |$)/, not: /lot|nilai|value|amount|harga|price|dividen|dividend|fee|biaya/ },
    px: { re: /(^| )(harga|price|harga transaksi|harga done|done price|avg price|harga rata rata|average price|exec price|harga eksekusi|filled price)( |$)/, not: /total|nilai|value|amount|net/ },
    fee: { re: /(^| )(fee|fees|biaya|komisi|commission|levy|pajak|tax|pph|ppn|vat|charges?|brokerage)( |$)/ },
    amt: { re: /(^| )(dividen|dividend|dividen diterima|jumlah dividen|dividend amount)( |$)/ },
    gross: { re: /(^| )(nilai|value|gross|gross amount|amount|nilai transaksi|trade value|nilai kotor|total|jumlah nilai)( |$)/, not: /net|bersih|lot|lembar|harga|price/ },
    net: { re: /(^| )(net|net amount|nilai bersih|total bersih|amount net|net value|settlement amount|jumlah bersih)( |$)/ },
  };
  const ORDER = ['date', 'sym', 'kind', 'lot', 'shares', 'px', 'fee', 'amt', 'net', 'gross'];

  // tebak kolom. fee bisa beberapa kolom (komisi + levy + pajak) -> dijumlah
  function guess(headers) {
    const h = headers.map(norm), map = {}, used = new Set();
    for (const f of ORDER) {
      const { re, not } = FIELDS[f];
      for (let i = 0; i < h.length; i++) {
        if (used.has(i) || !h[i] || !re.test(h[i]) || (not && not.test(h[i]))) continue;
        if (f === 'fee') { (map.fee = map.fee || []).push(i); used.add(i); continue; }
        map[f] = i; used.add(i); break;
      }
    }
    return map;
  }
  // baris judul = baris (dari 25 pertama) yang paling banyak kolom dikenali; minimal tanggal/kode + 1 kolom lain
  function findHeader(rows) {
    let best = -1, bestN = 1;
    rows.slice(0, 25).forEach((r, i) => {
      const m = guess(r), n = Object.keys(m).length;
      if (n > bestN && (m.date != null || m.sym != null)) { best = i; bestN = n; }
    });
    return best;
  }

  /* ---------- nilai ---------- */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v ?? '').trim();
    if (!s || s === '-' || s === '—') return null;
    let neg = /^\(.*\)$/.test(s) || /^-|−/.test(s);
    s = s.replace(/[^\d.,]/g, '');
    if (!s) return null;
    const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
    if (dots && commas) { // pemisah desimal = yang muncul terakhir
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (commas) {
      // 1,234,567 atau 1,234 (ribuan) vs 12,5 (desimal Indonesia)
      s = commas > 1 || /^\d{1,3},\d{3}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    } else if (dots > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, ''); // 1.234.567 atau 9.050 (format Indonesia)
    const n = parseFloat(s);
    return isFinite(n) ? (neg ? -n : n) : null;
  }

  const MON = { jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, maret: 3, march: 3, apr: 4, april: 4,
    mei: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, agu: 8, agt: 8, ags: 8, agustus: 8, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, oct: 10, october: 10, nov: 11, november: 11, nop: 11, des: 12, desember: 12, dec: 12, december: 12 };
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => {
    y = +y; m = +m; d = +d; if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1990 && y <= 2100 ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
  // order: 'dmy' (Indonesia, bawaan) atau 'mdy' (ekspor gaya AS)
  function date(v, order = 'dmy') {
    const s = String(v ?? '').trim();
    let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return ymd(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) return order === 'mdy' ? ymd(m[3], m[1], m[2]) : ymd(m[3], m[2], m[1]);
    if ((m = s.match(/^(\d{1,2})[\s\-/.]+([A-Za-z]+)[\s\-/.,]+(\d{2,4})/)) && MON[m[2].toLowerCase()]) return ymd(m[3], MON[m[2].toLowerCase()], m[1]);
    if ((m = s.match(/^([A-Za-z]+)[\s\-/.]+(\d{1,2}),?[\s\-/.]+(\d{4})/)) && MON[m[1].toLowerCase()]) return ymd(m[3], MON[m[1].toLowerCase()], m[2]);
    if ((m = s.match(/^(\d{8})$/))) return ymd(s.slice(0, 4), s.slice(4, 6), s.slice(6));
    if ((m = s.match(/^(\d{5})(\.\d+)?$/))) { // serial tanggal Excel
      const dt = new Date(Date.UTC(1899, 11, 30) + +m[1] * 864e5);
      return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
    return null;
  }
  // tebak urutan tanggal dari isi kolom: ada angka pertama > 12 -> hari dulu; ada angka kedua > 12 -> bulan dulu
  function dateOrder(vals) {
    let dmy = 0, mdy = 0;
    vals.forEach(v => { const m = String(v ?? '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); if (!m) return; if (+m[1] > 12) dmy++; if (+m[2] > 12) mdy++; });
    return mdy > dmy ? 'mdy' : 'dmy';
  }

  function kind(v) {
    const s = norm(v);
    if (!s) return null;
    if (/(^| )(div|dividen|dividend|cash dividend|dividen tunai|deviden)( |$)/.test(s)) return 'dividen';
    if (/(^| )(b|buy|beli|bought|pembelian|bid|long)( |$)/.test(s)) return 'beli';
    if (/(^| )(s|sell|jual|sold|penjualan|offer|ask)( |$)/.test(s)) return 'jual';
    return null;
  }

  // kode: "BBCA", "BBCA.JK", "IDX:BBCA", "BBCA - Bank Central Asia" -> lewat symFn (bawaan: 4 huruf = saham BEI)
  const defSym = s => /^[A-Z]{4}$/.test(s) ? s + '.JK' : s;
  function sym(v, symFn = defSym) {
    let s = String(v ?? '').trim().toUpperCase();
    s = s.replace(/^(IDX|BEI|JK)[:\s]+/, '').split(/[\s\-–(]+/)[0].replace(/[^A-Z0-9.^=-]/g, '');
    if (!/^[A-Z0-9][A-Z0-9.^=-]{0,14}$/.test(s)) return null;
    return symFn(s) || null;
  }

  /* ---------- baris -> transaksi ---------- */
  /* opts: { map, unit: 'lot'|'lembar', defKind: 'beli'|'jual'|'dividen'|null, order: 'dmy'|'mdy', symFn, today }
     Hasil: { items: [{ row, raw, t?, err? }], header } — t sudah berbentuk transaksi transaksi.js (tanpa id) */
  function rowsToTx(rows, opts = {}) {
    const { map = {}, unit = 'lot', defKind = null, order = 'dmy', symFn, today } = opts;
    const cell = (r, i) => i == null || i < 0 ? '' : r[i] ?? '';
    const feeOf = r => (Array.isArray(map.fee) ? map.fee : map.fee != null ? [map.fee] : []).reduce((a, i) => a + Math.abs(num(cell(r, i)) || 0), 0);
    return rows.map((r, idx) => {
      const out = { row: idx, raw: r };
      const k = map.kind != null ? kind(cell(r, map.kind)) || (cell(r, map.kind) ? null : defKind) : defKind;
      const d = date(cell(r, map.date), order), s = sym(cell(r, map.sym), symFn);
      if (!d) return { ...out, err: 'Tanggal tidak terbaca' };
      if (today && d > today) return { ...out, err: 'Tanggal di masa depan' };
      if (!s) return { ...out, err: 'Kode saham tidak terbaca' };
      if (!k) return { ...out, err: map.kind != null && cell(r, map.kind) ? `Jenis "${String(cell(r, map.kind)).slice(0, 20)}" tidak dikenali` : 'Jenis transaksi kosong' };
      if (k === 'dividen') {
        const amt = Math.abs(num(cell(r, map.amt)) ?? num(cell(r, map.net)) ?? num(cell(r, map.gross)) ?? NaN);
        if (!(amt > 0)) return { ...out, err: 'Jumlah dividen kosong' };
        return { ...out, t: { s, k, d, amt: round(amt, 2) } };
      }
      let lot = map.lot != null ? Math.abs(num(cell(r, map.lot)) ?? NaN) : NaN;
      if (!(lot > 0) && map.shares != null) { const sh = Math.abs(num(cell(r, map.shares)) ?? NaN); lot = unit === 'lembar' ? sh / LOT : sh; }
      if (!(lot > 0)) return { ...out, err: 'Jumlah lot kosong' };
      let px = map.px != null ? Math.abs(num(cell(r, map.px)) ?? NaN) : NaN;
      const gross = map.gross != null ? Math.abs(num(cell(r, map.gross)) ?? NaN) : NaN;
      if (!(px >= 0) && gross > 0) px = gross / (lot * LOT);
      if (!(px > 0)) return { ...out, err: 'Harga kosong' };
      let fee = feeOf(r);
      if (!fee && map.net != null) { // fee = selisih nilai bersih dan nilai kotor
        const net = Math.abs(num(cell(r, map.net)) ?? NaN), g = lot * LOT * px;
        if (net > 0) { const f = k === 'beli' ? net - g : g - net; if (f > 0 && f < g * 0.05) fee = f; }
      }
      return { ...out, t: { s, k, d, lot: round(lot, 4), px: round(px, 4), fee: round(fee, 2) } };
    });
  }
  const round = (v, p) => +(+v).toFixed(p);

  /* ---------- duplikat ---------- */
  // kunci kesamaan: kode, jenis, tanggal, lot, harga (dibulatkan) / jumlah dividen
  const key = t => [t.s, t.k, t.d, t.k === 'dividen' ? Math.round(t.amt) : round(t.lot, 2) + '@' + round(t.px, 2)].join('|');
  /* tandai duplikat. Dua transaksi identik di hari yang sama bisa sah (dua kali order), jadi dihitung per jumlah:
     bila riwayat sudah punya 2 transaksi sama dan file punya 3, hanya 2 pertama yang ditandai 'ada' (sudah tercatat).
     Hasil per item: dup = 'ada' (sudah ada di riwayat) | 'file' (muncul lagi di file yang sama) | null */
  function markDup(items, existing) {
    const have = {}, seen = {};
    (existing || []).forEach(t => { const k = key(t); have[k] = (have[k] || 0) + 1; });
    return items.map(it => {
      if (!it.t) return { ...it, dup: null };
      const k = key(it.t);
      if (have[k] > 0) { have[k]--; return { ...it, dup: 'ada' }; }
      seen[k] = (seen[k] || 0) + 1;
      return { ...it, dup: seen[k] > 1 ? 'file' : null };
    });
  }

  // file diurutkan terbaru dulu (umum di ekspor sekuritas)? -> balik supaya urutan dalam satu hari tetap benar
  function chrono(items) {
    const ds = items.filter(i => i.t).map(i => i.t.d);
    return ds.length > 1 && ds[0] > ds[ds.length - 1] ? items.slice().reverse() : items;
  }

  /* gabungkan ke riwayat. Kode yang masih berupa kepemilikan lama ('pf' tanpa transaksi):
     bila riwayat yang diimpor sudah lengkap sendiri (tidak menjual melebihi pembelian), kepemilikan lama diganti;
     bila tidak, kepemilikan lama dipakai sebagai saldo awal sebelum transaksi pertama yang diimpor.
     Hasil: { tx, opened: [kode], replaced: [kode] } */
  function merge(pf, tx, add, Ledger, idBase = Date.now()) {
    const out = (tx || []).slice(), opened = [], replaced = [];
    const had = new Set(out.map(t => t.s));
    const syms = [...new Set(add.map(t => t.s))];
    syms.forEach(s => {
      const old = (pf || []).find(h => h && h.s === s);
      if (had.has(s) || !old || !(old.lot > 0)) return;
      const mine = add.filter(t => t.s === s).map((t, i) => ({ ...t, id: i + 1 }));
      if (Ledger.check([], mine).ok) { replaced.push(s); return; }
      const first = mine.map(t => t.d).sort()[0];
      out.push({ id: idBase - 1 - opened.length, s, k: 'beli', d: old.d && old.d <= first ? old.d : first, lot: old.lot, px: old.avg || 0, fee: 0, open: true });
      opened.push(s);
    });
    add.forEach((t, i) => out.push({ ...t, id: idBase + i }));
    return { tx: out, opened, replaced };
  }

  // satuan kolom jumlah: dari nama kolom, atau dari isinya (semua kelipatan 100 = lembar)
  function unitGuess(header, vals) {
    const h = norm(header);
    if (/lot/.test(h)) return 'lot';
    if (/lembar|share|saham|unit/.test(h)) return 'lembar';
    const n = (vals || []).map(num).filter(v => v > 0);
    return n.length && n.every(v => v % 100 === 0) ? 'lembar' : 'lot';
  }

  function template() {
    return 'tanggal,jenis,kode,lot,harga,fee,dividen\n' +
      '2026-01-05,beli,BBCA,10,9050,13575,\n' +
      '2026-02-10,beli,TLKM,20,2800,8400,\n' +
      '2026-03-02,jual,BBCA,4,9500,9500,\n' +
      '2026-04-15,dividen,BBCA,,,,135000\n';
  }

  const api = { LOT, parse, sniff, guess, findHeader, num, date, dateOrder, kind, sym, rowsToTx, key, markDup, chrono, merge, template, unitGuess, FIELDS: ORDER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Impor = api;
})(typeof window !== 'undefined' ? window : globalThis);
