# Dataset demo

Semua file ini bisa dibuka dari halaman upload lewat tombol **Muat dataset contoh**.
Urutan di bawah cocok untuk urutan presentasi.

| File | Nama di aplikasi | Yang ditunjukkan |
|---|---|---|
| `tidak_valid.csv` | Tanpa kolom timestamp | Log tanpa timestamp ditolak dengan peringatan dan tidak diproses (spesifikasi no. 1) |
| `kolom_berbeda.csv` | Nama kolom tidak standar | Kolom dipilih sendiri lewat form mapping |
| `alpha_bersih.csv` | Pemesanan (log L1) | Alpha Miner menemukan model yang benar |
| `heuristic_cabang.csv` | Bengkel (XOR, AND, loop) | Heuristic Miner menangani cabang, paralel, loop, dan noise |

Data di folder ini buatan, bukan data nyata. Untuk membuatnya ulang, dari folder `backend`:
`.venv\Scripts\python ..\demo_data\generate.py`. Hasilnya selalu sama.

## alpha_bersih.csv

Log L1 dari buku van der Aalst, 6 case: ⟨a,b,c,d⟩ × 3, ⟨a,c,b,d⟩ × 2, ⟨a,e,d⟩ × 1.

- a = Terima pesanan, b = Cek stok, c = Cek pembayaran, d = Kirim barang,
  e = Verifikasi otomatis.
- Alpha Miner: Y_L = { ({a},{b,e}), ({a},{c,e}), ({b,e},{d}), ({c,e},{d}) }. Cek stok dan
  cek pembayaran berjalan paralel, atau keduanya diganti verifikasi otomatis.
- Hasilnya 6 place, 5 transition, 14 arc, tanpa peringatan. Fitness 1, precision 1, sound.
- Jangan pakai file ini untuk memamerkan Heuristic Miner. Dengan 6 case, nilai dependency
  tidak pernah mencapai batas 0,9, jadi modelnya lebih buruk (fitness 0,878). Ini contoh
  yang baik bila ditanya kapan Alpha Miner lebih unggul: log kecil, lengkap, tanpa noise.

## heuristic_cabang.csv

Proses bengkel, 200 case, 4 di antaranya noise.

- **XOR**: setelah Periksa kerusakan, kendaraan masuk Servis ringan *atau* Bongkar mesin.
- **AND**: Pesan suku cadang *dan* Perbaiki bodi dikerjakan dengan urutan bebas.
- **Self-loop**: Uji jalan bisa diulang (59 kali).
- **τ**: 6 silent transition menghubungkan pilihan XOR dan loop.
- Heuristic Miner: 15 place, 9 transition + 6 τ, 32 arc, tanpa peringatan. 98% case cocok,
  fitness 0,998, sound.
- Ganti ke Alpha Miner untuk perbandingan: 0% case cocok, fitness 0,763, tidak sound, dengan
  peringatan self-loop dan noise.

## tidak_valid.csv

Berisi `case_id`, `activity`, `petugas`. Aplikasi menampilkan "Kolom timestamp tidak
ditemukan" dan tidak menghitung apa pun. Form mapping tetap muncul, tetapi tidak ada kolom
waktu yang bisa dipilih. Memilih `petugas` pun ditolak, karena isinya bukan tanggal.

## kolom_berbeda.csv

Pemisahnya titik koma, seperti CSV dari Excel berbahasa Indonesia, dan tanggalnya
hari/bulan/tahun. Pilih di form mapping:

- Case id: `No Klaim`
- Activity: `Kegiatan`
- Timestamp: `Waktu Kejadian`
