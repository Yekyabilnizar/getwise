/* GetStock – tampilan HP: bilah menu bawah, menu lengkap, watchlist sebagai panel geser, header yang sembunyi saat scroll.
   Semua isi menu dibaca dari #tabs, jadi menu baru di #tabs otomatis ikut muncul di HP tanpa mengubah file ini. */
(() => {
  const tabs = document.getElementById('tabs');
  const side = document.querySelector('.side');
  if (!tabs || !side) return;
  const mq = window.matchMedia('(max-width:900px)');
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    beranda: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    pasar: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    saham: '<path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/>',
    multi: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
    screener: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    gabungan: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/><path d="M17 17h4M19 15v4"/>',
    prediksi: '<path d="M3 17l5-5 3 3 4-4"/><path d="M15 11l6-6" stroke-dasharray="2 2.5"/>',
    valuasi: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h8"/>',
    backtest: '<path d="M3 12a9 9 0 103-6.7"/><path d="M3 4v5h5"/><path d="M12 8v4l3 2"/>',
    bandingkan: '<path d="M8 3v18M16 3v18"/><path d="M3 8h5M16 16h5"/>',
    korelasi: '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="M9.5 9.5l5 5"/>',
    kalender: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    portofolio: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2"/>',
    belajar: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5"/>',
    lain: '<circle cx="12" cy="12" r="8"/>',
    watch: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  };
  const icon = a => svg(IC[a.dataset.v] || (/belajar/.test(a.getAttribute('href')) ? IC.belajar : IC.lain));
  const label = a => a.textContent.trim();
  const short = { saham: 'Grafik', portofolio: 'Portofolio', gabungan: 'Gabungan', valuasi: 'Valuasi', korelasi: 'Korelasi' };

  /* ---------- elemen ---------- */
  const back = document.createElement('div'); back.className = 'm-back'; back.hidden = true;
  const nav = document.createElement('nav'); nav.className = 'mnav'; nav.setAttribute('aria-label', 'Menu utama');
  const sheet = document.createElement('div'); sheet.className = 'm-sheet'; sheet.id = 'mMenu'; sheet.hidden = true;
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Semua menu GetStock');
  document.body.append(back, sheet, nav);
  side.id = side.id || 'mWatch';
  const sideHead = document.createElement('button');
  sideHead.type = 'button'; sideHead.className = 'm-grip'; sideHead.setAttribute('aria-label', 'Tutup watchlist');
  side.prepend(sideHead);

  /* ---------- bilah bawah: menu pertama (Beranda/Pasar), Grafik, Screener, Watchlist, Menu ---------- */
  function buildNav() {
    const links = [...tabs.querySelectorAll('a[data-v]')];
    const pick = [links[0], links.find(a => a.dataset.v === 'saham'), links.find(a => a.dataset.v === 'screener')]
      .filter((a, i, arr) => a && arr.indexOf(a) === i);
    nav.innerHTML = pick.map(a => `<a href="${a.getAttribute('href')}" data-v="${a.dataset.v}">${icon(a)}<span>${short[a.dataset.v] || label(a)}</span></a>`).join('')
      + `<button type="button" data-act="watch" aria-controls="${side.id}" aria-expanded="false">${svg(IC.watch)}<span>Watchlist</span></button>`
      + `<button type="button" data-act="menu" aria-controls="mMenu" aria-expanded="false">${svg(IC.menu)}<span>Menu</span></button>`;
    nav.dataset.main = pick.map(a => a.dataset.v).join(' ');
    sheet.innerHTML = '<div class="m-sh-head"><b>Semua menu</b><button type="button" class="m-x" data-act="close" aria-label="Tutup menu">✕</button></div><div class="m-grid">'
      + [...tabs.querySelectorAll('a')].map(a => `<a href="${a.getAttribute('href')}"${a.dataset.v ? ` data-v="${a.dataset.v}"` : ''}>${icon(a)}<span>${label(a)}</span></a>`).join('')
      + '</div><div class="m-tools"><button type="button" data-act="theme"></button></div>';
    themeLabel();
    syncActive();
  }
  function syncActive() {
    const cur = tabs.querySelector('a[aria-current]');
    const v = cur && cur.dataset.v;
    nav.querySelectorAll('a[data-v]').forEach(a => a.toggleAttribute('aria-current', a.dataset.v === v));
    sheet.querySelectorAll('a[data-v]').forEach(a => a.toggleAttribute('aria-current', a.dataset.v === v));
    // menu yang tidak ada di bilah bawah: tandai tombol Menu supaya tetap terlihat sedang di mana
    const menuBtn = nav.querySelector('[data-act=menu]');
    if (menuBtn) menuBtn.classList.toggle('cur', !!v && !nav.dataset.main.split(' ').includes(v));
  }

  /* ---------- buka/tutup panel ---------- */
  let open = null, lastFocus = null;
  function setOpen(which) {
    if (open === which) which = null;
    open = which;
    document.body.classList.toggle('m-menu-open', which === 'menu');
    document.body.classList.toggle('m-watch-open', which === 'watch');
    sheet.hidden = which !== 'menu';
    back.hidden = !which;
    nav.querySelector('[data-act=menu]')?.setAttribute('aria-expanded', which === 'menu');
    nav.querySelector('[data-act=watch]')?.setAttribute('aria-expanded', which === 'watch');
    if (which) {
      lastFocus = document.activeElement;
      const first = which === 'menu' ? sheet.querySelector('a[aria-current]') || sheet.querySelector('a') : side.querySelector('#watch li, #addBtn');
      setTimeout(() => first && first.focus && first.focus({ preventScroll: true }), 30);
    } else if (lastFocus && lastFocus.focus) { lastFocus.focus({ preventScroll: true }); lastFocus = null; }
  }
  nav.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b) { setOpen(b.dataset.act); return; }
    if (e.target.closest('a')) setOpen(null);
  });
  // tombol tema dipindah ke menu di HP supaya header muat satu baris
  function themeLabel() {
    const b = sheet.querySelector('[data-act=theme]'); if (!b) return;
    const light = document.documentElement.dataset.theme === 'light';
    b.innerHTML = light ? svg('<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>') + 'Tampilan gelap'
      : svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>') + 'Tampilan terang';
  }
  new MutationObserver(themeLabel).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  sheet.addEventListener('click', e => {
    if (e.target.closest('[data-act=theme]')) { document.getElementById('themeBtn')?.click(); return; }
    if (e.target.closest('a, [data-act=close]')) setOpen(null);
  });
  back.addEventListener('click', () => setOpen(null));
  sideHead.addEventListener('click', () => setOpen(null));
  // pilih saham dari watchlist → panel ditutup dan grafiknya terlihat
  side.addEventListener('click', e => {
    if (open === 'watch' && e.target.closest('#watch li') && !e.target.closest('.x')) setTimeout(() => setOpen(null), 60);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) setOpen(null); });
  window.addEventListener('hashchange', () => { if (open === 'menu') setOpen(null); });
  mq.addEventListener('change', () => { if (!mq.matches) setOpen(null); });

  new MutationObserver(syncActive).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  new MutationObserver(buildNav).observe(tabs, { childList: true });
  buildNav();

  /* ---------- deskripsi panjang di bawah judul: 2 baris dulu, ketuk untuk membuka ---------- */
  document.querySelectorAll('.vhead p.muted').forEach(p => {
    if (p.textContent.length < 110) return;
    p.classList.add('m-clamp'); p.title = 'Ketuk untuk membaca semuanya';
    p.addEventListener('click', () => { if (mq.matches) p.classList.toggle('m-full'); });
  });

  /* ---------- deret tombol yang bisa digeser: beri tanda pudar di kanan selama masih ada isi ---------- */
  const segs = [...document.querySelectorAll('.chart-top .seg')];
  const fade = s => s.classList.toggle('m-more', mq.matches && s.scrollLeft + s.clientWidth < s.scrollWidth - 4);
  segs.forEach(s => { s.addEventListener('scroll', () => fade(s), { passive: true }); new ResizeObserver(() => fade(s)).observe(s); new MutationObserver(() => fade(s)).observe(s, { childList: true }); });

  /* ---------- header sembunyi saat scroll ke bawah, muncul lagi saat scroll ke atas ---------- */
  const top = document.querySelector('.top');
  let lastY = window.scrollY, ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY, d = y - lastY;
      if (!mq.matches || y < 80 || document.activeElement === document.getElementById('q')) top.classList.remove('m-hide');
      else if (d > 6) top.classList.add('m-hide');
      else if (d < -6) top.classList.remove('m-hide');
      if (Math.abs(d) > 6) lastY = y;
    });
  }, { passive: true });
})();
