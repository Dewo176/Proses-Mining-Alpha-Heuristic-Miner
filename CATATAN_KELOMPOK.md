# Catatan Kelompok

## Hari demo

Dari folder utama proyek:

```powershell
powershell -ExecutionPolicy Bypass -File start-demo.ps1
```

Skrip ini menjalankan backend **tanpa `--reload`** dan frontend di jendela terpisah,
lalu membuka http://localhost:5173. Untuk berhenti, tutup kedua jendela itu.

Di laptop baru, siapkan dulu sekali saja (butuh internet):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend
npm.cmd install
```

Dataset hanya disimpan di memori. Dengan `--reload`, server restart setiap kali
ada file kode yang berubah, dan dataset yang sudah di-upload ikut hilang. Kalau
server sempat mati, upload ulang datasetnya.

Upload dataset asli (180.000 baris) butuh sekitar 6–7 detik. Itu wajar.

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
