# GetWise – kalkulator keuangan Indonesia (situs statis)

## Struktur
- `src/content.py` – teks semua kalkulator, kategori, halaman Tentang/Kontak/Privasi/Syarat
- `src/static/js/finance.js` – mesin hitung (PPh 21 TER, BPJS, KPR, dll). Aturan ada di `RULES` di atas file
- `src/static/js/pages/*.js` – tampilan hasil per kalkulator
- `src/build.py` – membangun situs ke `dist/`
- `tests/test.js` – uji rumus (`node tests/test.js`)

## Membangun
    pip install jinja2
    SITE_BASE=https://domainanda.com ADSENSE=ca-pub-XXXX GA_ID=G-XXXX CONTACT_EMAIL=halo@domainanda.com python src/build.py

## Deploy ke Cloudflare Pages (gratis)
1. Unggah folder ini ke repo GitHub baru.
2. Cloudflare → Workers & Pages → Create → Pages → Connect to Git → pilih repo.
3. Build command: `pip install jinja2 && python src/build.py`  ·  Build output directory: `dist`
4. Environment variables: `SITE_BASE`, `CONTACT_EMAIL` (lalu `ADSENSE`, `GA_ID` saat sudah ada). Isi `PYTHON_VERSION` = `3.12`.
5. Custom domains → tambahkan domain Anda.

Alternatif tanpa Git: jalankan build di komputer, lalu Cloudflare Pages → "Upload assets" → seret folder `dist`.

## SEO
- `SITE_UPDATED` di `build.py` dipakai untuk `<lastmod>` sitemap dan `dateModified`. Ubah hanya saat isi situs benar-benar berubah (bukan tiap build).
- Sitemap memuat pasangan bahasa (hreflang). Halaman 404 diberi `noindex`.
- Bila `CONTACT_EMAIL` kosong, halaman Kontak/Privasi menautkan formulir masukan, bukan tautan email kosong.

## Memperbarui aturan
Ubah `RULES` di `finance.js` (mis. batas upah JP tiap Maret), jalankan `node tests/test.js`, ubah `RULES_UPDATED` di `build.py`, lalu build ulang.

## GetStock (analisis saham)
- Halaman `/getstock/` berasal dari `src/getstock/` (disalin apa adanya oleh `build.py`). Tombol menuju halaman ini ada di bagian paling bawah footer semua halaman.
- Data saham diambil oleh Worker di `worker/getstock.js` (`/api/getstock/chart`, `/quote`, `/search`) dari Yahoo Finance dan di-cache 10 detik. Halaman memperbarui data otomatis tiap 15 detik.
- Harga IDX dari Yahoo Finance tertunda sekitar 10 menit; saham AS mendekati real-time.
- Menu GetStock: Pasar (IHSG, top gainers/losers, paling aktif, peta sektor, pasar global), Grafik & analisis (teknikal, fundamental, Insight GetWise, support/resistance, kalkulator lot, simulasi), Screener, Bandingkan, Portofolio & alert. Daftar saham IDX ada di `UNI` pada `src/getstock/features.js`.
- Pilihan pasar Indonesia/Amerika di header: watchlist, Pasar, Screener, dan Bandingkan mengikuti pasar yang dipilih (daftar saham AS di `UNI_US`).
- Time frame 1m, 5m, 15m, 30m, 1j, 4j (gabungan candle 1 jam), harian, mingguan, bulanan.
- Alat gambar grafik (`src/getstock/draw.js`): garis tren, garis diperpanjang, horizontal, vertikal, kotak, Fibonacci, teks, ukur, penghapus, magnet, undo. Klik gambar untuk memilih, tarik titik ujung/badan untuk mengedit, panel kecil untuk warna/tebal/hapus. Disimpan per saham di localStorage.
- Screener (`src/getstock/screener.js`): 16 rekomendasi screener + screener pribadi (aturan harga/teknikal/fundamental, disimpan di localStorage). Fundamental lewat `/api/getstock/fundamentals` (maks. 10 simbol).
- Prediksi (`src/getstock/forecast.js` = rumus murni, `prediksi.js` = tampilan): tren linear, Holt teredam, AR(5), Monte Carlo GBM, naif, gabungan, kanal regresi, skor sinyal MA/RSI/MACD + ATR, Fibonacci & support/resistance; uji mundur MAPE/arah/cakupan pita.
- Multi grafik (`src/getstock/multi.js`): 1, 2, atau 4 grafik (kiri atas, kanan atas, kiri bawah, kanan bawah), tiap panel punya kode saham & time frame sendiri; disimpan per pasar.
- Deteksi pola & sinyal multi-timeframe (`src/getstock/pola.js` = rumus murni, `pola-ui.js` = tampilan, `pola.css`): pola candlestick (engulfing, hammer, shooting star, doji, morning/evening star, three soldiers/crows) dan pola grafik (double bottom/top + garis leher, breakout/breakdown bervolume, divergence RSI) ditandai di grafik utama (tombol **Pola**) dan didaftar di kartu "Pola terdeteksi"; tabel sinyal harian/mingguan/bulanan dari 8 MA + 6 osilator. Diuji di `tests/getstock-pola.test.mjs`.
- Backtest (`strategi.js` = mesin murni, `backtest.js` = tampilan): golden/death cross, EMA, RSI, MACD, Bollinger, breakout + stop loss/take profit; dibanding beli & tahan (CAGR, drawdown, win rate, Sharpe), biaya IDX 0,15%/0,25%.
- Korelasi & sektor (`korelasi.js`): heatmap korelasi return harian (watchlist/pilihan sendiri) dan peta rotasi sektor vs indeks.
- Risiko & kekuatan relatif (`risiko.js` = rumus murni, `risiko-ui.js` + `risiko.css` = tampilan, uji `tests/risiko.test.mjs`): di Portofolio, kartu Analisis risiko (return/volatilitas tahunan, max drawdown, Sharpe, beta & korelasi vs IHSG/S&P 500, VaR 95%, sumbangan risiko per saham, saran alokasi risiko terkecil & Sharpe terbaik dengan batas porsi). Di Korelasi & kekuatan, peringkat kekuatan relatif (rating RS 1–99, return vs indeks 1/3/6/12 bulan, garis RS) dan pola musiman bulanan 10 tahun per saham (data bulanan `/api/getstock/chart?interval=1mo`).
- Halaman SEO per saham (`worker/saham.js`): `/saham/KODE` dan alamat pendek `/KODE`; 58 saham utama + emiten tambahan di `src/getstock/emiten-id.json` masuk sitemap; data Corporation, FAQ, dividen 12 bulan, tautan sektor/populer/sebelum-berikut. Kode BEI lain tetap bisa dibuka dan diindeks bila Yahoo punya datanya.
- Valuasi & keuangan (`valuasi-calc.js` = rumus murni, `valuasi.js` + `valuasi.css` = tampilan, API `/api/getstock/financials` di `worker/valuasi.js`): Graham number, DCF dua tahap dengan asumsi yang bisa diubah, PER/PBV sekarang vs rentang historis bulanan, tren laporan tahunan (pendapatan, laba, ROE, DER, margin, FCF) dan Piotroski F-score. Data dari Yahoo fundamentals-timeseries (±4–5 tahun buku), cache 12 jam; laporan USD untuk saham IDR dikonversi dengan kurs. Uji: `node tests/valuasi.test.mjs`.
- Ringkasan watchlist pagi lewat Telegram (`worker/ringkasan.js` = jadwal, D1 & bot; `worker/ringkasan-calc.js` = analisis & teks pesan, uji `tests/ringkasan.test.mjs`): opt-in per pengguna (menu Akun → "Ringkasan pagi", atau `/ringkasan_nyala` di bot). Hari bursa Senin–Jumat, cron 5 menit yang sama menyiapkan data 2 saham per putaran mulai 05:00 WIB (disimpan di tabel D1 `digest_sym`, dipakai bersama semua pengguna) lalu mengirim ringkasan mulai 08:00 WIB: sinyal multi-timeframe + perubahannya dari kemarin, pola baru, harga vs nilai wajar (dihitung ulang seminggu sekali), dan pergerakan besar (±5% sehari, ±10% seminggu, volume ≥2,5×, tertinggi/terendah 52 minggu). Maks. 15 saham per pengguna (watchlist Indonesia lalu AS). `/ringkasan` di bot mengirim ringkasan saat itu juga (jeda 2 menit).
- Kalender (`kalender.js`, API `/api/getstock/events`): ex-dividen, pembayaran dividen, laporan keuangan, stock split dari Yahoo; peringkat dividen 12 bulan. RUPS & IPO belum ada sumber gratis.
- Berita & sentimen (`berita.js`, API `/api/getstock/news` di `worker/stockextra.js`): Google News RSS + Yahoo, nada judul dari kamus kata Indonesia/Inggris.
- Beranda (`#beranda`, tampilan awal stock.getcomput.com; `beranda.js` + `beranda.css`, API `/api/getstock/beranda` di `worker/beranda.js`, uji `tests/beranda.test.mjs`): indeks, top naik/turun/paling aktif dari `/quote` (diperbarui tiap 60 detik), lalu sinyal harian yang baru berubah, pola baru 1–2 hari terakhir, sinyal terkuat searah 3 timeframe, suasana teknikal, dan 5 hasil teratas 4 kombinasi Screener gabungan. Bagian teknikal dibaca dari tabel D1 `screen` (tanpa panggilan Yahoo) dan di-cache Cloudflare 5 menit per pasar. Aturan filter & kombinasi screener ada di `gabungan-filter.js`, dipakai bersama menu Screener gabungan.
- Cek kesehatan (`worker/cek.js`, rumus dari `worker/calc.js`): buka **stock.getcomput.com/cek** lalu tekan *Mulai cek* (atau `/cek?mulai`). Semua sumber data (grafik harian/intraday/mingguan/bulanan, kutipan, pencarian, bulk, profil, fundamental, laporan keuangan, kalender, berita) dan rumus (indikator, pola, sinyal multi-timeframe, backtest, prediksi, musiman, valuasi, F-score, RS rating, risiko portofolio) dijalankan dengan data Yahoo asli untuk BBCA, ADRO, TLKM, AAPL, ^JKSE (bisa diganti). Hasil: lolos / perlu dilihat / gagal + pesan error; tombol *Salin laporan* menyalin hasilnya sebagai teks. API per bagian: `/api/getstock/cek?part=harga|fundamental|lain&symbol=…` dan `?part=pasar|banyak|saring&symbols=…`. Uji: `node tests/cek.test.mjs`.
- Bentuk data Yahoo yang ditangani: candle "langsung" ganda di akhir grafik mingguan/bulanan digabung dengan candle periodenya; emiten yang melapor dalam USD (mis. ADRO) mendapat PBV, nilai buku, dan pendapatan yang sudah dikonversi ke mata uang harga (`financialCurrency` dan `fx` ikut dikirim di `/profile`).
- Tampilan HP & tablet (≤900px, `src/getstock/mobile.js` + `mobile.css`): menu atas diganti bilah bawah (menu pertama, Grafik, Screener, Watchlist, Menu). Tombol Menu membuka semua menu (dibaca otomatis dari `#tabs`, jadi menu baru cukup ditambahkan di `#tabs`) plus tombol tema terang/gelap. Watchlist muncul sebagai panel geser dari bawah. Header ringkas satu baris dan bersembunyi saat scroll ke bawah. Tabel menahan kolom kode saham saat digeser, filter tampil dua kolom, deskripsi panjang dipotong 2 baris (ketuk untuk membuka). Desktop tidak berubah.
- Tema gelap/terang: tombol di header, diingat di browser (`localStorage.theme`), semua grafik ikut berganti warna.
- Pita info berjalan (`src/getstock/ticker.js`) mengikuti pasar Indonesia/AS. Roda mouse menggulir halaman; zoom roda hanya aktif setelah tombol Perbesar.
- Cloudflare Workers Builds: Deploy command produksi harus `npx wrangler deploy` (bukan `versions upload`, yang tidak menayangkan versi baru).
- Endpoint tambahan: `/api/getstock/bulk` (maks. 10 simbol, data harian untuk screener/bandingkan) dan `/api/getstock/profile` (fundamental, cache 6 jam). Semua endpoint multi-simbol dibatasi 10 simbol agar tetap di bawah batas 50 subrequest Workers gratis.

## Domain getcomput.com (wise. dan stock.)
- GetWise tayang di `https://wise.getcomput.com`, GetStock di `https://stock.getcomput.com` (Worker yang sama; diatur di `routes` pada `wrangler.jsonc`). Zona DNS getcomput.com harus aktif di Cloudflare sebelum deploy, kalau tidak deploy gagal.
- `worker/index.js` mengalihkan (301) semua alamat lama `*.workers.dev` ke domain baru: `/getstock/...` ke `stock.getcomput.com`, sisanya ke `wise.getcomput.com`. `wise.getcomput.com/getstock/` juga dialihkan ke `stock.getcomput.com`.
- Di stock., halaman lain selain GetStock dialihkan ke wise.; `robots.txt` dan `sitemap.xml` stock. dibuat oleh Worker.
- Variabel build: `SITE_BASE` (GetWise), `STOCK_BASE`, `COMPUT_BASE`. Footer semua halaman menautkan ketiga situs.
- Deploy lewat GitHub Actions (`.github/workflows/deploy.yml`). Setelah workflow berjalan, putuskan sambungan Git di Cloudflare Workers Builds supaya tidak deploy dua kali.

## Logo dan bilah keluarga GetComput
- Logo tiap produk ada di `src/static/img/brand/` (`getcomput.svg`, `getwise.svg`, `getstock.svg`, plus PNG GetStock). Gaya seragam: ubin 64×64 sudut 15, warna khas tiap produk, aksen terang di kanan atas.
- Bilah tipis "Keluarga GetComput" di atas header ada di `src/templates/base.html` (GetWise), `src/getstock/index.html`, dan `worker/saham.js`. CSS-nya `.gcfam` (ada salinan yang sama di repo comput).
- GetStock memakai palet indigo sesuai logonya.

## Halaman SEO per saham (stock.getcomput.com/saham/...)
- `worker/saham.js` merender `/saham/` (daftar) dan `/saham/BBCA` (harga, kinerja, MA/RSI, fundamental, profil, saham sesektor) di server, dengan cache 15 menit.
- Daftar saham diambil dari `UNI_ID`/`UNI_US` di `features.js`, lalu ditulis `build.py` ke `dist/getstock/symbols.json`. Sitemap stock. berisi semua halaman ini.
- Kode di luar daftar tetap bisa dibuka (IDX, `.JK`), tetapi diberi `noindex`.

## Akun, sinkronisasi cloud, dan alert Telegram/email (GetStock)
- Backend: `worker/akun.js` (`/api/akun/*`), database Cloudflare D1 (binding `DB`, nama `getstock`). Tabel dibuat otomatis saat pertama dipakai; database dibuat otomatis oleh `wrangler deploy` (auto-provisioning, perlu izin token **D1: Edit**).
- Frontend: `src/getstock/akun.js` + `akun.css` (tombol Masuk di header, dialog akun, catatan di kartu Alert harga). Modul lain tetap memakai `GS.store`; `akun.js` membungkus `store.set` untuk mengunggah perubahan dan mengirim event `storage` saat data dari cloud masuk.
- Yang tersinkron: `watch_id`, `watch_us`, `pf`, `alerts`, `screeners`, `tx` (yang lebih baru menang; saat pertama masuk, data lokal digabung ke cloud).
- Login: Telegram (kode + tombol Start di bot, tanpa /setdomain) atau email magic link (opsional, lewat Resend).
- Cron Trigger `*/5 * * * *` (`runAlerts`): cek harga alert aktif selama jam bursa (IDX/AS; kripto/valas kapan saja), maks. 30 simbol & 15 notifikasi per putaran, lalu kirim ke Telegram/email. Alert yang tercapai dicatat di tabel `hits` supaya tidak terkirim dua kali; "Aktifkan lagi" memberi `armed` baru.
- Pengaturan Worker: Secret `TG_BOT_TOKEN` (wajib untuk Telegram; webhook & menu bot dipasang otomatis), Secret `RESEND_API_KEY` dan Text `MAIL_FROM` (opsional, untuk email).
- Perintah bot: `/alert` (daftar alert aktif), `/mati`, `/nyala`.
- Riwayat transaksi portofolio: `src/getstock/transaksi.js` (rumus murni, diuji `tests/transaksi.test.mjs`) + `transaksi-ui.js` (kartu *Riwayat transaksi* di menu Portofolio). Transaksi beli/jual/dividen (+ fee) disimpan di kunci `tx`; kepemilikan `pf` untuk kode yang punya transaksi dihitung ulang dari riwayat (metode harga rata-rata), jadi tabel Kepemilikan, analisis risiko, dan halaman Akun tetap membaca `pf`. Kode tanpa transaksi (data lama) tetap dipakai apa adanya dan otomatis jadi "saldo awal" saat transaksi pertamanya dicatat. Grafik Akun mengikuti transaksi dan menampilkan untung terealisasi, dividen, dan fee.
- Impor riwayat transaksi dari CSV: `src/getstock/impor.js` (rumus murni, diuji `tests/impor.test.mjs`) + `impor-ui.js` + `impor.css` (tombol *Impor dari CSV* dan *Unduh template CSV* di kartu Riwayat transaksi). Membaca template GetStock atau ekspor sekuritas yang disimpan sebagai CSV: pemisah koma/titik koma/tab, baris info di atas judul, angka format Indonesia/Inggris, tanggal hari/bulan/tahun atau bulan/hari/tahun, jumlah lot atau lembar, fee dari kolom fee atau selisih nilai bersih. Kolom ditebak dari namanya dan bisa diubah; pratinjau menandai baris baru, yang sudah ada di riwayat (tidak dicentang), kembar di file, dan yang tidak terbaca. Kepemilikan lama diganti bila riwayat yang diimpor lengkap, atau jadi saldo awal bila file hanya berisi penjualan/dividen. Disimpan lewat `G.ledger.replace` (cek jual melebihi kepemilikan), jadi ikut tersinkron ke akun.

## Screener gabungan (fundamental + teknikal)
- Menu **Screener gabungan** (`src/getstock/gabungan.js` + `gabungan.css`): saring semua saham di `symbols.json` (±278 IDX + ±51 AS) sekaligus dengan margin of safety nilai wajar, Piotroski F-score, sinyal harian/mingguan/bulanan, pola 10 hari terakhir, rating RS vs IHSG/S&P 500, plus sektor, nilai transaksi, PER, ROE, dan uptrend. Ada 6 kombinasi siap pakai; filter disimpan di localStorage (`gbF`).
- Data dihitung di Worker (`worker/gabungan.js`) memakai modul yang sama dengan halaman (`pola.js`, `valuasi-calc.js`, `risiko.js`) dan disimpan di tabel D1 `screen` (dibuat otomatis). Teknikal basi setelah 6 jam, fundamental setelah 3 hari; rating RS dan MoS dihitung saat dibaca.
- `GET /api/getstock/gabungan?market=id|us` (semua baris, satu kueri) dan `GET /api/getstock/gabungan/hitung?symbols=A,B` (maks. 2, hitung sekarang). Halaman otomatis menghitung bila yang belum ada ≤ 12 saham; selebihnya ada tombol.
- Cron Trigger `*/10 * * * *` (`refreshGabungan`) memperbarui saham paling basi dalam anggaran subrequest per putaran (Var opsional `GABUNGAN_BUDGET`, bawaan 40; naikkan di paket berbayar supaya pengisian awal lebih cepat). Dengan bawaan, pengisian awal ±330 saham butuh beberapa jam. Tiap putaran juga dibatasi maks. 3 bagian (Var opsional `GABUNGAN_MAX`) supaya CPU tidak melewati 10 ms di paket gratis; naikkan bila log Workers tidak pernah menunjukkan "Exceeded CPU time limit". Hasil tiap saham langsung disimpan begitu selesai.
- Hemat kuota paket gratis: file JS/CSS GetStock, `/static/*`, dan favicon disajikan langsung dari aset tanpa menjalankan Worker (`run_worker_first` di `wrangler.jsonc`), dan JS/CSS GetStock disimpan setahun di browser (aman karena URL-nya memakai `?v=`). Refresh otomatis halaman tiap 15 detik hanya saat bursa buka dan halaman dipakai; selain itu tiap 5 menit. Sinkron akun tiap 5 menit.
- Uji: `node tests/gabungan.test.mjs`.
- Akun email + kata sandi (tanpa layanan email, tetap gratis): `/api/akun/email/daftar`, `/email/masuk`, `/password`. Kata sandi di-hash PBKDF2-SHA256 (25.000 iterasi, ±5 ms CPU, cocok untuk batas paket gratis) di kolom `users.pw`; percobaan salah dibatasi 8 kali per 15 menit per email. Satu akun bisa punya Telegram dan email sekaligus (tambahkan dari dialog Akun).
- Lupa kata sandi (`/email/lupa` → `/email/reset`): tautan `?reset=` dikirim lewat bot Telegram yang terhubung ke akun, atau lewat email bila `RESEND_API_KEY` diisi. Setelah kata sandi diganti, sesi di perangkat lain dikeluarkan.
- Halaman Akun (`#akun`, `src/getstock/akunpage.js`), dibuka dari ikon orang di header: profil akun (foto profil & username lewat Edit profil, pengaturan, keluar), ringkasan kepemilikan hanya-baca (tambah/ubah/hapus dan tanggal mulai di menu Portofolio & alert), serta grafik nilai portofolio harian sejak tanggal mulai. Kepemilikan tetap kunci `pf` (`{ s, lot, avg, d }`, `d` = tanggal mulai WIB, otomatis tanggal input) sehingga sama dengan menu Portofolio dan ikut tersinkron ke akun.
- Foto profil & username: `PATCH /api/akun/profil`. Foto dipotong persegi dan diperkecil ke 160 px JPEG di browser (±10 KB), disimpan di kolom `users.avatar` (D1) dan disajikan dari `/api/akun/foto/<id>?v=` dengan cache 1 tahun, jadi tetap dalam paket gratis tanpa R2. Username unik, huruf kecil.

## Aplikasi HP (PWA) & notifikasi push
- GetStock bisa dipasang ke layar utama HP/laptop: `src/getstock/manifest.webmanifest` (ikon di `src/static/img/brand/getstock-192.png`, `-512.png`, `-maskable-512.png`, `-badge-96.png`) dan service worker `src/getstock/sw.js`, yang disajikan Worker di `/sw.js` (tanpa cache panjang) supaya mencakup seluruh stock.getcomput.com.
- Service worker hanya menangani notifikasi push dan salinan halaman utama untuk saat offline; API, JS/CSS, dan gambar tidak disentuh, jadi kuota Workers tidak bertambah (manifest juga disajikan langsung dari aset).
- Tampilan: `src/getstock/aplikasi.js` + `aplikasi.css`: tombol *Pasang aplikasi* di header (desktop) atau pita kecil di atas menu bawah (HP, bisa ditutup), dan kartu *Aplikasi & notifikasi HP* di menu Portofolio & alert (pasang, aktifkan/matikan notifikasi, kirim tes, petunjuk iPhone).
- Server: `worker/push.js` (rute `/api/akun/push/key`, `/sub`, `/test`). Kunci VAPID dibuat otomatis sekali dan disimpan di tabel D1 `meta`, jadi tidak perlu pengaturan atau layanan berbayar. Langganan per perangkat di tabel `push_subs` (maks. 10 per akun). Isi notifikasi dienkripsi (RFC 8291) dan ditandatangani VAPID (RFC 8292) dengan WebCrypto; diuji `node tests/push.test.mjs` memakai vektor uji RFC.
- Saat alert tercapai (cron 5 menit atau saat halaman terbuka), notifikasi dikirim ke Telegram, email, dan push sekaligus. Di cron, push dikirim ke maks. 3 perangkat terbaru per akun supaya tetap di bawah batas 50 subrequest paket gratis. Langganan yang sudah tidak berlaku (404/410) dihapus otomatis. Keluar akun melepas notifikasi perangkat itu.
- iPhone/iPad: notifikasi hanya bisa setelah GetStock dipasang lewat Safari → Bagikan → Tambah ke Layar Utama (iOS 16.4+).
