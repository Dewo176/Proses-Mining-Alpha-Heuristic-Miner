# Process Mining App

Aplikasi web untuk mengekstrak petri net dari event log dengan **Alpha Miner** dan
**Heuristic Miner**, lengkap dengan langkah perhitungannya, ekspor PDF, dan analisis bisnis.
Tugas kelompok Process Mining, UTY. Semuanya berjalan di laptop sendiri; setelah dipasang,
tidak butuh internet.

## Kebutuhan sistem

- Windows 10 atau 11
- Python 3.11 atau lebih baru, 64-bit (diuji dengan 3.13)
- Node.js 22.12 atau lebih baru (20.19 ke atas juga bisa)
- Browser modern. Google Chrome dibutuhkan untuk test Playwright.
- Port 8000 dan 5173 tidak dipakai program lain

## Instalasi

Sekali saja di setiap laptop, dengan internet. Dari folder utama proyek:

```powershell
powershell -ExecutionPolicy Bypass -File setup.ps1
```

Skrip ini memeriksa versi Python dan Node, membuat virtual environment, lalu memasang semua
paket dengan versi yang sama seperti saat diuji. Jalankan lagi setelah mengambil versi
terbaru dari repo.

Dataset asuransi tidak ikut di repo. Salin `Insurance_claims_event_log.csv` ke folder
`backend\data\`. Tanpa file itu aplikasi tetap berjalan dengan dataset demo lainnya.

## Menjalankan

```powershell
powershell -ExecutionPolicy Bypass -File start-demo.ps1
```

Tunggu sampai muncul **Siap untuk demo**, lalu browser terbuka di http://localhost:5173.
Skrip ini sudah memuat dataset asuransi dan menghitung semua analisisnya, jadi tidak ada jeda
panjang saat demo. Untuk berhenti, tutup jendela **Backend** dan **Frontend** di taskbar.

Di halaman awal, pilih file sendiri atau klik salah satu kartu **Dataset contoh**. Kegunaan setiap
file contoh dijelaskan di [demo_data/README.md](demo_data/README.md).

### Memutar animasi token

Di **Penemuan proses**, panel **Simulasi token** ada di samping petri net.

1. Pilih varian di dropdown **Varian** (Varian 1 = alur paling sering).
2. Tekan **Putar**. Token berjalan dari place awal; transition yang siap menyala hijau,
   token yang dipaksa merah, dan token yang tertinggal oranye.
3. **Jeda** menghentikan sementara, **Langkah maju** maju satu kejadian, tombol putar balik
   mengulang dari awal, dan 0,5× / 1× / 2× mengatur kecepatan.
4. Penghitung p, c, m, r dan rumus fitness di bawahnya ikut berubah setiap kejadian.

Di **Perbandingan model**, satu dropdown varian dan tombol **Putar** menjalankan token di
petri net Alpha dan Heuristic sekaligus.

### Mode presentasi

Tekan **P** atau ikon layar di kanan atas. Sidebar dan top bar disembunyikan, huruf lebih
besar, dan petri net mendapat ruang terbesar. Tekan **F11** agar browser memenuhi layar.

| Tombol | Fungsi |
|---|---|
| ← → | Langkah perhitungan sebelumnya / berikutnya |
| M | Ganti metode (Alpha ↔ Heuristic) |
| Spasi | Putar atau jeda animasi token |
| F | Pas layar: petri net muat di kanvas |
| 1 2 3 4 | Penemuan proses, Perbandingan model, Analisis bisnis, Ekspor |
| ? | Daftar pintasan |
| Esc | Keluar dari mode presentasi |

Pintasan tidak aktif saat sedang mengetik di kolom isian. Indikator di pojok kanan atas
menunjukkan metode dan langkah yang sedang tampil.

## Kembali ke versi sebelum desain ulang

Versi lama (sebelum desain ulang) disimpan sebagai tag `v1.0-demo`; versi sekarang adalah
`v1.1-desain`. Bila versi baru bermasalah menjelang demo, tutup dulu jendela Backend dan
Frontend, lalu dari folder utama proyek:

```powershell
git checkout v1.0-demo
powershell -ExecutionPolicy Bypass -File setup.ps1
powershell -ExecutionPolicy Bypass -File start-demo.ps1
```

Untuk kembali ke versi terbaru: `git checkout main`, lalu jalankan `setup.ps1` lagi.
`git checkout` menolak berpindah bila ada file yang diubah dan belum di-commit; simpan dulu
dengan `git stash`.

## Pemecahan masalah

**"running scripts is disabled on this system" atau skrip .ps1 diblokir**
Pakai perintah lengkap di atas, dengan `-ExecutionPolicy Bypass`. Jangan klik dua kali file
.ps1. Pengaturan Windows tidak perlu diubah.

**"Port 8000 (atau 5173) sedang dipakai program lain"**
Pesannya menyebut nama program dan PID-nya. Tutup program itu, atau cari jendela Backend dan
Frontend lama di taskbar. Bila yang berjalan adalah aplikasi ini sendiri, `start-demo.ps1`
memakainya lagi tanpa pesan error.

**"Dataset hilang dari memori server" atau "Server tidak bisa dihubungi"**
Dataset hanya disimpan di memori, jadi hilang setiap kali backend restart.

1. Bila jendela Backend tertutup, jalankan lagi `start-demo.ps1`. Halaman di browser biarkan
   terbuka.
2. Tekan **Muat ulang dataset** di aplikasi. Filter yang aktif ikut dipasang lagi.
3. Bila halaman sempat di-refresh, file yang di-upload sendiri harus dipilih ulang. Dataset
   contoh tidak perlu.

**"Dataset asuransi belum ada"**
Salin file CSV-nya ke `backend\data\` dengan nama persis `Insurance_claims_event_log.csv`,
lalu jalankan lagi `start-demo.ps1`.

**Backend atau Frontend "belum siap setelah 2 menit"**
Buka jendelanya di taskbar dan baca pesan errornya. Biasanya cukup dengan menjalankan ulang
`setup.ps1`.

**Python atau Node "tidak ditemukan" padahal sudah dipasang**
Tutup terminal, lalu buka yang baru. Untuk Python, pastikan "Add python.exe to PATH"
dicentang saat memasang.

## Untuk pengembang

| Perintah | Dari folder | Fungsi |
|---|---|---|
| `.venv\Scripts\python -m pytest` | `backend` | Test backend |
| `npm.cmd test` | `frontend` | Test komponen |
| `npm.cmd run test:e2e` | `frontend` | Test Playwright dengan jaringan eksternal diblokir |
| `npm.cmd run test:demo` | `frontend` | Alur demo lengkap: menjalankan `start-demo.ps1`, mengukur waktu, dan menyimpan screenshot di `test-results\desain\10-alur-demo` |
| `npm.cmd run build` | `frontend` | Cek tipe dan build |
| `npm.cmd run dev` | `frontend` | Frontend dengan hot reload |

Tutup dulu jendela Backend dan Frontend sebelum menjalankan test Playwright, karena test itu
menjalankan servernya sendiri. `test:demo` juga butuh port 8000 dan 5173 kosong; setelah
selesai ia menutup jendela server yang dibukanya.

Aturan proyek dan format data ada di [CLAUDE.md](CLAUDE.md). Catatan untuk presentasi ada di
[CATATAN_KELOMPOK.md](CATATAN_KELOMPOK.md).
