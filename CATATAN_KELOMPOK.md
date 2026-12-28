# Catatan Kelompok

## Hari demo

Dari folder utama proyek:

```powershell
powershell -ExecutionPolicy Bypass -File start-demo.ps1
```

Tunggu sampai muncul **Siap untuk demo**, lalu browser terbuka sendiri. Backend dan
frontend berjalan di dua jendela yang diciutkan di taskbar. Jangan ditutup selama demo.

Di laptop baru, atau setelah mengambil versi terbaru, jalankan dulu `setup.ps1` (butuh
internet) dan salin dataset asuransi ke `backend\data\`. Langkah lengkap dan pemecahan
masalahnya ada di [README.md](README.md).

Pakai kartu **Dataset contoh** di halaman awal, bukan upload. Dataset asuransi sudah dimuat saat
pemanasan, jadi langsung terbuka. Upload file yang sama lewat "Pilih file" tetap butuh
sekitar 6–7 detik, dan analisisnya dihitung dari awal.

Kalau server mati di tengah demo: jalankan lagi `start-demo.ps1`, lalu tekan **Muat ulang
dataset** di aplikasi. Jangan refresh halamannya bila datasetnya hasil upload sendiri.

Kalau ditanya kenapa backend tidak memakai `--reload`: dataset hanya disimpan di memori,
dan restart otomatis akan menghapusnya.

**Kalau versi baru bermasalah**, kembali ke versi sebelum desain ulang. Tutup jendela
Backend dan Frontend, lalu:

```powershell
git checkout v1.0-demo
powershell -ExecutionPolicy Bypass -File setup.ps1
powershell -ExecutionPolicy Bypass -File start-demo.ps1
```

Kembali ke versi terbaru dengan `git checkout main` lalu `setup.ps1` lagi. Versi lama tidak
punya mode presentasi, simulasi token, dan model tumbuh.

### Mode presentasi (pintasan keyboard)

Masuk dengan **P** atau ikon layar di kanan atas, lalu tekan **F11** untuk layar penuh.

| Tombol | Fungsi |
|---|---|
| ← → | Langkah perhitungan sebelumnya / berikutnya |
| M | Ganti metode (Alpha ↔ Heuristic) |
| Spasi | Putar atau jeda animasi token |
| F | Pas layar |
| 1 2 3 4 | Penemuan proses, Perbandingan model, Analisis bisnis, Ekspor |
| ? | Daftar pintasan |
| Esc | Keluar |

Pintasan mati saat mengetik di kolom isian (misalnya "Cari" di Analisis bisnis). Klik di
luar kolom itu dulu.

### Cara memutar animasi token

Panel **Simulasi token** ada di samping petri net (Penemuan proses). Pilih varian, tekan
**Putar** (atau Spasi di mode presentasi). **Langkah maju** berhenti di setiap kejadian,
cocok untuk menjelaskan pelan-pelan; 2× untuk mempercepat. Tombol putar balik mengulang
dari awal dan menyalakan lagi sorotan langkah. Di **Perbandingan model** tombol yang sama
memutar token di kedua model sekaligus.

### Urutan demo utama

1. **Tanpa kolom timestamp**: ditolak dengan peringatan (spesifikasi no. 1).
2. **Nama kolom tidak standar**: pilih kolomnya di form mapping.
3. **Pemesanan (log L1)**: Alpha Miner menghasilkan model yang benar dan sound.
4. **Bengkel (XOR, AND, loop)**: pilih Heuristic Miner, lalu bandingkan dengan Alpha Miner.
5. **Klaim asuransi**: Alpha Miner terganggu noise, Heuristic Miner tidak. Lanjutkan ke
   ekspor PDF dan halaman Analisis bisnis.
6. **Simulasi token** (panel di samping petri net): putar varian utama di Alpha. Dua
   token oranye tertinggal di o_L karena b dan e terputus, jadi fitness 0,875. Ganti
   ke Heuristic: varian yang sama cocok penuh (1,000). Pilih Varian 2 untuk melihat
   token merah "dipaksa". Fitness Alpha 0,875 sama dengan kolom fitness di Perbandingan
   model, karena di setiap varian Alpha menyisakan dua token yang sama.
7. **Model tumbuh**: di Penemuan proses, petri net digambar sedikit demi sedikit
   mengikuti langkah. Alpha: kanvas kosong di langkah 1, kotak aktivitas di T_L,
   place di P_L, arc di F_L. Heuristic: dependency graph (aktivitas + arc dengan nilai
   dependency) di Seleksi arc, lalu di Konversi petri net lengkap muncul dan τ yang
   dihapus memudar. Centang **Tampilkan model lengkap** untuk mematikannya.

8. **Perbandingan model**: petri net Alpha dan Heuristic berdampingan dengan skala yang
   sama (tombol zoom dan Pas layar berlaku untuk keduanya). Pilih Varian 2 lalu Putar:
   token berjalan di kedua model sekaligus. Alpha menyisakan token, Heuristic memaksa
   satu token. Di bawahnya tabel pm4py dengan nilai terbaik bertanda piala.
9. **Mode presentasi**: tekan **P** (atau ikon layar di kanan atas). Sidebar dan top
   bar hilang, huruf lebih besar. Pintasan: ← → langkah, M ganti metode, Spasi
   putar/jeda token, F pas layar, 1–4 pindah halaman, ? bantuan, Esc keluar. Indikator
   di pojok kanan atas menunjukkan metode dan langkah. Tekan F11 agar browser memenuhi
   layar.

Isi setiap file dijelaskan di [demo_data/README.md](demo_data/README.md).

Navigasi ada di sidebar kiri: Dataset, Penemuan proses (petri net dan langkah),
Perbandingan model, Analisis bisnis, dan Ekspor. **Ganti dataset** ada di bawah
sidebar. Sidebar bisa diciutkan menjadi ikon saja; arahkan mouse untuk melihat namanya.
Di layar yang lebarnya di bawah 1536 piksel, tombol Filter dan Ekspor PDF di kanan
atas juga hanya berupa ikon. Tombol bulan/matahari mengganti tema; untuk proyektor
pakai tema terang (default).

### Urutan demo halaman Analisis bisnis

1. **Ringkasan KPI**: separuh klaim selesai dalam 35,0 hari, 1 dari 10 klaim butuh
   lebih dari 40,8 hari.
2. **Analisis varian**: klik Varian 2. Kotak biru menunjukkan aktivitas yang tertukar.
3. **Waktu tunggu dan bottleneck**: arc merah FNOL → Assign Claim, median 15,0 hari.
4. **Segmentasi**: RPA dan manusia sama lamanya.
5. **Tren bulanan**: jumlah case naik turun, median durasinya tetap.
6. **Kasus menyimpang berisiko**: klik "Lihat case" pada risiko tinggi, lalu
   "Unduh CSV" sebagai daftar kerja auditor.
7. **Perbandingan model** (halaman sendiri di sidebar): ubah slider di Penemuan
   proses, lalu buka Perbandingan model. Baris ketiga tabelnya ikut berubah.
8. **Filter** (kanan atas): pilih RPA saja. Petri net, PDF, dan semua kartu dihitung
   ulang untuk subset itu. Tutup dengan "Hapus filter".

Saat ekspor PDF, centang "Sertakan ringkasan analisis bisnis" bila ingin bagian ini
ikut masuk laporan.

## Kalau ditanya dosen: validasi dataset

**"Kalau tanggalnya 03/04/2024 bagaimana?"**
Bisa berarti 3 April atau 4 Maret. Aplikasi melihat seluruh kolom: kalau ada nilai
seperti 25/04/2024, formatnya pasti hari/bulan, dan semua baris dibaca begitu.
Kalau tidak ada petunjuk sama sekali, dibaca hari/bulan/tahun (kebiasaan
Indonesia) dan pengguna diberi peringatan. Kalau ditebak per baris, hari dan bulan
bisa tertukar di sebagian baris, lalu urutan aktivitasnya salah tanpa ketahuan.

**"Kenapa 75, 2012, atau 14:08 ditolak sebagai timestamp?"**
Nilai itu tidak memuat tanggal lengkap. Pandas tetap mau membacanya dengan
mengarang sisanya. Lebih baik ditolak daripada menghasilkan urutan palsu, misalnya
saat pengguna salah memilih kolom umur sebagai timestamp.

**"Kenapa zona waktu diubah ke UTC?"**
Supaya event dari zona berbeda bisa diurutkan dengan benar. 08:00+07:00 terjadi
lebih dulu daripada 02:00 UTC, walaupun angkanya lebih besar.

**"Kenapa CSV titik koma juga bisa?"**
Excel dengan pengaturan Indonesia memakai koma untuk desimal, jadi pemisah kolom
di CSV-nya menjadi titik koma.

**"Kalau file Excel punya banyak sheet?"**
Hanya sheet pertama yang dibaca, dan pengguna diberi tahu nama sheet-nya.

**"Kalau nama kolomnya tidak dikenali?"**
Dataset ditolak, dan aplikasi menampilkan kolom yang tersedia serta kolom yang
sudah berhasil dikenali (`detected_mapping`). Pengguna tinggal memilih sisanya.

## Kalau ditanya dosen: Alpha Miner pada dataset asuransi

**"Kenapa petri net-nya aneh, padahal prosesnya lurus?"**
Alpha Miner hanya melihat apakah suatu urutan pernah terjadi, bukan seberapa
sering. 97,55% case berurutan a,b,c,d,e,f, tetapi 2,45% sisanya menukar urutan
beberapa aktivitas. Contohnya b lalu c terjadi 29.621 kali dan c lalu b hanya 190
kali, tetapi itu sudah cukup untuk menganggap b dan c paralel. Place di antara
keduanya pun hilang.

**"Apa akibatnya?"**
- Payment Sent (e) tidak punya place input: menurut model, pembayaran boleh
  terjadi kapan saja.
- Assign Claim (b) tidak punya place output: selesainya tidak berpengaruh apa-apa.
- Set Reserve (d) dan Payment Sent (e) ikut menjadi akhir proses, karena 3 dan 177
  case berakhir di sana.

**"Apakah ini bug?"**
Bukan. Place yang dihasilkan sama persis dengan hasil pm4py (ada test-nya). Ini
keterbatasan Alpha Miner, dan alasan Heuristic Miner memakai threshold frekuensi.

## Kalau ditanya dosen: Heuristic Miner pada dataset asuransi

**Perbandingan di dataset asli** (fitness, presisi, dan soundness diukur dengan pm4py)

| Model | Case yang cocok | Fitness | Presisi | Sound? | Place / transition / arc |
|---|---|---|---|---|---|
| Alpha | 0% | 0,875 | 0,811 | tidak | 6 / 6 / 12 |
| Heuristic, default (2%) | 97,55% | 0,996 | 1,0 | ya | 7 / 6 / 12 |
| Heuristic, min_frequency = 1 | 97,55% | 0,998 | 1,0 | tidak | 15 / 12 / 33 |

**"Kenapa min_frequency default-nya 2%, bukan 1%?"**
1% dari 30.000 case adalah 300, sedangkan tiga arc noise muncul 371, 359, dan 358
kali. Dependency-nya juga tinggi (0,96 sampai 0,99), jadi ketiganya lolos. Dengan 2%
(600 case) yang tersisa tepat jalur utamanya.

**"Bukankah dependency tinggi berarti hubungannya kuat?"**
Belum tentu. FNOL → Claim Decision hanya terjadi 192 kali, tetapi dependency-nya
192/193 ≈ 0,995 karena arah sebaliknya tidak pernah terjadi. Karena itu frekuensi
juga harus disaring.

**"Fitness min_frequency = 1 malah lebih tinggi, kenapa bukan itu yang dipakai?"**
Selisihnya hanya 0,002 dan jumlah case yang cocok sama persis. Sebagai gantinya
modelnya dua kali lebih besar dan tidak sound. Model yang lebih sederhana lebih
berguna.

Angka-angka ini juga tampil di aplikasi, di kartu "Perbandingan Alpha dan Heuristic".

## Kalau ditanya dosen: analisis bisnis

**Temuan utama di dataset asli**

| Pertanyaan bisnis | Jawaban |
|---|---|
| Di mana klaim paling lama menunggu? | FNOL → Assign Claim: median 15,0 hari, 43% dari seluruh waktu tunggu |
| Apakah RPA lebih cepat? | Tidak terlihat: 35,0 hari untuk RPA (10.600 case) dan manusia (19.400 case) |
| Berapa klaim yang menyimpang? | 735 dari 30.000 case (2,45%) |
| Berapa yang berisiko tinggi? | 186 case, total nilai klaim 1.051.766 |

Risiko tinggi terdiri dari 178 klaim yang ditutup sebelum pembayaran dan 8 pembayaran
sebelum keputusan klaim.

**"Apa saran untuk pemilik bisnis?"**
Percepat penugasan klaim dulu. Transisi lain hanya sekitar 5 hari, jadi perbaikan di
sana dampaknya lebih kecil. Menambah RPA saja belum tentu membantu, karena lama
proses dan kepatuhannya hampir sama dengan manusia. Data ini tidak menjelaskan
*kenapa* penugasan lambat; itu harus ditanyakan ke tim operasional.

**"Kenapa median dan P90, bukan rata-rata?"**
Rata-rata mudah tertarik oleh beberapa case yang sangat lama. Median menggambarkan
case yang biasa, sedangkan P90 dipakai untuk menjanjikan batas waktu. Rata-rata tetap
ada di tabel waktu tunggu.

**"Waktu tunggu dihitung dari mana?"**
Selisih timestamp dua event berurutan dalam satu case. Log hanya punya satu timestamp
per event, jadi lama pengerjaan dan lama menunggu tidak bisa dipisahkan.

**"Kenapa transisi yang jarang tidak disebut bottleneck?"**
Bottleneck hanya dipilih dari transisi yang terjadi di minimal 5% jumlah case (1.500
kali). FNOL → Claim Decision juga lambat (14,6 hari), tetapi hanya terjadi 192 kali.
Semua transisi tetap ada di tabel.

**"Kenapa agent_name dan adjuster_name tidak dianalisis?"**
Keduanya punya sekitar 25.800 nilai berbeda untuk 30.000 case. Satu nama rata-rata hanya
muncul di 1,2 case, jadi membandingkan kinerja per orang tidak bermakna. Aplikasi
menuliskan alasan ini di kartu Segmentasi.

**"Bagaimana aplikasi tahu ada penyimpangan?"**
Varian tersering dianggap alur normal. Case lain dibandingkan dengannya: urutan
terbalik, aktivitas dilewati, jumlahnya berbeda, atau ada aktivitas di luar alur. Satu
case bisa masuk beberapa kategori. Bila varian utamanya kurang dari 50% case, aplikasi
memperingatkan bahwa "menyimpang" belum tentu salah.

**"Siapa yang menentukan tingkat risikonya?"**
Kami, untuk empat pasangan aktivitas klaim asuransi. Kategori lain ditulis "Belum
dinilai", karena risikonya harus ditentukan pemilik bisnis.

**"Apakah 186 case itu pasti kecurangan?"**
Tidak. Data hanya menunjukkan urutan pencatatan, jadi bisa saja waktunya salah dicatat.
Daftar itu untuk diperiksa, bukan bukti pelanggaran.

**"Katanya algoritmanya ditulis sendiri, kok ada pm4py?"**
Petri net tetap dibuat oleh Alpha Miner dan Heuristic Miner buatan sendiri. pm4py hanya
mengukur hasilnya (fitness, precision, soundness), dan di layar ditandai "dihitung
dengan pm4py". Ada test yang memastikan pm4py tidak dipakai di bagian lain aplikasi.

**"Arti fitness, precision, dan sound?"**
- Fitness: seberapa banyak perilaku di data yang bisa diikuti model.
- Precision: seberapa sedikit model mengizinkan perilaku yang tidak pernah terjadi.
- Sound: setiap case dijamin bisa selesai tanpa macet.

**"Bisa untuk dataset lain?"**
Bisa. Kolom kategori, angka, dan nilai uang dikenali otomatis. Yang khusus asuransi
hanya label dan tingkat risiko empat penyimpangan tadi; dataset lain memakai label
umum seperti "X terjadi sebelum Y".

**"Filter tanggal memotong case?"**
Tidak. Yang dilihat adalah tanggal event pertamanya, lalu case itu diambil utuh. Kalau
dipotong, case tampak lebih cepat dan aktivitasnya seolah dilewati.
