# Process Mining App — Tugas Kelompok Process Mining (UTY)

## Tujuan
Aplikasi web untuk mengekstrak petri net dari event log menggunakan
Alpha Miner dan Heuristic Miner. Didemokan langsung di kelas (tanpa
laporan/slide), dijalankan lokal di laptop.

## Spesifikasi wajib dari dosen
1. Membaca event log yang minimal berisi: case id, activity, timestamp.
   Jika tidak sesuai, tampilkan peringatan dan JANGAN proses lebih lanjut.
2. Pengguna bisa memilih metode: Alpha Miner atau Heuristic Miner.
3. Untuk setiap miner, tampilkan petri net BESERTA langkah-langkah
   perhitungannya secara mudah dipahami.
4. Ekspor gambar petri net + langkah perhitungan ke PDF.
5. Fitur tambahan yang bermanfaat untuk pemilik bisnis (poin bonus).
6. Harus berjalan pada dataset Insurance_claims_event_log.csv.

## Tech stack
- Backend: Python 3.11+, FastAPI, pandas, uvicorn. Folder `backend/`.
- Frontend: React + Vite + TypeScript + Tailwind, Cytoscape.js (layout
  dagre) untuk petri net. Folder `frontend/`.
- PDF: ReportLab + font DejaVu di backend (`app/export/`). Gambar petri net
  berupa PNG dari Cytoscape yang dikirim frontend; TIDAK memakai Graphviz.
- pm4py HANYA dipakai di tests untuk verifikasi hasil, BUKAN untuk
  menjalankan algoritma di aplikasi.

## Aturan penting
- Algoritma Alpha Miner dan Heuristic Miner DITULIS SENDIRI (pure Python),
  karena aplikasi harus menampilkan setiap langkah perhitungannya.
- Setiap miner mengembalikan JSON berisi `steps` (langkah perhitungan
  berurutan) dan `petri_net` (places, transitions, arcs).
- Semua teks penjelasan untuk pengguna dalam Bahasa Indonesia.
  Nama variabel dan kode dalam bahasa Inggris.
- Jujur soal keterbatasan algoritma: tampilkan peringatan di output,
  jangan disembunyikan.
- Setiap fitur baru harus disertai test (pytest) dan test harus lulus.

## Format hasil miner
Sumber kebenaran: `backend/app/core/steps.py` dan `petri_net.py`. Bila
berubah, sesuaikan `frontend/src/api/types.ts`, lalu dari folder `backend/`
jalankan `.venv\Scripts\python ..\frontend\src\test\fixtures\generate.py`.

- Hasil: `algorithm`, `aliases` (alias → nama asli), `steps`, `petri_net`,
  `warnings`, `stats`; Heuristic juga `parameters`.
- `step`: `id`, `title`, `explanation`, `formula` (boleh null), `blocks`,
  `highlight`. Di dalam formula, spasi ganda memisahkan bagian-bagiannya.
- `blocks` ada tiga jenis. Penampilnya satu di layar (`BlockRenderer.tsx`) dan
  satu di PDF (`export/blocks.py`); keduanya harus tetap sejalan.
  - `table`: `caption`, `columns`, `rows`, `cell_styles` (boleh null, ukurannya
    sama dengan `rows`). Kolom pertama berjudul "" berarti matriks. Lebih dari
    100 baris dipotong dan jumlah aslinya ditulis di caption.
  - `sets`: daftar `{label, value[]}`, misalnya X_L = { ... }.
  - `text`: `content`.
- `highlight`: id elemen petri net dalam `places`, `transitions`, `arcs`. Id
  harus ada di `petri_net`.
- `warning`: `message`, `kind`, `related` (bentuknya sama dengan `highlight`).
  Peringatan data dari upload berbeda: hanya daftar string.
  - `structural`: bagian model yang tidak terhubung. HANYA jenis ini yang
    otomatis diberi garis putus-putus oranye.
  - `noise`, `split_join`, `other`: elemennya disorot saat peringatan diklik.
- Angka di dalam teks sudah diformat gaya Indonesia (30.000 dan 0,987).
  Dependency yang membulat ke 1 ditulis "≈1,000", bukan ">0,999", karena ">"
  berarti directly-follows.

## Penamaan elemen petri net
- Aktivitas memakai alias a, b, c, ... dari varian tersering. Id transition
  `t_a`, id arc `asal->tujuan`, id place di tengah `p1`, `p2`, ...
- Yang dibaca pengguna adalah `label` place:
  - Alpha: `i_L`, `o_L`, dan `p({a},{b,e})` = place antara a dan pilihan b/e.
  - Heuristic: `source`, `sink`, `p(a→b)` = hasil penggabungan di antara a dan
    b, `out(a)` = place output a, `in(f)` = place input f. Bila satu aktivitas
    punya beberapa grup, diberi angka: `out(d)₁`, `out(d)₂`.
- Silent transition (τ) hanya ada di Heuristic: `silent: true`.
- Di layar, nama place hanya tampil bila disorot atau ditunjuk mouse, kecuali
  place awal dan akhir. Di PDF semuanya tampil.

## Ekspor PDF
- Backend menghitung sendiri isi laporan; frontend hanya mengirim gambar.
- Gambar dirender `petriNetExport.ts` di Cytoscape tersembunyi dengan layout
  kiri-ke-kanan dan atas-ke-bawah, lalu dipilih yang teksnya terbesar di A4.
  Target: teks di kotak transition minimal 8 pt untuk dataset asli (diperiksa
  di test Playwright).
- Ukuran ruang gambar ditulis di dua tempat dan harus sama: `PDF_AREAS`
  (`petriNetLayout.ts`) dan `PICTURE_AREAS` (`export/pdf.py`).
- Semua teks masuk PDF lewat `paragraph()`, yang meng-escape `<` dan `&`.

## Fakta dataset Insurance_claims_event_log.csv
- 180.000 baris, 30.000 case, 6 aktivitas, tiap case tepat 6 event.
- Kolom wajib: case_id, activity_name, timestamp
  (format "2020-09-24 14:08:42.423530").
- Kolom atribut: claimant_name, agent_name, adjuster_name, claim_amount,
  claimant_age, type_of_policy, car_make, car_model, car_year,
  type_of_accident, user_type (RPA / manusia).
- 15 varian; ±97,5% case mengikuti alur:
  FNOL → Assign Claim → Claim Decision → Set Reserve → Payment Sent → Close Claim.
  Sisanya hanya menukar dua aktivitas bersebelahan (noise).
- Konsekuensi: Alpha Miner akan menganggap banyak pasangan sebagai
  paralel (||) karena noise ini, sedangkan Heuristic Miner bisa
  menyaringnya dengan threshold. Perbedaan ini sengaja ditonjolkan saat demo.

## Struktur folder
process-mining-app/
├── CLAUDE.md
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app, CORS, router
│   │   ├── api/routes.py      # endpoint
│   │   ├── core/validation.py # baca file + validasi + deteksi kolom
│   │   ├── core/eventlog.py   # sorting, trace, varian, statistik
│   │   ├── core/store.py      # penyimpanan dataset in-memory
│   │   ├── core/steps.py      # format steps, blocks, highlight, warning
│   │   ├── core/petri_net.py  # format place, transition, arc
│   │   ├── export/            # laporan PDF dan font
│   │   └── miners/
│   │       ├── alpha.py
│   │       └── heuristic.py
│   ├── data/                  # dataset (masukkan ke .gitignore)
│   ├── tests/
│   └── requirements.txt
└── frontend/
    ├── src/api/               # client dan tipe JSON backend
    ├── src/components/        # petri net, langkah, peringatan, legenda
    ├── src/features/          # halaman upload dan analisis
    └── e2e/                   # test Playwright