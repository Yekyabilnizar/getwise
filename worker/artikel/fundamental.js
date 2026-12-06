// Artikel edukasi GetStock: analisis fundamental dan dasar investasi saham.
// Format tiap artikel dijelaskan di worker/belajar.js.

export const FUNDAMENTAL = [
  {
    slug: 'apa-itu-per-saham',
    kat: 'Analisis fundamental',
    title: 'Apa Itu PER Saham? Cara Hitung dan Membaca Price to Earnings Ratio',
    h1: 'Apa itu PER (Price to Earnings Ratio) dan cara membacanya',
    desc: 'Pengertian PER saham, rumus dan contoh hitung, PER trailing vs forward, cara membandingkan antar sektor, jebakan PER murah, dan cara cek PER di GetStock.',
    published: '2026-12-06',
    tools: [['/saham/', 'Cek PER di halaman saham'], ['/#screener', 'Screener PER rendah'], ['/#bandingkan', 'Bandingkan saham sesektor']],
    stocks: ['BBCA', 'BBRI', 'BMRI', 'UNVR', 'ADRO'],
    body: `
<p>PER (<i>Price to Earnings Ratio</i>) adalah rasio valuasi yang paling sering disebut dalam berita saham. Dengan satu angka, PER menjawab pertanyaan: berapa rupiah yang dibayar investor untuk setiap Rp1 laba bersih perusahaan per tahun?</p>

<h2>Rumus PER</h2>
<p><b>PER = Harga saham ÷ Laba per saham (EPS)</b></p>
<p>EPS (<i>earnings per share</i>) = laba bersih setahun ÷ jumlah saham beredar. Cara lain menghitung PER adalah kapitalisasi pasar ÷ laba bersih setahun. Hasilnya sama.</p>
<p>Contoh: harga saham Rp4.000 dan EPS Rp400. PER = 4.000 ÷ 400 = <b>10 kali</b>. Artinya dengan laba yang tetap, butuh sekitar 10 tahun laba perusahaan untuk "menebus" harga yang Anda bayar.</p>
<p>Kebalikan PER disebut <i>earnings yield</i>: 1 ÷ 10 = 10%. Angka ini kadang berguna untuk membandingkan saham dengan bunga deposito atau imbal hasil obligasi, walau risikonya jelas berbeda.</p>

<h2>PER trailing dan PER forward</h2>
<ul>
<li><b>PER trailing (TTM)</b> memakai laba 12 bulan terakhir yang sudah dilaporkan. Datanya pasti, tetapi melihat ke belakang.</li>
<li><b>PER forward</b> memakai perkiraan laba ke depan, biasanya dari konsensus analis. Melihat ke depan, tetapi bergantung pada perkiraan yang bisa meleset.</li>
</ul>
<p>Halaman saham GetStock menampilkan PER berdasarkan data Yahoo Finance, umumnya PER trailing.</p>

<h2>PER tinggi atau rendah, mana yang bagus?</h2>
<p>Tidak ada angka PER yang selalu murah atau selalu mahal. PER mencerminkan harapan pasar:</p>
<ul>
<li><b>PER tinggi</b> sering berarti pasar mengharapkan laba tumbuh cepat, atau perusahaan dianggap sangat stabil dan berkualitas. Risikonya: bila pertumbuhan tidak terjadi, harga bisa turun tajam.</li>
<li><b>PER rendah</b> bisa berarti saham memang murah, tetapi juga bisa berarti pasar memperkirakan laba akan turun, bisnis menghadapi masalah, atau laba saat ini sedang di puncak siklus.</li>
</ul>

<h2>Bandingkan dengan yang sebanding</h2>
<p>PER paling berguna sebagai alat pembanding:</p>
<ol>
<li><b>Dengan saham sesektor.</b> Bank dibandingkan dengan bank, misalnya <a href="/saham/BBCA">BBCA</a>, <a href="/saham/BBRI">BBRI</a>, dan <a href="/saham/BMRI">BMRI</a>. Perbedaan PER antar bank besar sering mencerminkan perbedaan kualitas aset, pertumbuhan, dan ROE.</li>
<li><b>Dengan sejarahnya sendiri.</b> Bila PER sebuah saham biasanya 15–20 dan sekarang 11, ada dua kemungkinan: saham sedang murah, atau pasar melihat sesuatu yang berubah. Tugas Anda mencari tahu yang mana.</li>
<li><b>Dengan pertumbuhan laba.</b> Rasio PEG = PER ÷ pertumbuhan laba tahunan (dalam persen). PER 20 dengan pertumbuhan laba 20% per tahun memberi PEG 1, sering dianggap lebih wajar daripada PER 12 dengan laba yang tidak tumbuh.</li>
</ol>

<h2>Jebakan PER</h2>
<ul>
<li><b>Saham siklikal.</b> Perusahaan batu bara, nikel, atau komoditas lain, misalnya <a href="/saham/ADRO">ADRO</a>, labanya naik-turun mengikuti harga komoditas. Saat harga komoditas di puncak, laba besar sehingga PER terlihat sangat rendah, padahal laba itu belum tentu berulang.</li>
<li><b>Laba satu kali.</b> Penjualan aset, keuntungan selisih kurs, atau revaluasi bisa menggelembungkan laba setahun. Periksa apakah laba berasal dari bisnis inti.</li>
<li><b>Laba negatif.</b> Bila perusahaan rugi, PER tidak bermakna. Gunakan ukuran lain seperti PBV atau price to sales.</li>
<li><b>Perbedaan standar.</b> Bandingkan PER yang dihitung dengan cara sama (sama-sama trailing atau sama-sama forward).</li>
</ul>

<h2>Cara cek PER di GetStock</h2>
<ul>
<li>Buka halaman saham, misalnya <a href="/saham/UNVR">UNVR</a>. Bagian Fundamental menampilkan PER, PBV, EPS, ROE, DER, dan dividend yield.</li>
<li>Gunakan <a href="/#screener">Screener</a> dengan aturan PER, misalnya PER di antara 0 dan 15, dipadukan dengan ROE di atas 10% agar tidak hanya menemukan saham murah tetapi bermasalah.</li>
<li>Lihat juga <a href="/belajar/apa-itu-pbv-saham">apa itu PBV</a> dan <a href="/belajar/cara-membaca-laporan-keuangan">cara membaca laporan keuangan</a> untuk melengkapi analisis.</li>
</ul>

<h2>Kesimpulan</h2>
<p>PER menunjukkan berapa kali laba yang dibayar investor untuk sebuah saham. Angka ini berguna untuk membandingkan saham sesektor dan melihat valuasi terhadap sejarahnya, tetapi selalu perlu dibaca bersama kualitas dan arah laba. PER rendah bukan otomatis murah, dan PER tinggi bukan otomatis mahal.</p>`,
    faq: [
      ['Berapa PER yang dianggap murah?', 'Tidak ada angka baku. PER sebaiknya dibandingkan dengan saham sesektor, rata-rata historis saham itu sendiri, dan pertumbuhan labanya.'],
      ['Apa arti PER negatif?', 'PER negatif berarti perusahaan mencatat rugi bersih. Dalam kondisi ini PER tidak berguna untuk menilai valuasi.'],
      ['Apa beda PER dan EPS?', 'EPS adalah laba bersih per lembar saham. PER adalah harga saham dibagi EPS, yaitu berapa kali laba yang dibayar investor.'],
    ],
  },

  {
    slug: 'apa-itu-pbv-saham',
    kat: 'Analisis fundamental',
    title: 'Apa Itu PBV Saham? Arti Price to Book Value dan Hubungannya dengan ROE',
    h1: 'Apa itu PBV (Price to Book Value) dan kapan PBV berguna',
    desc: 'Pengertian PBV saham, rumus nilai buku per saham, contoh hitung, arti PBV di bawah 1, hubungan PBV dengan ROE, sektor yang cocok, dan cara cek PBV di GetStock.',
    published: '2026-12-06',
    tools: [['/saham/', 'Cek PBV di halaman saham'], ['/#screener', 'Screener PBV dan ROE'], ['/#bandingkan', 'Bandingkan saham']],
    stocks: ['BBNI', 'BBTN', 'BBCA', 'SMGR', 'ASII'],
    body: `
<p>Selain PER, rasio valuasi yang sering dipakai investor saham Indonesia adalah PBV (<i>Price to Book Value</i>). PBV membandingkan harga saham dengan nilai buku, yaitu nilai ekuitas perusahaan menurut laporan keuangan.</p>

<h2>Rumus PBV</h2>
<p><b>Nilai buku per saham (BVPS) = Total ekuitas ÷ Jumlah saham beredar</b></p>
<p><b>PBV = Harga saham ÷ BVPS</b></p>
<p>Contoh: ekuitas perusahaan Rp50 triliun dan saham beredar 10 miliar lembar. BVPS = Rp5.000. Bila harga saham Rp7.500, PBV = 7.500 ÷ 5.000 = <b>1,5 kali</b>. Investor membayar Rp1,5 untuk setiap Rp1 ekuitas tercatat.</p>

<h2>Arti PBV di atas dan di bawah 1</h2>
<ul>
<li><b>PBV di atas 1:</b> pasar menghargai perusahaan lebih tinggi dari nilai bukunya. Biasanya karena perusahaan mampu menghasilkan laba tinggi dari modalnya, punya merek kuat, atau aset tak berwujud yang tidak tercatat penuh di neraca.</li>
<li><b>PBV di bawah 1:</b> harga saham di bawah nilai buku. Bisa berarti peluang, tetapi sering juga berarti pasar meragukan kualitas aset, kemampuan menghasilkan laba, atau tata kelola perusahaan.</li>
</ul>

<h2>Hubungan PBV dan ROE</h2>
<p>ROE (<i>Return on Equity</i>) = laba bersih ÷ ekuitas. Karena PBV dan ROE sama-sama memakai ekuitas, keduanya terkait erat. Perusahaan dengan ROE 20% menghasilkan laba Rp20 untuk setiap Rp100 modal, sedangkan perusahaan dengan ROE 5% hanya Rp5. Wajar bila pasar mau membayar PBV jauh lebih tinggi untuk yang pertama.</p>
<p>Hubungan sederhananya: <b>PBV = PER × ROE</b>. Contoh: PER 10 dan ROE 15% memberi PBV sekitar 1,5. Jadi saat menilai PBV, tanyakan selalu: berapa ROE-nya, dan apakah ROE itu bisa bertahan?</p>
<table>
<thead><tr><th>Kombinasi</th><th>Kemungkinan cerita</th></tr></thead>
<tbody>
<tr><td>PBV tinggi, ROE tinggi</td><td>Perusahaan berkualitas, harga sudah mencerminkannya</td></tr>
<tr><td>PBV rendah, ROE tinggi</td><td>Kandidat menarik untuk diteliti lebih lanjut, cek apakah ROE berkelanjutan</td></tr>
<tr><td>PBV tinggi, ROE rendah</td><td>Pasar berharap pemulihan atau pertumbuhan besar, risikonya tinggi</td></tr>
<tr><td>PBV rendah, ROE rendah</td><td>Sering disebut <i>value trap</i>: murah karena memang kurang menguntungkan</td></tr>
</tbody>
</table>

<h2>Sektor yang cocok memakai PBV</h2>
<ul>
<li><b>Perbankan dan keuangan.</b> Aset bank sebagian besar berupa kredit dan surat berharga yang nilainya dekat dengan nilai buku, sehingga PBV sangat relevan. Bandingkan bank-bank besar seperti <a href="/saham/BBNI">BBNI</a>, <a href="/saham/BBTN">BBTN</a>, dan <a href="/saham/BBCA">BBCA</a> dengan memperhatikan ROE masing-masing.</li>
<li><b>Properti, semen, dan industri padat aset</b>, misalnya <a href="/saham/SMGR">SMGR</a>, walau nilai aset tetap di buku bisa jauh berbeda dari nilai pasarnya.</li>
<li><b>Kurang cocok</b> untuk perusahaan teknologi, jasa, atau konsumer bermerek kuat, karena nilai utamanya ada pada merek, data, atau sumber daya manusia yang tidak tercatat penuh sebagai ekuitas.</li>
</ul>

<h2>Hal yang perlu diperiksa</h2>
<ul>
<li><b>Kualitas aset.</b> Untuk bank, perhatikan kredit bermasalah (NPL) dan pencadangannya. Nilai buku bisa menyusut bila banyak kredit macet.</li>
<li><b>Ekuitas yang tergerus.</b> Perusahaan yang rugi terus-menerus akan melihat nilai bukunya turun, sehingga PBV rendah hari ini bisa naik dengan sendirinya walau harga tidak berubah.</li>
<li><b>Aksi korporasi.</b> Right issue, buyback, dan pembagian dividen besar mengubah ekuitas dan jumlah saham.</li>
</ul>

<h2>Cara cek PBV di GetStock</h2>
<p>Setiap halaman saham, misalnya <a href="/saham/ASII">ASII</a>, menampilkan PBV bersama ROE, ROA, DER, dan margin laba. Di <a href="/#screener">Screener</a>, rekomendasi "Murah &amp; berkualitas" menggabungkan PER, PBV, dan ROE sekaligus. Baca juga <a href="/belajar/apa-itu-per-saham">panduan PER</a> untuk memahami pasangan rasionya.</p>

<h2>Kesimpulan</h2>
<p>PBV membandingkan harga saham dengan nilai buku perusahaan. Rasio ini paling bermakna untuk bank dan perusahaan padat aset, dan harus selalu dibaca bersama ROE. PBV rendah dengan ROE sehat layak diteliti, sedangkan PBV rendah dengan ROE rendah sering kali murah karena alasan yang jelas.</p>`,
    faq: [
      ['Apakah PBV di bawah 1 berarti saham murah?', 'Belum tentu. PBV di bawah 1 bisa menandakan peluang, tetapi bisa juga mencerminkan ROE yang rendah, kualitas aset yang diragukan, atau masalah tata kelola.'],
      ['Apa hubungan PBV dan ROE?', 'PBV kira-kira sama dengan PER dikali ROE. Perusahaan dengan ROE tinggi dan berkelanjutan wajar dihargai dengan PBV lebih tinggi.'],
      ['Sektor apa yang paling cocok dinilai dengan PBV?', 'Perbankan dan lembaga keuangan, karena sebagian besar asetnya tercatat mendekati nilai wajar di neraca.'],
    ],
  },

  {
    slug: 'dividen-yield-saham',
    kat: 'Analisis fundamental',
    title: 'Dividen Yield Saham: Cara Hitung, Jadwal Cum Date dan Ex Date, Payout Ratio',
    h1: 'Dividen yield saham: cara hitung dan jadwal pembagian dividen',
    desc: 'Panduan dividen saham Indonesia: rumus dividend yield, payout ratio, jadwal cum date, ex date, recording date, payment date, pajak dividen, dan jebakan yield tinggi.',
    published: '2026-12-06',
    tools: [['/#kalender', 'Kalender ex-dividen dan peringkat dividen'], ['/#screener', 'Screener dividen tinggi'], ['/saham/', 'Riwayat dividen 12 bulan per saham']],
    stocks: ['ITMG', 'PTBA', 'BBRI', 'TLKM', 'UNTR'],
    body: `
<p>Dividen adalah bagian laba perusahaan yang dibagikan kepada pemegang saham. Bagi banyak investor, terutama yang ingin penghasilan rutin dari portofolio, dividen menjadi alasan utama memilih saham tertentu. Ukuran yang paling sering dipakai untuk membandingkannya adalah <b>dividend yield</b>.</p>

<h2>Rumus dividend yield</h2>
<p><b>Dividend yield = Dividen per saham setahun ÷ Harga saham × 100%</b></p>
<p>Contoh: perusahaan membagikan dividen total Rp240 per saham dalam setahun dan harga saham Rp4.000. Dividend yield = 240 ÷ 4.000 = <b>6%</b>. Bila Anda memiliki 10 lot (1.000 saham), dividen kotor yang diterima Rp240.000.</p>
<p>Perhatikan bahwa yield berubah setiap kali harga berubah. Bila harga turun ke Rp3.000 dengan dividen yang sama, yield naik menjadi 8%.</p>

<h2>Payout ratio</h2>
<p><b>Payout ratio = Dividen ÷ Laba bersih × 100%</b>. Rasio ini menunjukkan berapa bagian laba yang dibagikan. Payout 40% berarti 60% laba ditahan untuk mengembangkan usaha atau memperkuat modal.</p>
<ul>
<li>Payout terlalu tinggi, misalnya mendekati atau di atas 100%, bisa sulit dipertahankan bila laba turun.</li>
<li>Payout rendah dengan pertumbuhan laba tinggi bisa berarti dividen berpotensi naik di masa depan.</li>
</ul>

<h2>Jadwal dividen di Bursa Efek Indonesia</h2>
<table>
<thead><tr><th>Tanggal</th><th>Arti</th></tr></thead>
<tbody>
<tr><td>Cum date</td><td>Hari terakhir membeli saham di pasar reguler agar berhak atas dividen</td></tr>
<tr><td>Ex date</td><td>Hari bursa berikutnya setelah cum date. Membeli mulai tanggal ini tidak lagi berhak dividen, dan harga biasanya terkoreksi kira-kira sebesar dividen</td></tr>
<tr><td>Recording date</td><td>Tanggal pencatatan daftar pemegang saham yang berhak dividen</td></tr>
<tr><td>Payment date</td><td>Tanggal dividen dibayarkan ke rekening dana nasabah (RDN)</td></tr>
</tbody>
</table>
<p>Karena penyelesaian transaksi di BEI memakai siklus T+2, Anda tidak perlu menahan saham sampai recording date. Cukup memiliki saham saat penutupan cum date. Sebaliknya, menjual saham pada ex date tetap membuat Anda berhak atas dividen.</p>

<h2>Strategi beli sebelum cum date, apakah untung?</h2>
<p>Banyak pemula membeli saham tepat sebelum cum date untuk "mengambil dividen" lalu menjual setelahnya. Masalahnya, pada ex date harga saham umumnya turun kira-kira sebesar dividen. Setelah biaya transaksi dan pajak, hasil bersihnya sering tidak berbeda jauh atau malah rugi bila harga turun lebih dalam. Dividen paling bermanfaat bagi investor yang memegang saham jangka panjang.</p>

<h2>Pajak dividen</h2>
<p>Secara umum, dividen dari perusahaan Indonesia yang diterima wajib pajak orang pribadi dalam negeri dikenai PPh final 10%, tetapi dapat dikecualikan dari pajak bila dividen tersebut diinvestasikan kembali di Indonesia sesuai ketentuan dan jangka waktu yang berlaku. Aturan pajak dapat berubah, jadi periksa ketentuan terbaru atau tanyakan ke sekuritas atau konsultan pajak Anda.</p>

<h2>Jebakan yield tinggi</h2>
<ul>
<li><b>Yield tinggi karena harga anjlok.</b> Dividen dihitung dari laba tahun lalu. Bila harga turun karena laba diperkirakan merosot, dividen tahun depan juga bisa turun.</li>
<li><b>Dividen spesial satu kali.</b> Perusahaan kadang membagikan dividen besar dari penjualan aset atau laba ditahan. Yield setahun itu tidak mewakili tahun-tahun berikutnya.</li>
<li><b>Saham komoditas.</b> Emiten batu bara seperti <a href="/saham/ITMG">ITMG</a> dan <a href="/saham/PTBA">PTBA</a> pernah membagikan dividen dengan yield sangat tinggi saat harga batu bara melonjak. Dividen ini ikut naik-turun mengikuti siklus komoditas.</li>
</ul>
<p>Untuk menilai konsistensi, lihat riwayat dividen beberapa tahun, tren laba bersih, arus kas operasi, dan payout ratio, bukan hanya yield tahun terakhir.</p>

<h2>Memakai GetStock untuk mencari saham dividen</h2>
<ul>
<li><a href="/#kalender">Kalender</a> menampilkan jadwal ex-dividen dan pembayaran dividen, serta peringkat dividen 12 bulan terakhir.</li>
<li>Setiap halaman saham, misalnya <a href="/saham/BBRI">BBRI</a> atau <a href="/saham/TLKM">TLKM</a>, menampilkan dividen tunai 12 bulan terakhir beserta perkiraan yield-nya.</li>
<li>Rekomendasi "Dividen tinggi" di <a href="/#screener">Screener</a> menyaring saham dengan yield besar dan laba positif.</li>
</ul>

<h2>Kesimpulan</h2>
<p>Dividend yield menunjukkan berapa persen dividen dibanding harga saham. Ukuran ini berguna, tetapi harus dibaca bersama payout ratio, konsistensi laba, dan riwayat dividen. Pahami jadwal cum date dan ex date, dan jangan tergoda yield tinggi tanpa memeriksa penyebabnya.</p>`,
    faq: [
      ['Kapan batas terakhir membeli saham agar dapat dividen?', 'Batasnya adalah cum date. Saham harus dibeli paling lambat pada hari itu di pasar reguler. Pembelian mulai ex date tidak lagi berhak atas dividen.'],
      ['Kenapa harga saham turun saat ex date?', 'Karena pembeli mulai ex date tidak lagi mendapat dividen, harga saham umumnya terkoreksi kira-kira sebesar nilai dividen.'],
      ['Berapa dividend yield yang bagus?', 'Tidak ada angka baku. Yield sebaiknya dibandingkan dengan bunga deposito, saham sesektor, dan konsistensi dividen perusahaan dari tahun ke tahun.'],
    ],
  },

  {
    slug: 'cara-membaca-laporan-keuangan',
    kat: 'Analisis fundamental',
    title: 'Cara Membaca Laporan Keuangan Perusahaan untuk Investor Saham Pemula',
    h1: 'Cara membaca laporan keuangan perusahaan untuk investor saham',
    desc: 'Panduan membaca laba rugi, neraca, dan arus kas emiten, rasio penting (ROE, ROA, DER, margin laba, EPS), tanda bahaya, dan cara memakainya di GetStock.',
    published: '2026-12-06',
    tools: [['/saham/', 'Rasio fundamental per saham'], ['/#kalender', 'Jadwal rilis laporan keuangan'], ['/#screener', 'Screener keuangan sehat']],
    stocks: ['UNVR', 'ICBP', 'KLBF', 'TLKM', 'ASII'],
    body: `
<p>Harga saham dalam jangka panjang mengikuti kemampuan perusahaan menghasilkan laba dan arus kas. Karena itu, membaca laporan keuangan adalah keterampilan dasar setiap investor saham. Kabar baiknya, Anda tidak perlu menjadi akuntan. Cukup memahami tiga laporan utama dan beberapa rasio penting.</p>
<p>Emiten di Bursa Efek Indonesia wajib menerbitkan laporan keuangan kuartalan dan tahunan (tahunan harus diaudit). Laporan bisa diunduh dari situs BEI (idx.co.id) atau bagian hubungan investor di situs perusahaan.</p>

<h2>1. Laporan laba rugi</h2>
<p>Laporan laba rugi menunjukkan kinerja selama satu periode. Urutan sederhananya:</p>
<ul>
<li><b>Pendapatan</b> (penjualan)</li>
<li>dikurangi beban pokok penjualan = <b>laba kotor</b></li>
<li>dikurangi beban usaha (penjualan, umum, administrasi) = <b>laba usaha</b></li>
<li>ditambah/dikurangi pendapatan dan beban lain, beban bunga, pajak = <b>laba bersih</b></li>
</ul>
<p>Yang perlu diperhatikan: apakah pendapatan tumbuh, apakah margin stabil atau membaik, dan apakah laba bersih berasal dari bisnis inti. Laba bersih yang melonjak karena "pendapatan lain-lain" seperti penjualan aset tidak sama kualitasnya dengan laba dari penjualan produk.</p>

<h2>2. Neraca (laporan posisi keuangan)</h2>
<p>Neraca adalah potret kondisi perusahaan pada satu tanggal. Rumus dasarnya: <b>Aset = Liabilitas + Ekuitas</b>.</p>
<ul>
<li><b>Aset</b>: kas, piutang, persediaan, aset tetap, dan lainnya.</li>
<li><b>Liabilitas</b>: utang usaha, utang bank, obligasi, dan kewajiban lain.</li>
<li><b>Ekuitas</b>: modal pemegang saham ditambah laba ditahan. Ekuitas dipakai untuk menghitung nilai buku dan PBV.</li>
</ul>
<p>Perhatikan perbandingan utang dan ekuitas, jumlah kas dibanding utang jangka pendek, serta piutang dan persediaan yang tumbuh jauh lebih cepat dari penjualan.</p>

<h2>3. Laporan arus kas</h2>
<p>Laba di atas kertas belum tentu berupa uang tunai. Laporan arus kas membagi pergerakan kas menjadi tiga:</p>
<ul>
<li><b>Arus kas operasi</b>: kas dari kegiatan usaha utama. Idealnya positif dan sejalan dengan laba bersih.</li>
<li><b>Arus kas investasi</b>: pembelian aset tetap, akuisisi, atau penjualan aset. Biasanya negatif pada perusahaan yang sedang berekspansi.</li>
<li><b>Arus kas pendanaan</b>: pinjaman, pelunasan utang, penerbitan saham, dan pembayaran dividen.</li>
</ul>
<p><b>Free cash flow</b> = arus kas operasi − belanja modal. Inilah uang yang benar-benar tersedia untuk membayar dividen, melunasi utang, atau buyback.</p>

<h2>Rasio penting dan cara membacanya</h2>
<table>
<thead><tr><th>Rasio</th><th>Rumus</th><th>Yang ditunjukkan</th></tr></thead>
<tbody>
<tr><td>Margin laba bersih (NPM)</td><td>Laba bersih ÷ Pendapatan</td><td>Berapa sen laba dari setiap Rp1 penjualan</td></tr>
<tr><td>ROE</td><td>Laba bersih ÷ Ekuitas</td><td>Efisiensi memakai modal pemegang saham</td></tr>
<tr><td>ROA</td><td>Laba bersih ÷ Total aset</td><td>Efisiensi memakai seluruh aset</td></tr>
<tr><td>DER</td><td>Total utang ÷ Ekuitas</td><td>Seberapa besar perusahaan dibiayai utang</td></tr>
<tr><td>EPS</td><td>Laba bersih ÷ Jumlah saham</td><td>Laba per lembar saham, dasar perhitungan PER</td></tr>
<tr><td>Current ratio</td><td>Aset lancar ÷ Liabilitas lancar</td><td>Kemampuan membayar kewajiban jangka pendek</td></tr>
</tbody>
</table>
<p>Contoh: perusahaan dengan pendapatan Rp40 triliun, laba bersih Rp4 triliun, dan ekuitas Rp20 triliun memiliki NPM 10% dan ROE 20%. Bila total utangnya Rp10 triliun, DER = 0,5 kali.</p>
<p>Rasio paling bermakna bila dibandingkan antar tahun dan dengan perusahaan sesektor. DER 5 kali wajar untuk bank (yang memang bisnisnya mengelola dana pihak ketiga), tetapi berisiko untuk perusahaan manufaktur.</p>

<h2>Tanda bahaya yang perlu diwaspadai</h2>
<ul>
<li>Laba bersih naik, tetapi arus kas operasi terus negatif.</li>
<li>Piutang usaha tumbuh jauh lebih cepat daripada pendapatan.</li>
<li>Utang naik tajam dari tahun ke tahun tanpa kenaikan laba yang sebanding.</li>
<li>Opini auditor selain wajar tanpa modifikasian, atau keterlambatan penyampaian laporan keuangan.</li>
<li>Banyak transaksi dengan pihak berelasi yang nilainya besar.</li>
</ul>

<h2>Memakai GetStock</h2>
<ul>
<li>Halaman saham, misalnya <a href="/saham/UNVR">UNVR</a>, <a href="/saham/ICBP">ICBP</a>, atau <a href="/saham/KLBF">KLBF</a>, merangkum ROE, ROA, DER, margin laba bersih, EPS, dan pendapatan.</li>
<li><a href="/#kalender">Kalender</a> menampilkan perkiraan jadwal rilis laporan keuangan, sehingga Anda tahu kapan angka baru keluar.</li>
<li>Rekomendasi "Keuangan sehat" di <a href="/#screener">Screener</a> menyaring saham dengan DER rendah, ROE, dan margin yang baik.</li>
<li>Lanjutkan ke <a href="/belajar/apa-itu-per-saham">PER</a>, <a href="/belajar/apa-itu-pbv-saham">PBV</a>, dan <a href="/belajar/dividen-yield-saham">dividen yield</a> untuk menilai harga sahamnya.</li>
</ul>

<h2>Kesimpulan</h2>
<p>Laporan laba rugi menunjukkan kinerja, neraca menunjukkan kondisi, dan arus kas menunjukkan uang yang benar-benar masuk dan keluar. Mulailah dengan pertumbuhan pendapatan, margin, ROE, DER, dan arus kas operasi, lalu bandingkan dengan tahun sebelumnya dan perusahaan sesektor.</p>`,
    faq: [
      ['Di mana mengunduh laporan keuangan emiten?', 'Laporan keuangan emiten BEI tersedia di situs idx.co.id pada menu laporan keuangan dan tahunan, serta di bagian hubungan investor situs resmi perusahaan.'],
      ['Rasio apa yang paling penting untuk pemula?', 'Pertumbuhan pendapatan dan laba, margin laba bersih, ROE, DER, dan arus kas operasi adalah titik awal yang baik.'],
      ['Apa beda laba bersih dan arus kas operasi?', 'Laba bersih dihitung dengan prinsip akrual, sehingga bisa mencakup penjualan yang belum dibayar. Arus kas operasi menunjukkan uang tunai yang benar-benar diterima dari kegiatan usaha.'],
    ],
  },

  {
    slug: 'cara-membeli-saham-pertama',
    kat: 'Dasar investasi',
    title: 'Cara Membeli Saham Pertama: Lot, Biaya Transaksi, dan Modal Awal',
    h1: 'Cara membeli saham pertama kali: lot, biaya, dan langkah praktis',
    desc: 'Panduan pemula membeli saham di BEI: membuka rekening sekuritas, arti lot, menghitung modal dan biaya transaksi, jam bursa, T+2, dan kebiasaan yang membantu.',
    published: '2026-12-06',
    tools: [['/#saham', 'Kalkulator lot di Grafik & analisis'], ['/#portofolio', 'Catat portofolio dan pasang alert'], ['/saham/', 'Daftar saham BEI']],
    stocks: ['BBCA', 'BBRI', 'TLKM', 'ASII', 'UNVR'],
    body: `
<p>Membeli saham kini bisa dilakukan dari aplikasi ponsel dengan modal ratusan ribu rupiah. Namun sebelum menekan tombol beli, ada beberapa hal dasar yang perlu dipahami supaya tidak kaget dengan biaya, satuan transaksi, atau mekanisme bursa.</p>

<h2>1. Membuka rekening efek</h2>
<p>Untuk membeli saham di Bursa Efek Indonesia, Anda memerlukan rekening efek di perusahaan sekuritas yang terdaftar dan diawasi OJK. Saat membuka rekening, Anda akan mendapat:</p>
<ul>
<li><b>Rekening efek</b> untuk menyimpan saham, tercatat di KSEI.</li>
<li><b>RDN (Rekening Dana Nasabah)</b> di bank, tempat dana untuk membeli saham disimpan atas nama Anda.</li>
<li><b>SID (Single Investor Identification)</b>, nomor identitas tunggal investor di pasar modal.</li>
</ul>
<p>Prosesnya kini umumnya daring dengan KTP, NPWP (bila ada), dan rekening bank. Pastikan sekuritas terdaftar di OJK dan anggota bursa.</p>

<h2>2. Satuan lot</h2>
<p>Di BEI, saham diperdagangkan dalam satuan <b>lot</b>. <b>1 lot = 100 lembar saham</b>. Jadi bila harga saham Rp4.000 per lembar, harga 1 lot adalah Rp400.000 (belum termasuk biaya).</p>
<table>
<thead><tr><th>Harga per lembar</th><th>Harga 1 lot</th><th>Harga 5 lot</th></tr></thead>
<tbody>
<tr><td>Rp500</td><td>Rp50.000</td><td>Rp250.000</td></tr>
<tr><td>Rp2.500</td><td>Rp250.000</td><td>Rp1.250.000</td></tr>
<tr><td>Rp9.000</td><td>Rp900.000</td><td>Rp4.500.000</td></tr>
</tbody>
</table>

<h2>3. Biaya transaksi</h2>
<p>Setiap transaksi dikenai biaya (fee) dari sekuritas yang sudah termasuk pungutan bursa. Biaya beli dan jual berbeda karena penjualan saham dikenai PPh final 0,1% dari nilai transaksi. Besarnya fee berbeda antar sekuritas. Sebagai ilustrasi, GetStock memakai asumsi biaya beli 0,15% dan jual 0,25%.</p>
<p>Contoh: membeli 10 lot di harga Rp1.000 (nilai Rp1.000.000) dengan biaya beli 0,15% = Rp1.500. Bila kemudian dijual di harga yang sama dengan biaya 0,25%, biayanya Rp2.500. Total biaya bolak-balik Rp4.000 atau 0,4%. Artinya harga perlu naik sekitar 0,4% hanya untuk impas. Ini alasan mengapa terlalu sering jual-beli bisa menggerus hasil.</p>

<h2>4. Jam perdagangan dan penyelesaian T+2</h2>
<p>Perdagangan saham di BEI berlangsung pada hari kerja bursa, dengan sesi pagi dan sesi siang serta sesi pra-pembukaan dan pra-penutupan. Jadwal rinci bisa berubah, jadi lihat pengumuman BEI atau aplikasi sekuritas Anda.</p>
<p>Penyelesaian transaksi memakai siklus <b>T+2</b>: dana dan saham benar-benar berpindah dua hari bursa setelah transaksi. Ini penting untuk jadwal dividen (lihat <a href="/belajar/dividen-yield-saham">panduan dividen</a>) dan saat Anda ingin menarik dana hasil penjualan.</p>

<h2>5. Fraksi harga dan batas harga harian</h2>
<p>Harga saham bergerak dalam kelipatan tertentu yang disebut fraksi harga, dan kenaikan atau penurunan harian dibatasi oleh mekanisme auto rejection. Besaran keduanya diatur BEI dan berubah dari waktu ke waktu. Misalnya, sejak 28 September 2026 BEI menurunkan harga minimum saham di pasar reguler menjadi Rp1 dan menyesuaikan batas auto rejection. Selalu periksa ketentuan terbaru di situs BEI atau aplikasi sekuritas Anda.</p>

<h2>6. Memasang order</h2>
<ul>
<li><b>Order beli/jual limit</b>: Anda menentukan harga. Order hanya tereksekusi bila ada lawan transaksi di harga itu atau lebih baik.</li>
<li>Perhatikan kolom <b>bid</b> (antrean beli) dan <b>offer</b> (antrean jual). Saham yang antreannya tipis lebih sulit dijual cepat di harga yang diinginkan.</li>
<li>Periksa kembali kode saham, jumlah lot, dan harga sebelum mengirim order. Salah ketik satu angka bisa berakibat besar.</li>
</ul>

<h2>7. Kebiasaan yang membantu pemula</h2>
<ul>
<li><b>Mulai dari perusahaan yang Anda pahami.</b> Baca profil dan ringkasan fundamentalnya, misalnya di halaman <a href="/saham/TLKM">TLKM</a> atau <a href="/saham/ASII">ASII</a>.</li>
<li><b>Gunakan uang dingin.</b> Saham bisa turun tajam dalam waktu singkat. Siapkan dana darurat lebih dulu.</li>
<li><b>Diversifikasi.</b> Jangan menaruh seluruh modal di satu saham atau satu sektor.</li>
<li><b>Catat alasan membeli.</b> Tulis kenapa Anda membeli dan kapan Anda akan menjual. Catatan ini membantu menghindari keputusan karena panik atau ikut-ikutan.</li>
<li><b>Waspadai rekomendasi tanpa dasar.</b> Ajakan membeli dari grup media sosial yang menjanjikan keuntungan pasti adalah tanda bahaya.</li>
</ul>

<h2>Memakai GetStock</h2>
<ul>
<li>Kalkulator lot di <a href="/#saham">Grafik &amp; analisis</a> membantu menghitung jumlah lot yang bisa dibeli dengan modal tertentu, termasuk biaya.</li>
<li><a href="/#portofolio">Portofolio &amp; alert</a> mencatat harga rata-rata pembelian, untung/rugi, dan mengirim alert harga ke Telegram atau email.</li>
<li>Pelajari analisis dasar lewat <a href="/belajar/cara-membaca-laporan-keuangan">cara membaca laporan keuangan</a> dan <a href="/belajar/moving-average-golden-cross">moving average</a>.</li>
</ul>

<h2>Kesimpulan</h2>
<p>Untuk membeli saham pertama, Anda perlu rekening efek dan RDN di sekuritas resmi, memahami bahwa 1 lot = 100 lembar, dan memperhitungkan biaya beli dan jual. Mulailah dengan modal yang siap Anda tanggung risikonya, pilih perusahaan yang Anda pahami, dan biasakan mencatat alasan setiap keputusan.</p>`,
    faq: [
      ['Berapa lembar saham dalam 1 lot?', 'Di Bursa Efek Indonesia, 1 lot berisi 100 lembar saham.'],
      ['Berapa modal minimal untuk membeli saham?', 'Modal minimal adalah harga 1 lot ditambah biaya. Saham seharga Rp500 per lembar misalnya hanya butuh sekitar Rp50.000 untuk 1 lot, walau beberapa sekuritas menetapkan setoran awal tersendiri.'],
      ['Apa itu T+2?', 'T+2 berarti penyelesaian transaksi, yaitu perpindahan dana dan saham, terjadi dua hari bursa setelah tanggal transaksi.'],
    ],
  },
];
