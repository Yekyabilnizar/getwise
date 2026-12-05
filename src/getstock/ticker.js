/* GetStock – pita info berjalan di bawah menu. Isinya mengikuti pilihan pasar (Indonesia / Amerika):
   status jam bursa, indeks utama, kurs & komoditas, saham naik/turun terbesar hari ini, lalu aturan dasar
   pasar (lot, fraksi harga, ARA/ARB, penyelesaian transaksi). Data langsung diperbarui tiap menit. */
{
const G = window.GS;
const { fmtNum, fmtPct, esc } = G;
const el = document.getElementById('ticker'), track = el.querySelector('.tk-list'), lab = el.querySelector('.tk-lab b');

const LIVE = {
  id: [['^JKSE', 'IHSG'], ['^JKLQ45', 'LQ45'], ['IDR=X', 'USD/IDR'], ['GC=F', 'Emas'], ['CL=F', 'Minyak WTI'], ['^GSPC', 'S&P 500'], ['^HSI', 'Hang Seng'], ['^N225', 'Nikkei']],
  us: [['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^DJI', 'Dow Jones'], ['^VIX', 'VIX'], ['^TNX', 'Yield 10 thn'], ['DX-Y.NYB', 'Indeks dolar'], ['GC=F', 'Emas'], ['CL=F', 'Minyak WTI'], ['BTC-USD', 'Bitcoin'], ['IDR=X', 'USD/IDR']],
};
const FACTS = {
  id: () => [
    'Jam bursa Senin–Kamis: Sesi I 09.00–12.00, Sesi II 13.30–15.50 WIB',
    'Jumat: Sesi I 09.00–11.30, Sesi II 14.00–15.50 WIB',
    '1 lot = 100 lembar saham',
    'Fraksi harga: <Rp200 = Rp1 · Rp200–<500 = Rp2 · Rp500–<2.000 = Rp5 · Rp2.000–<5.000 = Rp10 · ≥Rp5.000 = Rp25',
    'Batas ARA: 35% (Rp11–200) · 25% (Rp200–5.000) · 20% (>Rp5.000)',
    ...(Date.now() < Date.UTC(2026, 11, 31, 17) ? ['Batas ARB sementara 7% (saham Rp11–14: turun maks Rp1), berlaku s.d. 31 Des 2026'] : []),
    'Penyelesaian transaksi T+2 (dana/saham masuk 2 hari bursa setelah transaksi)',
    'Dividen: beli paling lambat sebelum tanggal cum date untuk dapat hak dividen',
  ],
  us: () => {
    const o = nyOffsetToWIB(), h = n => String((n + 24) % 24).padStart(2, '0');
    return [
      `Jam bursa NYSE/Nasdaq: 09.30–16.00 waktu New York = ${h(9 + o)}.30–${h(16 + o)}.00 WIB`,
      `Pre-market mulai ${h(4 + o)}.00 WIB · after-hours sampai ${h(20 + o)}.00 WIB`,
      'Bisa beli mulai 1 lembar (sebagian broker melayani pecahan saham)',
      'Tidak ada ARA/ARB; ada circuit breaker S&P 500 turun 7%, 13%, 20%',
      'Penyelesaian transaksi T+1',
      'Dividen untuk investor Indonesia dipotong pajak AS (umumnya 15% dengan formulir W-8BEN)',
    ];
  },
};

// selisih jam New York terhadap WIB (12 saat musim dingin, 11 saat daylight saving)
function nyOffsetToWIB() {
  const now = new Date(), part = tz => +new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now);
  return ((part('Asia/Jakarta') - part('America/New_York')) + 24) % 24;
}
function zoned(tz) { // { day: 0-6, min: menit sejak tengah malam } di zona waktu tz
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  const g = t => f.find(x => x.type === t).value;
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')), min: +g('hour') * 60 + +g('minute') };
}
const M = (h, m = 0) => h * 60 + m;
function status(market, idxQuote) {
  let open = false, txt;
  if (market === 'id') {
    const { day, min } = zoned('Asia/Jakarta'), fri = day === 5;
    if (day === 0 || day === 6) txt = 'Bursa tutup (akhir pekan)';
    else if (min >= M(8, 45) && min < M(9)) txt = 'Pra-pembukaan';
    else if (min >= M(9) && min < (fri ? M(11, 30) : M(12))) { open = true; txt = 'Sesi I berjalan'; }
    else if (min >= (fri ? M(11, 30) : M(12)) && min < (fri ? M(14) : M(13, 30))) txt = 'Istirahat siang';
    else if (min >= (fri ? M(14) : M(13, 30)) && min < M(15, 50)) { open = true; txt = 'Sesi II berjalan'; }
    else if (min >= M(15, 50) && min < M(16, 1)) { open = true; txt = 'Pra-penutupan'; }
    else txt = min < M(8, 45) ? 'Bursa belum buka' : 'Bursa sudah tutup';
  } else {
    const { day, min } = zoned('America/New_York');
    if (day === 0 || day === 6) txt = 'Wall Street tutup (akhir pekan)';
    else if (min >= M(9, 30) && min < M(16)) { open = true; txt = 'Wall Street buka'; }
    else if (min >= M(4) && min < M(9, 30)) txt = 'Pre-market';
    else if (min >= M(16) && min < M(20)) txt = 'After-hours';
    else txt = 'Wall Street tutup';
  }
  // jam bilang buka tapi indeks tidak bergerak > 45 menit: kemungkinan hari libur bursa
  if (open && idxQuote && idxQuote.marketTime && Date.now() / 1000 - idxQuote.marketTime > 2700) { open = false; txt = 'Belum ada transaksi (libur bursa?)'; }
  return { open, txt };
}

const item = (k, v, c = '') => `<span class="tk-i"><em>${esc(k)}</em> <b class="${c}">${v}</b></span>`;
const chg = q => `<i class="${G.cls(q.changePct)}">${q.changePct > 0 ? '▲' : q.changePct < 0 ? '▼' : '•'} ${fmtPct(q.changePct)}</i>`;
let busy = false, last = '', lastAt = 0;

async function refresh(force) {
  if (busy || (!force && Date.now() - lastAt < 55000)) return;
  busy = true; lastAt = Date.now();
  const market = G.state.market, mk = G.MK[market];
  lab.textContent = market === 'us' ? 'Info pasar AS' : 'Info pasar Indonesia';
  try {
    const [qs, uni] = await Promise.all([G.quotesFor(LIVE[market].map(x => x[0])), G.quotesFor(mk.uni)]);
    if (market !== G.state.market) return;
    const by = Object.fromEntries(qs.map(q => [q.symbol, q]));
    const st = status(market, by[mk.idx]);
    const parts = [`<span class="tk-i tk-st ${st.open ? 'on' : ''}"><span class="dot"></span>${esc(st.txt)}</span>`];
    LIVE[market].forEach(([s, n]) => {
      const q = by[s]; if (!q || q.error || q.price == null) return;
      const dp = s === 'IDR=X' ? 0 : s === '^TNX' ? 2 : null;
      parts.push(item(n, `${fmtNum(q.price, s === 'IDR=X' ? 'IDR' : '', dp ?? (q.price >= 1000 ? 0 : 2))}${s === '^TNX' ? '%' : ''} ${chg(q)}`));
    });
    const ok = uni.filter(q => !q.error && q.changePct != null).sort((a, b) => b.changePct - a.changePct);
    const code = s => G.INFO[s]?.code || s.replace('.JK', '');
    if (ok.length) {
      const up = ok.filter(q => q.changePct > 0).length, dn = ok.filter(q => q.changePct < 0).length;
      parts.push(item(`Naik/turun (${ok.length} saham pilihan)`, `<i class="up">${up}</i> / <i class="dn">${dn}</i>`));
      parts.push(item('Top naik', ok.slice(0, 3).filter(q => q.changePct > 0).map(q => `<a data-s="${esc(q.symbol)}">${esc(code(q.symbol))}</a> <i class="up">${fmtPct(q.changePct)}</i>`).join(' · ') || '—'));
      parts.push(item('Top turun', ok.slice(-3).reverse().filter(q => q.changePct < 0).map(q => `<a data-s="${esc(q.symbol)}">${esc(code(q.symbol))}</a> <i class="dn">${fmtPct(q.changePct)}</i>`).join(' · ') || '—'));
      const vol = [...ok].filter(q => q.volume && q.price).sort((a, b) => b.volume * b.price - a.volume * a.price)[0];
      if (vol) parts.push(item('Paling ramai (nilai)', `<a data-s="${esc(vol.symbol)}">${esc(code(vol.symbol))}</a>`));
    }
    FACTS[market]().forEach(f => parts.push(`<span class="tk-i tk-f">✓ ${esc(f)}</span>`));
    const html = parts.join('');
    if (html !== last) {
      last = html;
      track.innerHTML = html + html.replace(/<span class="tk-i/g, '<span aria-hidden="true" class="tk-i');
      // kecepatan tetap (~60 px/detik) berapa pun panjang isinya
      requestAnimationFrame(() => { track.style.animationDuration = Math.max(30, track.scrollWidth / 2 / 60) + 's'; });
    }
    el.hidden = false;
  } catch { /* biarkan isi lama */ } finally { busy = false; }
}

const prevMarket = G.onMarket, prevTick = G.tick;
G.onMarket = m => { prevMarket && prevMarket(m); last = ''; track.innerHTML = ''; refresh(true); };
G.tick = () => { prevTick && prevTick(); refresh(); };
el.addEventListener('click', e => { const t = e.target.closest('[data-s]'); if (t) G.open(t.dataset.s); });
refresh(true);
}
