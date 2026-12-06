// Artikel edukasi GetStock: analisis teknikal dan alat GetStock.
// Format tiap artikel dijelaskan di worker/belajar.js.

export const TEKNIKAL = [
  {
    slug: 'cara-membaca-rsi',
    kat: 'Analisis teknikal',
    title: 'Cara Membaca RSI Saham: Arti Jenuh Beli, Jenuh Jual, dan Divergensi',
    h1: 'Cara membaca RSI (Relative Strength Index) pada grafik saham',
    desc: 'Panduan lengkap RSI untuk saham Indonesia: rumus RSI 14, arti angka 70 dan 30, divergensi, kesalahan umum, dan cara mengecek RSI di GetStock.',
    published: '2026-12-06',
    tools: [['/#saham', 'Buka grafik dengan indikator RSI'], ['/#screener', 'Screener RSI jenuh jual'], ['/#backtest', 'Uji strategi RSI di Backtest']],
    stocks: ['BBCA', 'BBRI', 'TLKM', 'ASII', 'ANTM'],
    body: `
<p>RSI atau <i>Relative Strength Index</i> adalah salah satu indikator teknikal yang paling sering dipakai investor ritel di Indonesia. Indikator ini dikembangkan oleh J. Welles Wilder pada 1978 dan tujuannya sederhana: mengukur seberapa kuat kenaikan dibanding penurunan harga dalam periode tertentu. Hasilnya berupa angka 0 sampai 100 yang tampil sebagai garis di bawah grafik harga.</p>
<p>Artikel ini membahas cara menghitung RSI, cara membacanya, jebakan yang sering membuat pemula salah langkah, dan cara memakainya bersama alat lain di GetStock.</p>

<h2>Rumus RSI secara singkat</h2>
<p>RSI standar memakai 14 periode (14 hari untuk grafik harian). Langkahnya:</p>
<ol>
<li>Hitung perubahan harga penutupan setiap hari. Hari yang naik dicatat sebagai <b>kenaikan</b>, hari yang turun sebagai <b>penurunan</b> (nilai positif).</li>
<li>Ambil rata-rata kenaikan dan rata-rata penurunan selama 14 hari. Setelah itu rata-rata diperhalus dengan metode Wilder: rata-rata baru = (rata-rata lama × 13 + nilai hari ini) ÷ 14.</li>
<li>Hitung <b>RS</b> = rata-rata kenaikan ÷ rata-rata penurunan.</li>
<li><b>RSI = 100 − 100 ÷ (1 + RS)</b>.</li>
</ol>
<p>Contoh: bila rata-rata kenaikan 14 hari Rp60 dan rata-rata penurunannya Rp30, maka RS = 2 dan RSI = 100 − 100 ÷ 3 ≈ 66,7. Artinya tekanan beli dalam dua pekan terakhir kira-kira dua kali tekanan jual.</p>

<h2>Arti angka RSI</h2>
<table>
<thead><tr><th>Nilai RSI</th><th>Istilah umum</th><th>Cara membaca yang wajar</th></tr></thead>
<tbody>
<tr><td>70 ke atas</td><td>Jenuh beli (<i>overbought</i>)</td><td>Kenaikan sudah sangat cepat. Bisa berlanjut, tapi risiko koreksi jangka pendek meningkat.</td></tr>
<tr><td>50 – 70</td><td>Momentum positif</td><td>Pembeli lebih dominan. Sering terlihat pada saham yang sedang tren naik.</td></tr>
<tr><td>30 – 50</td><td>Momentum lemah</td><td>Penjual lebih dominan, tetapi belum ekstrem.</td></tr>
<tr><td>30 ke bawah</td><td>Jenuh jual (<i>oversold</i>)</td><td>Penurunan sudah sangat cepat. Peluang pantulan ada, tetapi tren turun bisa saja berlanjut.</td></tr>
</tbody>
</table>
<p>Hal yang perlu diingat: <b>jenuh beli bukan sinyal jual dan jenuh jual bukan sinyal beli</b>. Saham dengan tren naik yang kuat bisa bertahan di atas 70 selama berminggu-minggu. Sebaliknya saham yang fundamentalnya memburuk bisa berada di bawah 30 lama sekali.</p>

<h2>Tiga cara memakai RSI</h2>
<h3>1. Batas 70/30 sebagai peringatan</h3>
<p>Cara paling dasar adalah memakai RSI sebagai lampu kuning. Saat RSI menembus 70, investor yang sudah untung bisa mulai menimbang apakah perlu mengamankan sebagian keuntungan. Saat RSI di bawah 30, investor yang memang sudah tertarik pada saham itu karena alasan fundamental bisa mulai memantau tanda pembalikan, misalnya candle naik dengan volume besar.</p>
<h3>2. Garis tengah 50 untuk membaca tren</h3>
<p>Banyak analis lebih memperhatikan angka 50. Pada tren naik, RSI cenderung bergerak di kisaran 40–80 dan sering memantul di sekitar 40–50. Pada tren turun, RSI cenderung bergerak di 20–60 dan sering tertahan di 50–60. Jadi pertanyaan "apakah RSI bertahan di atas 50?" sering lebih berguna daripada "apakah RSI sudah 30?".</p>
<h3>3. Divergensi</h3>
<p>Divergensi terjadi ketika harga dan RSI bergerak berlawanan arah:</p>
<ul>
<li><b>Divergensi bearish:</b> harga membuat puncak lebih tinggi, tetapi puncak RSI lebih rendah. Kenaikan terakhir terjadi dengan momentum yang melemah.</li>
<li><b>Divergensi bullish:</b> harga membuat dasar lebih rendah, tetapi dasar RSI lebih tinggi. Penurunan terakhir terjadi dengan tekanan jual yang mulai berkurang.</li>
</ul>
<p>Divergensi bukan jaminan pembalikan. Ia lebih tepat dibaca sebagai tanda bahwa tren mulai kehilangan tenaga. Konfirmasi tetap dibutuhkan, misalnya harga menembus garis tren atau moving average.</p>

<h2>Kesalahan umum saat memakai RSI</h2>
<ul>
<li><b>Membeli hanya karena RSI di bawah 30.</b> Saham bisa terus turun karena berita buruk, laporan keuangan jelek, atau tekanan jual besar. RSI tidak tahu penyebabnya.</li>
<li><b>Mengabaikan time frame.</b> RSI pada grafik 5 menit dan grafik harian bisa memberi cerita yang sangat berbeda. Tentukan dulu Anda trader harian, swing, atau investor jangka panjang.</li>
<li><b>Memakai RSI pada saham yang tidak likuid.</b> Saham dengan transaksi sangat tipis bisa membuat RSI melonjak atau anjlok hanya karena satu-dua transaksi.</li>
<li><b>Mengubah periode seenaknya.</b> RSI 7 lebih sensitif dan lebih banyak sinyal palsu; RSI 21 lebih halus tapi lambat. Bila ingin mengganti, uji dulu hasilnya.</li>
</ul>

<h2>Cara mengecek RSI di GetStock</h2>
<ol>
<li>Buka <a href="/#saham">Grafik &amp; analisis</a>, ketik kode saham, misalnya <a href="/saham/BBCA">BBCA</a>.</li>
<li>Aktifkan indikator RSI di bawah grafik. Ganti time frame (harian, mingguan, atau intraday) sesuai gaya Anda.</li>
<li>Ringkasan RSI 14 harian juga tampil di setiap halaman saham, misalnya <a href="/saham/TLKM">TLKM</a> atau <a href="/saham/ASII">ASII</a>, lengkap dengan keterangan jenuh beli, jenuh jual, atau netral.</li>
<li>Untuk mencari banyak saham sekaligus, pakai <a href="/#screener">Screener</a> dengan aturan RSI, misalnya RSI di bawah 30 dan harga di atas MA200.</li>
<li>Sebelum mengandalkan aturan RSI, uji di <a href="/#backtest">Backtest</a> dengan strategi "RSI jenuh jual / jenuh beli" dan bandingkan hasilnya dengan beli &amp; tahan.</li>
</ol>

<h2>Kesimpulan</h2>
<p>RSI membantu menjawab satu pertanyaan: seberapa kuat momentum harga belakangan ini. Angka 70 dan 30 berguna sebagai peringatan, garis 50 membantu membaca tren, dan divergensi memberi tanda awal melemahnya tren. RSI paling berguna bila dipadukan dengan tren (moving average), volume, dan kondisi fundamental perusahaan, bukan dipakai sendirian.</p>`,
    faq: [
      ['Berapa periode RSI yang paling umum?', 'Periode 14 adalah standar yang dipakai Wilder dan sebagian besar platform, termasuk GetStock. Periode lebih pendek lebih sensitif, periode lebih panjang lebih halus.'],
      ['Apakah RSI di bawah 30 berarti saham pasti naik?', 'Tidak. RSI di bawah 30 hanya menunjukkan penurunan yang sangat cepat. Harga bisa memantul, tetapi juga bisa terus turun bila penyebab penurunannya belum selesai.'],
      ['Apa beda RSI dan stochastic?', 'RSI membandingkan rata-rata kenaikan dan penurunan harga penutupan, sedangkan stochastic membandingkan harga penutupan dengan rentang tertinggi-terendah periode tertentu. Keduanya indikator momentum, tetapi stochastic biasanya lebih sensitif.'],
    ],
  },

  {
    slug: 'cara-membaca-macd',
    kat: 'Analisis teknikal',
    title: 'Cara Membaca MACD Saham: Garis MACD, Sinyal, dan Histogram',
    h1: 'Cara membaca MACD: garis MACD, garis sinyal, dan histogram',
    desc: 'Pelajari indikator MACD (12, 26, 9): cara hitung, arti persilangan garis sinyal, histogram, garis nol, divergensi, dan cara mengujinya di GetStock.',
    published: '2026-12-06',
    tools: [['/#saham', 'Tampilkan MACD di grafik'], ['/#backtest', 'Backtest strategi MACD'], ['/#screener', 'Cari saham dengan sinyal MACD']],
    stocks: ['BBRI', 'BMRI', 'UNVR', 'ICBP', 'GOTO'],
    body: `
<p>MACD (<i>Moving Average Convergence Divergence</i>) diperkenalkan Gerald Appel pada akhir 1970-an. Indikator ini menggabungkan dua hal sekaligus: arah tren dan kekuatan momentum. Karena itu MACD populer di kalangan trader swing yang memegang saham beberapa hari hingga beberapa minggu.</p>

<h2>Tiga komponen MACD</h2>
<p>Pengaturan standar MACD adalah <b>(12, 26, 9)</b>:</p>
<ul>
<li><b>Garis MACD</b> = EMA 12 hari − EMA 26 hari. EMA (<i>exponential moving average</i>) adalah rata-rata yang memberi bobot lebih besar pada harga terbaru.</li>
<li><b>Garis sinyal</b> = EMA 9 hari dari garis MACD.</li>
<li><b>Histogram</b> = garis MACD − garis sinyal. Batang di atas nol berarti MACD di atas sinyal, batang di bawah nol sebaliknya.</li>
</ul>
<p>Contoh: bila EMA12 saham sebesar Rp4.150 dan EMA26 sebesar Rp4.100, garis MACD bernilai +50. Bila garis sinyal +35, histogram bernilai +15. Nilai positif yang membesar menunjukkan momentum naik makin kuat.</p>

<h2>Cara membaca sinyal MACD</h2>
<h3>Persilangan garis sinyal</h3>
<p>Sinyal yang paling dikenal adalah saat garis MACD memotong garis sinyal:</p>
<ul>
<li><b>MACD memotong ke atas garis sinyal</b> dianggap tanda momentum mulai menguat (sering disebut <i>bullish crossover</i>).</li>
<li><b>MACD memotong ke bawah garis sinyal</b> dianggap tanda momentum melemah (<i>bearish crossover</i>).</li>
</ul>
<p>Persilangan yang terjadi jauh di bawah garis nol lalu bergerak naik biasanya lebih menarik diperhatikan daripada persilangan kecil di sekitar nol, yang sering hanya gerakan menyamping.</p>
<h3>Garis nol</h3>
<p>Garis MACD di atas nol berarti EMA12 di atas EMA26, yaitu harga jangka pendek lebih tinggi dari rata-rata jangka menengah. Ini mirip tanda tren naik. Saat MACD menyeberang dari negatif ke positif, banyak analis menganggap tren menengah mulai berbalik naik.</p>
<h3>Histogram</h3>
<p>Histogram adalah alat pembaca percepatan. Batang yang makin tinggi menunjukkan momentum bertambah, batang yang mulai memendek menunjukkan momentum melambat walau harga masih naik. Histogram yang memendek sering muncul sebelum persilangan terjadi, sehingga beberapa trader memakainya sebagai peringatan dini.</p>
<h3>Divergensi</h3>
<p>Sama seperti RSI, divergensi MACD muncul saat harga membuat puncak baru tetapi MACD tidak (bearish), atau harga membuat dasar baru tetapi MACD tidak (bullish). Divergensi lebih kuat bila terjadi di time frame harian atau mingguan.</p>

<h2>Kelemahan MACD</h2>
<ul>
<li><b>Terlambat.</b> MACD dibangun dari moving average, jadi sinyalnya selalu muncul setelah harga bergerak. Pada saham yang bergerak cepat, sebagian kenaikan sudah terlewat.</li>
<li><b>Banyak sinyal palsu saat pasar menyamping.</b> Saat harga bergerak dalam rentang sempit, garis MACD dan sinyal bisa berkali-kali bersilangan tanpa tren yang jelas. Biaya transaksi dari sinyal-sinyal ini bisa menggerus modal.</li>
<li><b>Nilai MACD tidak bisa dibandingkan antar saham.</b> MACD dalam satuan rupiah, jadi MACD +50 pada saham harga Rp9.000 tidak sama artinya dengan +50 pada saham Rp500.</li>
</ul>

<h2>Memadukan MACD dengan indikator lain</h2>
<p>Kombinasi yang sering dipakai:</p>
<ul>
<li><b>MACD + MA200:</b> hanya mengambil sinyal beli MACD saat harga di atas MA200 untuk mengikuti tren besar. Baca juga <a href="/belajar/moving-average-golden-cross">panduan moving average dan golden cross</a>.</li>
<li><b>MACD + RSI:</b> MACD menunjukkan arah, RSI menunjukkan apakah kenaikan sudah terlalu panas. Lihat <a href="/belajar/cara-membaca-rsi">cara membaca RSI</a>.</li>
<li><b>MACD + volume:</b> persilangan yang disertai volume di atas rata-rata lebih meyakinkan daripada persilangan dengan volume sepi.</li>
</ul>

<h2>Menguji MACD di GetStock</h2>
<p>Di <a href="/#backtest">Backtest GetStock</a>, pilih strategi "MACD memotong sinyal", isi parameter 12, 26, dan 9, lalu pilih saham dan periode. Hasilnya dibandingkan dengan beli &amp; tahan, lengkap dengan CAGR, drawdown maksimum, win rate, dan biaya transaksi BEI. Coba pada beberapa saham berbeda, misalnya <a href="/saham/BBRI">BBRI</a> yang cenderung bertren dan saham yang lebih banyak bergerak menyamping. Anda akan melihat bahwa strategi yang sama bisa sangat berbeda hasilnya. Panduan lengkapnya ada di <a href="/belajar/cara-backtest-strategi-saham">cara backtest strategi saham</a>.</p>

<h2>Kesimpulan</h2>
<p>MACD adalah indikator tren dan momentum dalam satu paket. Perhatikan posisi terhadap garis nol untuk arah tren, persilangan garis sinyal untuk perubahan momentum, dan histogram untuk percepatan. Karena sinyalnya terlambat dan rawan palsu saat pasar menyamping, MACD sebaiknya dikonfirmasi dengan tren, volume, dan diuji dulu sebelum dipakai.</p>`,
    faq: [
      ['Apa arti angka 12, 26, 9 pada MACD?', '12 dan 26 adalah periode EMA cepat dan lambat yang selisihnya membentuk garis MACD. 9 adalah periode EMA untuk garis sinyal.'],
      ['Mana lebih baik, MACD atau RSI?', 'Keduanya punya peran berbeda. MACD lebih cocok membaca arah dan perubahan tren, RSI lebih cocok membaca apakah gerakan sudah terlalu cepat. Banyak analis memakai keduanya bersama.'],
      ['Apakah MACD cocok untuk trading harian?', 'Bisa dipakai di grafik intraday, tetapi sinyal palsu biasanya lebih banyak. Uji dulu dengan time frame yang sama sebelum dipakai.'],
    ],
  },

  {
    slug: 'moving-average-golden-cross',
    kat: 'Analisis teknikal',
    title: 'Moving Average Saham: Cara Pakai MA20, MA50, MA200 dan Golden Cross',
    h1: 'Moving average, golden cross, dan death cross untuk pemula',
    desc: 'Penjelasan moving average (SMA dan EMA), arti MA20, MA50, MA200, golden cross dan death cross, kelemahannya, serta cara mengujinya di Backtest GetStock.',
    published: '2026-12-06',
    tools: [['/#saham', 'Tambahkan MA di grafik'], ['/#backtest', 'Backtest golden cross'], ['/#screener', 'Screener harga di atas MA200']],
    stocks: ['BBCA', 'TLKM', 'ADRO', 'AMRT', 'INDF'],
    body: `
<p>Moving average (MA) atau rata-rata bergerak adalah indikator teknikal paling dasar sekaligus paling banyak dipakai. Gagasannya sederhana: dengan merata-ratakan harga beberapa hari terakhir, gerakan harian yang berisik diperhalus sehingga arah tren lebih mudah terlihat.</p>

<h2>SMA dan EMA</h2>
<ul>
<li><b>SMA (Simple Moving Average)</b> adalah rata-rata biasa. MA20 = jumlah harga penutupan 20 hari terakhir ÷ 20. Setiap hari, harga terlama dibuang dan harga terbaru dimasukkan.</li>
<li><b>EMA (Exponential Moving Average)</b> memberi bobot lebih besar pada harga terbaru, sehingga bereaksi lebih cepat terhadap perubahan. EMA dipakai sebagai bahan MACD.</li>
</ul>
<p>Contoh SMA5: harga penutupan lima hari terakhir Rp1.000, Rp1.020, Rp1.010, Rp1.040, dan Rp1.030. Jumlahnya Rp5.100, jadi SMA5 = Rp1.020.</p>

<h2>Arti MA20, MA50, dan MA200</h2>
<table>
<thead><tr><th>MA</th><th>Kira-kira mewakili</th><th>Biasa dipakai untuk</th></tr></thead>
<tbody>
<tr><td>MA20</td><td>1 bulan perdagangan</td><td>Tren jangka pendek, trader swing</td></tr>
<tr><td>MA50</td><td>± 2,5 bulan</td><td>Tren jangka menengah</td></tr>
<tr><td>MA200</td><td>± 10 bulan (hampir setahun)</td><td>Tren jangka panjang, pemisah "pasar naik" dan "pasar turun"</td></tr>
</tbody>
</table>
<p>Aturan baca yang paling sederhana: harga di atas MA berarti harga sekarang lebih tinggi dari rata-rata periode itu, sehingga tren cenderung naik. Harga di bawah MA berarti sebaliknya. Bila harga di atas MA50 dan MA50 di atas MA200, tren biasanya dianggap naik dengan rapi. Setiap halaman saham GetStock, misalnya <a href="/saham/BBCA">BBCA</a>, menampilkan posisi harga terhadap MA20, MA50, dan MA200 secara otomatis.</p>

<h2>Golden cross dan death cross</h2>
<ul>
<li><b>Golden cross:</b> MA jangka pendek (umumnya MA50) memotong ke atas MA jangka panjang (MA200). Ini menandakan rata-rata harga terbaru sudah melampaui rata-rata jangka panjang, sering dibaca sebagai awal tren naik.</li>
<li><b>Death cross:</b> MA50 memotong ke bawah MA200, sering dibaca sebagai awal tren turun.</li>
</ul>
<p>Karena memakai MA200, sinyal ini sangat lambat. Saat golden cross terjadi, harga biasanya sudah naik cukup jauh dari titik terendahnya. Kelebihannya, sinyal ini jarang muncul sehingga biaya transaksinya kecil dan cocok untuk investor yang ingin aturan sederhana untuk tetap di pasar saat tren naik dan keluar saat tren turun panjang.</p>

<h2>MA sebagai support dan resistance dinamis</h2>
<p>Pada tren naik, harga sering turun mendekati MA20 atau MA50 lalu memantul kembali. Banyak pelaku pasar memperhatikan garis yang sama, sehingga garis tersebut bisa berperan seperti lantai (support). Pada tren turun, MA sering menjadi atap (resistance). Ini bukan hukum pasti, tetapi cukup sering terlihat sehingga layak diperhatikan. Untuk support dan resistance horizontal, baca <a href="/belajar/support-resistance-fibonacci">panduan support, resistance, dan Fibonacci</a>.</p>

<h2>Kelemahan moving average</h2>
<ul>
<li><b>Selalu terlambat</b> karena dihitung dari data masa lalu.</li>
<li><b>Sering memberi sinyal palsu saat harga menyamping.</b> Harga bisa naik-turun melintasi MA berkali-kali tanpa tren.</li>
<li><b>Tidak ada periode yang "paling benar".</b> MA yang bekerja baik di satu saham belum tentu cocok di saham lain atau di periode lain.</li>
</ul>

<h2>Menguji golden cross di GetStock</h2>
<ol>
<li>Buka <a href="/#backtest">Backtest</a> dan pilih strategi "Persilangan rata-rata (golden/death cross)". Parameter bawaannya MA cepat 50 dan MA lambat 200.</li>
<li>Pilih saham, misalnya <a href="/saham/TLKM">TLKM</a> atau <a href="/saham/ADRO">ADRO</a>, lalu jalankan.</li>
<li>Bandingkan CAGR dan drawdown maksimum dengan beli &amp; tahan. Pada banyak saham, golden cross tidak menang dalam total return, tetapi sering mengurangi kerugian terdalam.</li>
<li>Coba juga kombinasi lain (misalnya 20/50 atau EMA 12/26) untuk melihat pengaruh periode terhadap hasil.</li>
</ol>
<p>Untuk mencari saham yang sedang berada dalam tren naik, pakai <a href="/#screener">Screener</a> dengan aturan "harga di atas MA200" atau "MA50 di atas MA200".</p>

<h2>Kesimpulan</h2>
<p>Moving average adalah alat untuk membaca arah tren, bukan alat meramal. MA20, MA50, dan MA200 memberi gambaran tren pendek, menengah, dan panjang. Golden cross dan death cross adalah aturan tren yang sederhana dan lambat, lebih berguna untuk menghindari penurunan panjang daripada untuk menangkap titik terendah.</p>`,
    faq: [
      ['Apa itu golden cross?', 'Golden cross adalah saat moving average jangka pendek, umumnya MA50, memotong ke atas moving average jangka panjang, umumnya MA200. Sinyal ini sering dibaca sebagai awal tren naik.'],
      ['Lebih baik SMA atau EMA?', 'EMA lebih cepat bereaksi sehingga sinyal lebih awal tetapi lebih banyak sinyal palsu. SMA lebih halus dan lebih lambat. Pilihannya bergantung pada gaya trading dan sebaiknya diuji dulu.'],
      ['Kenapa MA200 begitu populer?', 'MA200 mewakili hampir satu tahun perdagangan dan dipantau banyak investor institusi, sehingga sering dipakai sebagai pemisah tren naik dan tren turun jangka panjang.'],
    ],
  },

  {
    slug: 'support-resistance-fibonacci',
    kat: 'Analisis teknikal',
    title: 'Support dan Resistance Saham: Cara Menentukan dan Memakai Fibonacci',
    h1: 'Support, resistance, dan Fibonacci retracement',
    desc: 'Cara menentukan level support dan resistance saham, arti breakout dan false breakout, Fibonacci retracement 38,2% dan 61,8%, serta alat gambar di GetStock.',
    published: '2026-12-06',
    tools: [['/#saham', 'Gambar garis dan Fibonacci di grafik'], ['/#prediksi', 'Lihat level support/resistance otomatis'], ['/#portofolio', 'Pasang alert harga di level penting']],
    stocks: ['BBNI', 'PGAS', 'MDKA', 'SMGR', 'KLBF'],
    body: `
<p>Support dan resistance adalah konsep paling tua dalam analisis teknikal. Hampir semua trader, apa pun indikatornya, memperhatikan area harga di mana saham sebelumnya berhenti turun atau berhenti naik. Area tersebut mencerminkan tempat banyak pembeli atau penjual pernah mengambil keputusan.</p>

<h2>Pengertian support dan resistance</h2>
<ul>
<li><b>Support</b> adalah area harga di mana penurunan cenderung tertahan karena minat beli meningkat. Bayangkan sebagai lantai.</li>
<li><b>Resistance</b> adalah area harga di mana kenaikan cenderung tertahan karena banyak yang ingin menjual. Bayangkan sebagai atap.</li>
</ul>
<p>Kata kuncinya adalah <b>area</b>, bukan satu angka persis. Support di sekitar Rp4.500 bisa berarti rentang Rp4.450–4.550.</p>

<h2>Cara menentukan support dan resistance</h2>
<ol>
<li><b>Titik balik sebelumnya.</b> Cari dasar dan puncak yang jelas di grafik harian. Semakin sering harga berbalik di area yang sama, semakin penting area itu.</li>
<li><b>Angka bulat.</b> Harga seperti Rp1.000, Rp5.000, atau Rp10.000 sering menjadi area psikologis karena banyak order dipasang di sana.</li>
<li><b>Area volume besar.</b> Harga di mana banyak saham berpindah tangan sering menjadi acuan biaya rata-rata banyak investor.</li>
<li><b>Moving average.</b> MA50 dan MA200 sering bertindak sebagai support atau resistance dinamis. Lihat <a href="/belajar/moving-average-golden-cross">panduan moving average</a>.</li>
</ol>

<h2>Perubahan peran: support menjadi resistance</h2>
<p>Ketika support jebol, area itu sering berubah menjadi resistance. Logikanya: investor yang membeli di area support lalu melihat harga turun akan senang menjual di harga modal ketika harga kembali ke sana. Hal sebaliknya berlaku saat resistance ditembus dan berubah menjadi support.</p>

<h2>Breakout dan false breakout</h2>
<p><b>Breakout</b> terjadi ketika harga menembus resistance (atau support) dan bertahan. <b>False breakout</b> terjadi ketika harga sempat menembus, lalu cepat kembali ke dalam rentang. Beberapa cara mengurangi risiko false breakout:</p>
<ul>
<li>Tunggu penutupan harian di atas resistance, bukan hanya sentuhan di tengah hari.</li>
<li>Perhatikan volume: breakout yang sehat biasanya disertai volume di atas rata-rata.</li>
<li>Waspadai breakout saat pasar secara umum (IHSG) sedang lemah.</li>
</ul>
<p>Strategi "Breakout tertinggi N hari" di <a href="/#backtest">Backtest GetStock</a> menguji ide ini secara sistematis: beli saat harga menembus harga tertinggi 20 hari, keluar saat menembus harga terendah 10 hari.</p>

<h2>Fibonacci retracement</h2>
<p>Fibonacci retracement membagi jarak antara titik terendah dan tertinggi sebuah gerakan menjadi level-level persentase: <b>23,6%, 38,2%, 50%, 61,8%, dan 78,6%</b>. Level ini dipakai untuk menebak sampai mana koreksi bisa berjalan sebelum tren berlanjut.</p>
<p>Contoh: saham naik dari Rp2.000 ke Rp3.000 (jarak Rp1.000). Level retracement 38,2% berada di Rp3.000 − Rp382 = Rp2.618, level 50% di Rp2.500, dan level 61,8% di Rp2.382. Bila harga terkoreksi lalu memantul di sekitar Rp2.600, artinya koreksi masih dangkal dan tren naik terlihat sehat.</p>
<p>Perlu diingat, angka Fibonacci tidak punya dasar ekonomi khusus. Level ini bekerja sejauh banyak pelaku pasar memperhatikannya. Paling berguna bila bertemu dengan support lain, misalnya titik balik sebelumnya atau MA50.</p>

<h2>Memakai alat GetStock</h2>
<ul>
<li>Di <a href="/#saham">Grafik &amp; analisis</a>, alat gambar menyediakan garis horizontal, garis tren, kotak, dan Fibonacci. Fitur magnet membantu menempelkan titik ke harga tertinggi/terendah candle. Gambar disimpan per saham di browser Anda.</li>
<li>Panel <a href="/#prediksi">Prediksi</a> menghitung level Fibonacci dan support/resistance secara otomatis dari data historis.</li>
<li>Pasang <a href="/#portofolio">alert harga</a> di level support atau resistance agar diberi tahu lewat Telegram atau email saat harga mendekati area itu.</li>
</ul>

<h2>Kesimpulan</h2>
<p>Support dan resistance adalah peta area harga yang penting bagi pelaku pasar. Tentukan dari titik balik, angka bulat, volume, dan moving average. Gunakan konfirmasi penutupan dan volume untuk breakout, dan perlakukan Fibonacci sebagai alat bantu tambahan, bukan ramalan.</p>`,
    faq: [
      ['Apa beda support dan resistance?', 'Support adalah area di mana penurunan harga cenderung tertahan, resistance adalah area di mana kenaikan harga cenderung tertahan.'],
      ['Level Fibonacci mana yang paling penting?', 'Level 38,2%, 50%, dan 61,8% paling sering diperhatikan. Level 50% sebenarnya bukan angka Fibonacci, tetapi dipakai karena banyak trader mengamatinya.'],
      ['Bagaimana tahu breakout itu asli?', 'Tidak ada cara pasti, tetapi penutupan harian di atas resistance, volume di atas rata-rata, dan kondisi pasar yang mendukung membuat breakout lebih meyakinkan.'],
    ],
  },

  {
    slug: 'cara-memakai-screener-saham',
    kat: 'Alat GetStock',
    title: 'Cara Memakai Screener Saham: Menyaring Saham Teknikal dan Fundamental',
    h1: 'Cara memakai screener saham GetStock',
    desc: 'Panduan screener saham: apa itu screener, contoh aturan teknikal dan fundamental, cara membuat screener pribadi di GetStock, dan kesalahan yang perlu dihindari.',
    published: '2026-12-06',
    tools: [['/#screener', 'Buka Screener GetStock'], ['/#bandingkan', 'Bandingkan hasil screener'], ['/saham/', 'Daftar halaman saham']],
    stocks: ['BBCA', 'BBRI', 'ICBP', 'PTBA', 'ITMG'],
    body: `
<p>Bursa Efek Indonesia memiliki lebih dari 900 emiten. Tidak ada yang sanggup membuka grafik semuanya satu per satu setiap hari. <b>Screener</b> adalah alat untuk menyaring daftar saham berdasarkan aturan tertentu, sehingga Anda hanya perlu memeriksa sedikit kandidat yang memenuhi kriteria.</p>

<h2>Jenis aturan screener</h2>
<h3>Aturan harga dan likuiditas</h3>
<ul>
<li>Harga minimum, misalnya di atas Rp200, untuk menghindari saham yang sangat mudah dimainkan.</li>
<li>Kenaikan atau penurunan dalam periode tertentu, misalnya naik lebih dari 10% dalam sebulan.</li>
<li>Volume atau nilai transaksi, untuk memastikan saham mudah dibeli dan dijual.</li>
</ul>
<h3>Aturan teknikal</h3>
<ul>
<li>Harga di atas MA200 (tren jangka panjang naik).</li>
<li>MA50 di atas MA200 (pernah terjadi golden cross).</li>
<li>RSI di bawah 30 (jenuh jual) atau di atas 70 (jenuh beli). Lihat <a href="/belajar/cara-membaca-rsi">cara membaca RSI</a>.</li>
<li>Harga dekat titik tertinggi 52 minggu (momentum kuat).</li>
</ul>
<h3>Aturan fundamental</h3>
<ul>
<li>PER di bawah angka tertentu, misalnya di bawah 15. Lihat <a href="/belajar/apa-itu-per-saham">apa itu PER</a>.</li>
<li>PBV di bawah 1 atau di bawah rata-rata sektor. Lihat <a href="/belajar/apa-itu-pbv-saham">apa itu PBV</a>.</li>
<li>ROE di atas 15% sebagai tanda perusahaan efisien memakai modal.</li>
<li>Dividend yield di atas 4% untuk investor pencari dividen. Lihat <a href="/belajar/dividen-yield-saham">panduan dividen yield</a>.</li>
<li>DER rendah untuk menghindari perusahaan dengan utang besar.</li>
</ul>

<h2>Contoh kombinasi screener</h2>
<table>
<thead><tr><th>Tujuan</th><th>Contoh aturan</th></tr></thead>
<tbody>
<tr><td>Saham berkualitas di tren naik</td><td>ROE &gt; 15%, harga &gt; MA200, MA50 &gt; MA200</td></tr>
<tr><td>Saham dividen</td><td>Dividend yield &gt; 4%, payout ratio &lt; 80%, DER rendah</td></tr>
<tr><td>Kandidat pantulan</td><td>Harga &gt; MA200 (tren besar naik) dan RSI &lt; 35 (koreksi jangka pendek)</td></tr>
<tr><td>Valuasi murah</td><td>PER &lt; 10, PBV &lt; 1,2, laba bersih positif</td></tr>
</tbody>
</table>
<p>Kombinasi teknikal dan fundamental biasanya lebih berguna daripada satu jenis saja. Aturan fundamental membantu memilih perusahaan yang layak, aturan teknikal membantu menilai waktu dan arah tren.</p>

<h2>Langkah memakai Screener GetStock</h2>
<ol>
<li>Buka <a href="/#screener">Screener</a> dan pilih pasar Indonesia atau Amerika di bagian atas halaman. Screener menyaring daftar saham utama GetStock di pasar yang dipilih.</li>
<li>Pilih salah satu dari 16 rekomendasi screener siap pakai untuk melihat cara kerjanya.</li>
<li>Untuk aturan sendiri, buat <b>screener pribadi</b>: tambahkan aturan harga, teknikal, atau fundamental, lalu simpan. Screener pribadi tersimpan di browser dan bisa tersinkron ke akun bila Anda masuk.</li>
<li>Klik kode saham pada hasil untuk membuka grafiknya, atau buka halaman ringkasannya, misalnya <a href="/saham/ICBP">ICBP</a>.</li>
<li>Masukkan beberapa kandidat ke <a href="/#bandingkan">Bandingkan</a> untuk melihat kinerja relatifnya dalam satu grafik.</li>
</ol>

<h2>Kesalahan umum</h2>
<ul>
<li><b>Membeli semua hasil screener.</b> Screener hanya memperkecil daftar. Setiap kandidat tetap perlu dibaca laporan keuangan dan beritanya.</li>
<li><b>Aturan terlalu banyak.</b> Sepuluh aturan sekaligus sering membuat hasil kosong, atau hanya menyisakan saham yang kebetulan cocok.</li>
<li><b>Lupa konteks sektor.</b> PER 8 bisa murah untuk bank tetapi wajar untuk batu bara yang labanya naik-turun mengikuti harga komoditas. Bandingkan dengan saham sesektor.</li>
<li><b>Data fundamental yang tertinggal.</b> Rasio dihitung dari laporan keuangan terakhir. Laba yang melonjak sekali karena penjualan aset bisa membuat PER terlihat murah palsu.</li>
</ul>

<h2>Kesimpulan</h2>
<p>Screener adalah alat penyaring, bukan alat pemilih. Mulailah dengan sedikit aturan yang sesuai tujuan Anda, gabungkan kriteria fundamental dan tren, lalu periksa setiap kandidat lebih dalam sebelum mengambil keputusan.</p>`,
    faq: [
      ['Apa itu screener saham?', 'Screener saham adalah alat yang menyaring daftar saham berdasarkan aturan tertentu, misalnya PER di bawah 15 atau harga di atas MA200, sehingga Anda hanya memeriksa kandidat yang relevan.'],
      ['Apakah Screener GetStock gratis?', 'Ya. Screener rekomendasi dan screener pribadi bisa dipakai tanpa biaya. Masuk ke akun hanya diperlukan bila ingin menyinkronkan screener antar perangkat.'],
      ['Seberapa sering data screener diperbarui?', 'Data harga mengikuti pembaruan GetStock (harga IDX biasanya tertunda sekitar 10 menit). Data fundamental mengikuti laporan keuangan terakhir yang tersedia.'],
    ],
  },

  {
    slug: 'cara-backtest-strategi-saham',
    kat: 'Alat GetStock',
    title: 'Cara Backtest Strategi Saham: CAGR, Drawdown, Win Rate, dan Sharpe',
    h1: 'Cara backtest strategi saham dan membaca hasilnya',
    desc: 'Apa itu backtest, cara menguji strategi golden cross, RSI, MACD, dan breakout di GetStock, arti CAGR, drawdown, win rate, Sharpe ratio, dan jebakan overfitting.',
    published: '2026-12-06',
    tools: [['/#backtest', 'Buka Backtest GetStock'], ['/#prediksi', 'Uji mundur model prediksi'], ['/#saham', 'Lihat grafik saham']],
    stocks: ['BBCA', 'BBRI', 'TLKM', 'ANTM', 'UNTR'],
    body: `
<p>Banyak aturan trading terdengar meyakinkan: "beli saat RSI di bawah 30", "beli saat golden cross". Pertanyaannya, apakah aturan itu benar-benar menghasilkan keuntungan di masa lalu, setelah dikurangi biaya transaksi? <b>Backtest</b> adalah cara menjawabnya dengan menjalankan aturan tersebut pada data historis secara konsisten.</p>

<h2>Cara kerja backtest</h2>
<ol>
<li>Tentukan aturan masuk dan keluar yang jelas, misalnya "beli saat MA50 memotong ke atas MA200, jual saat memotong ke bawah".</li>
<li>Jalankan aturan itu hari demi hari pada data historis. Sinyal yang muncul hari ini dieksekusi pada hari berikutnya, karena di dunia nyata Anda baru tahu harga penutupan setelah pasar tutup.</li>
<li>Kurangi setiap transaksi dengan biaya. GetStock memakai asumsi biaya beli 0,15% dan jual 0,25% untuk saham BEI (biaya jual termasuk pajak penjualan 0,1%). Biaya sebenarnya berbeda antar sekuritas.</li>
<li>Bandingkan hasilnya dengan strategi paling sederhana: <b>beli &amp; tahan</b> sepanjang periode yang sama.</li>
</ol>

<h2>Membaca hasil backtest</h2>
<table>
<thead><tr><th>Ukuran</th><th>Arti</th><th>Yang perlu diperhatikan</th></tr></thead>
<tbody>
<tr><td>Total return</td><td>Keuntungan total dari awal sampai akhir</td><td>Bandingkan dengan beli &amp; tahan</td></tr>
<tr><td>CAGR</td><td>Pertumbuhan rata-rata per tahun (majemuk)</td><td>Lebih adil untuk membandingkan periode berbeda</td></tr>
<tr><td>Drawdown maksimum</td><td>Penurunan terdalam dari puncak nilai portofolio</td><td>Apakah Anda sanggup menahan penurunan sebesar itu?</td></tr>
<tr><td>Win rate</td><td>Persentase transaksi yang untung</td><td>Win rate rendah bisa tetap untung bila untungnya besar dan ruginya kecil</td></tr>
<tr><td>Sharpe ratio</td><td>Return dibanding fluktuasi</td><td>Makin tinggi makin baik; di atas 1 umumnya dianggap bagus</td></tr>
<tr><td>Jumlah transaksi</td><td>Berapa kali masuk-keluar</td><td>Terlalu sedikit transaksi membuat hasil kurang bisa dipercaya</td></tr>
</tbody>
</table>
<p>Contoh CAGR: modal Rp10 juta menjadi Rp16,1 juta dalam 5 tahun. CAGR = (16,1 ÷ 10)^(1/5) − 1 ≈ 10% per tahun. Bila beli &amp; tahan menghasilkan CAGR 12% dengan drawdown 40%, sedangkan strategi menghasilkan 10% dengan drawdown 20%, pilihan "lebih baik" bergantung pada seberapa tahan Anda melihat portofolio turun.</p>

<h2>Strategi yang bisa diuji di GetStock</h2>
<ul>
<li><b>Golden/death cross</b> (MA cepat dan lambat). Lihat <a href="/belajar/moving-average-golden-cross">panduan moving average</a>.</li>
<li><b>Persilangan EMA</b> (misalnya 12/26).</li>
<li><b>RSI jenuh jual/jenuh beli</b>. Lihat <a href="/belajar/cara-membaca-rsi">cara membaca RSI</a>.</li>
<li><b>MACD memotong sinyal</b>. Lihat <a href="/belajar/cara-membaca-macd">cara membaca MACD</a>.</li>
<li><b>Bollinger kembali ke tengah</b> (beli di pita bawah, jual di garis tengah).</li>
<li><b>Breakout tertinggi N hari</b>. Lihat <a href="/belajar/support-resistance-fibonacci">support dan resistance</a>.</li>
</ul>
<p>Setiap strategi bisa ditambah stop loss dan take profit dalam persen.</p>

<h2>Jebakan backtest</h2>
<ul>
<li><b>Overfitting.</b> Bila Anda mencoba ratusan kombinasi parameter dan memilih yang terbaik, hasilnya sering hanya kebetulan cocok dengan data lama. Parameter yang baik biasanya bekerja cukup baik pada banyak saham dan banyak periode, bukan hanya sangat baik pada satu.</li>
<li><b>Bias penyintas.</b> Menguji hanya saham yang hari ini besar dan sukses akan membuat hasil terlihat lebih bagus dari kenyataan, karena saham yang gagal atau delisting tidak ikut diuji.</li>
<li><b>Mengabaikan likuiditas.</b> Backtest menganggap Anda selalu bisa membeli dan menjual di harga penutupan. Pada saham sepi, itu belum tentu terjadi.</li>
<li><b>Masa lalu tidak menjamin masa depan.</b> Kondisi pasar berubah. Backtest menunjukkan bagaimana aturan bekerja dulu, bukan janji untuk ke depan.</li>
</ul>

<h2>Langkah praktis di GetStock</h2>
<ol>
<li>Buka <a href="/#backtest">Backtest</a>, pilih saham, misalnya <a href="/saham/BBRI">BBRI</a>.</li>
<li>Pilih strategi dan parameter. Mulai dari nilai bawaan.</li>
<li>Jalankan dan baca CAGR, drawdown, win rate, Sharpe, serta daftar transaksi.</li>
<li>Ulangi strategi yang sama pada beberapa saham lain, misalnya <a href="/saham/TLKM">TLKM</a> dan <a href="/saham/ANTM">ANTM</a>, sebelum menyimpulkan apa pun.</li>
</ol>

<h2>Kesimpulan</h2>
<p>Backtest mengubah klaim "strategi ini bagus" menjadi angka yang bisa diperiksa. Selalu bandingkan dengan beli &amp; tahan, perhatikan drawdown selain return, hitung biaya transaksi, dan waspadai overfitting. Strategi yang lolos backtest di banyak saham lebih layak dipercaya daripada strategi yang hanya bagus di satu saham.</p>`,
    faq: [
      ['Apa itu backtest saham?', 'Backtest adalah pengujian aturan trading pada data harga historis untuk melihat bagaimana hasilnya bila aturan itu dijalankan secara konsisten di masa lalu, termasuk biaya transaksi.'],
      ['Apa itu drawdown?', 'Drawdown adalah penurunan nilai portofolio dari titik tertingginya. Drawdown maksimum adalah penurunan terdalam selama periode pengujian.'],
      ['Apakah hasil backtest bisa dijadikan jaminan?', 'Tidak. Backtest hanya menunjukkan kinerja di masa lalu. Kondisi pasar dapat berubah sehingga hasil ke depan bisa berbeda.'],
    ],
  },
];
