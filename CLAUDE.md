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
- Frontend (tahap berikutnya): React + Vite + TypeScript + Tailwind,
  Cytoscape.js untuk petri net. Folder `frontend/`.
- PDF: Graphviz + ReportLab di backend.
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

## Struktur folder target
process-mining-app/
├── CLAUDE.md
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app, CORS, router
│   │   ├── api/routes.py      # endpoint
│   │   ├── core/validation.py # baca file + validasi + deteksi kolom
│   │   ├── core/eventlog.py   # sorting, trace, varian, statistik
│   │   ├── core/store.py      # penyimpanan dataset in-memory
│   │   └── miners/
│   │       ├── alpha.py
│   │       └── heuristic.py   # tahap berikutnya
│   ├── data/                  # dataset (masukkan ke .gitignore)
│   ├── tests/
│   └── requirements.txt
└── frontend/                  # tahap berikutnya