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
- pm4py TIDAK BOLEH dipakai untuk menemukan model. Di aplikasi ia hanya boleh
  MENGUKUR model (fitness, precision, soundness), khusus di
  `app/analysis/evaluation.py`, dan UI harus menulis "dihitung dengan pm4py".
  Selain itu pm4py hanya dipakai di tests. Aturan ini dijaga oleh test.
- Token-based replay untuk animasi "Simulasi token" ditulis sendiri di
  `app/analysis/replay.py` (tanpa pm4py). Test membandingkannya dengan pm4py:
  p, c, m, r dan fitness per varian harus sama untuk Alpha dan Heuristic
  default. τ dicari dengan BFS berbatas kedalaman; pada parameter Heuristic
  yang sangat longgar, varian tidak fit yang langka bisa berbeda sedikit dari
  heuristik pm4py (dicatat di test).
- Grafik memakai Recharts. Graf proses memakai Cytoscape seperti petri net.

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
- `step`: `id`, `title`, `explanation`, `formula` (boleh null), `formula_card`
  (boleh null), `blocks`, `highlight`. Di dalam formula, spasi ganda memisahkan
  bagian-bagiannya.
- `formula_card`: rumus yang dipecah per bagian, untuk dibaca pengguna. Isinya
  `parts` (`expression`, `reading` = "Dibaca:", `example` = "Di data ini:" dengan
  angka dari dataset, boleh null) dan `symbols` (`symbol`, `meaning`, hanya yang
  dipakai di kartu itu; diperiksa test). Arti simbol umum ada di `SYMBOLS`
  (`steps.py`). Semua langkah ber-`formula` punya kartu, ditambah Seleksi arc dan
  Dependency graph. Bila ada kartu, layar (`FormulaCard.tsx`) dan PDF
  (`formula_card()` di `export/blocks.py`) menampilkannya, bukan `formula`.
  Penulisannya sama di keduanya (`formulaNotation.ts` / `_notation_markup`): `T_L`
  menjadi subscript, subscript Unicode (t₁) diperbesar, huruf tunggal di rumus
  miring. Nama parameter seperti `min_frequency` tidak tersentuh.
- `blocks` ada tiga jenis. Penampilnya satu di layar (`BlockRenderer.tsx`) dan
  satu di PDF (`export/blocks.py`); keduanya harus tetap sejalan.
  - `table`: `caption`, `columns`, `rows`, `cell_styles` (boleh null, ukurannya
    sama dengan `rows`). Kolom pertama berjudul "" berarti matriks. Lebih dari
    100 baris dipotong dan jumlah aslinya ditulis di caption.
  - `sets`: daftar `{label, value[]}`, misalnya X_L = { ... }.
  - `text`: `content`.
- `highlight`: id elemen petri net dalam `places`, `transitions`, `arcs`. Id
  harus ada di `petri_net`.
- `reveal`: bagian petri net yang sudah terbentuk pada langkah itu (selalu
  diisi; langkah yang lengkap berisi semua id). Bentuknya seperti `highlight`,
  ditambah `dependency_arcs` (Heuristic: arc a → b antar transition, id
  `dep_a_b`, tidak ada di `petri_net`), `removed_silents` (τ yang dihapus saat
  penyederhanaan, dengan id place hasil gabungannya), dan `message` ("Model
  belum terbentuk" bila kosong). Alpha: kosong sebelum T_L, lalu transition,
  place (P_L), arc (F_L). Heuristic: aktivitas, dependency graph mulai Seleksi
  arc, petri net lengkap mulai Konversi.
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

## Simulasi token
- `GET /api/datasets/{id}/replay/{alpha|heuristic}?variant_index=` (0 = varian
  tersering; parameter Heuristic sama dengan endpoint mining), hasilnya di-cache.
- Backend mengirim kejadian (`start`, `fire`, `skip`, `end`) dengan token yang
  diambil, ditaruh, dipaksa, dan tertinggal. Frontend (`src/features/replay/`)
  memecahnya menjadi fase animasi di `timeline.ts` (fungsi murni, diuji Vitest)
  dan menggambar token di kanvas di atas Cytoscape (`TokenOverlay.tsx`).
- Selama simulasi berjalan, sorotan langkah perhitungan dimatikan dan model
  selalu tampil lengkap.

## Model tumbuh (mode wizard)
- Petri net di layar mengikuti `reveal` langkah aktif. Layout dihitung sekali
  dari model lengkap; elemen yang belum terbentuk hanya disembunyikan
  (`reveal-hidden`), jadi posisinya tidak berubah. Logika murninya di
  `petriNetReveal.ts` (diuji Vitest), Cytoscape-nya di `PetriNetView.tsx`.
- Elemen baru muncul dengan fade + scale singkat lalu berpendar warna aksen
  (`reveal-new`, underlay, supaya tidak tertukar dengan sorotan). τ yang dihapus
  digambar sementara (`ghost`) lalu memudar. Tanpa animasi bila
  `prefers-reduced-motion`.
- Model lengkap dipakai bila toggle "Tampilkan model lengkap" aktif (disimpan di
  localStorage `model-lengkap`), di mode "Tampilkan semua langkah", saat
  peringatan diklik, dan selama simulasi token. Ekspor PDF selalu model lengkap.
- Test Playwright lain menyalakan toggle itu; model tumbuh diuji di
  `e2e/reveal.spec.ts`.

## Mode presentasi
- Tombol P atau ikon di top bar. Sidebar dan top bar disembunyikan; kelas
  `presentasi` di `<html>` menaikkan font dasar 16 → 20 px (semua ukuran rem ikut).
  Di Penemuan proses petri net mendapat 2/3 tinggi layar, langkah di panel bawah,
  dan selalu satu langkah per layar.
- Pintasan ditentukan fungsi murni `shortcutFor()` (`src/features/presentation/
  shortcuts.ts`, diuji Vitest). Di luar presentasi hanya P yang aktif. Mati saat
  fokus di kolom isian (input teks, textarea), kecuali Esc; dropdown tidak
  termasuk supaya Spasi tetap memutar token setelah memilih varian. Bila dialog
  terbuka, dialog yang menangani tombolnya.
- Spasi dan F dikirim sebagai perintah (`commands.ts`) ke komponen yang sedang
  tampil (`NetWithReplay`, `PetriNetView`, halaman perbandingan).

## Perbandingan model
- `ComparisonPage.tsx`: petri net Alpha dan Heuristic (parameter slider)
  berdampingan. Skalanya disamakan oleh `ZoomSync` (`graphView.tsx`): Pas layar
  memakai zoom terkecil dari keduanya, tombol zoom mengubah keduanya.
- Satu dropdown varian memutar token di kedua model sekaligus (dua `usePlayback`,
  satu set tombol). Kunci query sama dengan halaman Penemuan proses.
- Tabel pm4py (`EvaluationCard`): nilai terbaik per kolom (`bestScores.ts`) diberi
  latar hijau dan ikon piala; tidak ada tanda bila semua sama, dan "tidak sound"
  tidak pernah terbaik. Kalimat kesimpulan memakai `current_conclusion` (Alpha vs
  Heuristic slider; sama dengan `conclusion` selama slider default).

## Analisis bisnis
- Semua dihitung di `app/analysis/` (pandas), sekali per dataset
  (`StoredDataset.analysis`), dan dikirim sebagai JSON siap tampil. Kalimat
  "Artinya bagi bisnis" juga dibuat di backend, supaya layar dan PDF sama.
- Durasi dikirim sebagai `{seconds, text}`: `seconds` untuk grafik dan
  pengurutan, `text` untuk dibaca. Pakai median dan P90, bukan hanya rata-rata.
- Nama kolom atribut tidak di-hardcode. `cases.py` mengenali jenisnya:
  `categorical` (maksimal 20 nilai), `numeric`, `high_cardinality`, `constant`,
  `varying` (berubah di dalam satu case). Selain `categorical`, kolom tidak
  dibandingkan per nilai dan alasannya ditampilkan ke pengguna.
- Kolom otomasi dikenali dari nilainya (RPA, bot, sistem, ...). "Auto" sengaja
  tidak termasuk, karena di asuransi artinya polis mobil.
- Bottleneck hanya dipilih dari transisi yang terjadi di minimal 5% jumlah case.
- Penyimpangan = beda dari varian utama: urutan terbalik, aktivitas dilewati,
  jumlahnya berbeda, atau di luar alur. Label bisnis dan tingkat risiko hanya
  untuk pasangan di `_KNOWN_ORDERS`; sisanya berlabel generik dan risikonya
  "Belum dinilai".
- Filter menghasilkan dataset turunan (`core/filtering.py`) dengan `dataset_id`
  sendiri. Satu case selalu ikut utuh atau tidak sama sekali; rentang tanggal
  dibandingkan dengan event pertamanya.

## Keandalan saat demo
- Dataset contoh dibuka lewat nama dari daftar tetap `SAMPLES`
  (`core/samples.py`), tidak pernah lewat path. Isi `demo_data/` dibuat oleh
  `demo_data/generate.py`, dan test memeriksa model yang dihasilkannya.
- Aplikasi harus jalan tanpa internet: tidak boleh ada font, ikon, atau library
  dari CDN. pytest dan Playwright memblokir jaringan eksternal dan gagal bila
  ada permintaan ke luar.
- `POST /api/warmup` memuat pm4py dan menghitung semua hasil dataset asuransi.
  Dipanggil `start-demo.ps1` sebelum browser dibuka.
- `npm run test:demo` (`playwright.demo.config.ts`, folder `e2e-demo/`) menjalankan
  `start-demo.ps1` dari nol, lalu seluruh alur demo berurutan. Waktu dan ukuran teks
  PDF ditulis ke `test-results/desain/10-alur-demo/waktu.json`. Port 8000 dan 5173
  harus kosong; jendela server yang dibuka skrip ditutup lagi di akhir.
- Versi rilis ditandai tag: `v1.0-demo` (sebelum desain ulang), `v1.1-desain`.
- Server mati (status 0) atau dataset hilang (404 di `/datasets/...`) dikenali
  di `ApiError.connection` dan ditangani satu tempat: `App.tsx`. Komponen lain
  cukup menampilkan error biasa.
- `backend/constraints.txt` mengunci versi paket. Perbarui dengan `pip freeze`
  bila `requirements.txt` berubah, dan pertahankan tanda `python_version`.
- File `.ps1` hanya boleh berisi ASCII, karena PowerShell 5.1 salah membaca UTF-8.

## Aturan desain ulang
- Kerjakan di branch `desain-ulang`. Hasil tahap 1–6 sudah di-merge ke `main`;
  `main` hanya diperbarui lewat merge bila pengguna memintanya. Versi sebelum
  desain ulang ada di tag `v1.0-demo`.
- Jangan ubah logika algoritma atau format JSON yang ada, kecuali menambah
  field baru.
- Semua test lama harus tetap lulus. Selector Playwright boleh diperbarui,
  tetapi skenario test tidak boleh dihapus.
- Semua aset (font, ikon, library) dibundel lokal, tanpa CDN.
- Semua animasi menghormati `prefers-reduced-motion`.
- Kontras teks minimal WCAG AA. Tema terang adalah default, karena demo
  memakai proyektor.
- Setiap tahap: jalankan semua test, simpan screenshot Playwright di
  `frontend/test-results/desain/<tahap>/`, lalu commit. Screenshot dibuat
  `e2e/design.spec.ts`: `$env:DESAIN_TAHAP='<tahap>'; npx playwright test e2e/design.spec.ts`.
- Nama aplikasi "Jejak" hanya ditulis di `src/lib/brand.ts` (`APP_NAME`).
- Warna hanya lewat token di `src/index.css` (`:root` dan `.dark`). Cytoscape tidak
  bisa membaca CSS variable, jadi memakai `readToken()` dan digambar ulang saat
  tema berganti. Gambar untuk PDF selalu `LIGHT_PALETTE`.
- Alpha violet, Heuristic teal. Untuk teks dan tombol berisi pakai varian `-ink`
  atau `-strong` (teal-700), karena #0D9488 di atas putih hanya 3,7:1.
- Istilah teknis diberi `<Term>`; kalimat penjelasannya di `src/lib/glossary.ts`.
- Tabel data memakai kelas `.data-table`; komponen dasar ada di `src/components/ui/`.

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
- Waktu tunggu FNOL → Assign Claim median 15 hari, transisi lain ±5 hari.
- claimant_name, agent_name, dan adjuster_name hampir unik per case (±25.800
  nilai), jadi tidak bisa dibandingkan per nilai.
- Konsekuensi: Alpha Miner akan menganggap banyak pasangan sebagai
  paralel (||) karena noise ini, sedangkan Heuristic Miner bisa
  menyaringnya dengan threshold. Perbedaan ini sengaja ditonjolkan saat demo.

## Struktur folder
process-mining-app/
├── CLAUDE.md
├── README.md                  # instalasi, cara menjalankan, pemecahan masalah
├── setup.ps1                  # instalasi di laptop baru
├── start-demo.ps1             # menjalankan + pemanasan
├── demo_data/                 # dataset contoh dan pembuatnya
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI app, CORS, router
│   │   ├── api/routes.py      # endpoint
│   │   ├── core/validation.py # baca file + validasi + deteksi kolom
│   │   ├── core/eventlog.py   # sorting, trace, varian, statistik
│   │   ├── core/store.py      # penyimpanan dataset in-memory
│   │   ├── core/samples.py    # dataset contoh di disk
│   │   ├── core/steps.py      # format steps, blocks, highlight, warning
│   │   ├── core/petri_net.py  # format place, transition, arc
│   │   ├── core/filtering.py  # filter dataset per case
│   │   ├── analysis/          # analisis bisnis dan mutu model
│   │   ├── export/            # laporan PDF dan font
│   │   └── miners/
│   │       ├── alpha.py
│   │       └── heuristic.py
│   ├── data/                  # dataset (masukkan ke .gitignore)
│   ├── tests/
│   ├── requirements.txt
│   └── constraints.txt        # versi paket yang dikunci
└── frontend/
    ├── src/api/               # client dan tipe JSON backend
    ├── src/components/        # petri net, langkah, peringatan, legenda
    ├── src/components/ui/     # tombol, badge, tooltip, skeleton, toast, empty state
    ├── src/lib/               # format angka, tema, nama aplikasi, glosarium
    ├── src/features/          # upload, mining, analisis bisnis, filter, recovery, replay,
    │                          # shell (sidebar, top bar), dataset
    └── e2e/                   # test Playwright