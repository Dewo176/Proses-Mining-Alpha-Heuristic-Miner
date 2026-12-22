/** Penjelasan satu kalimat untuk istilah teknis, dipakai oleh <Term>. */
export const GLOSSARY = {
  fitness: 'Seberapa banyak perilaku di event log yang bisa diikuti oleh model (1 = semua).',
  precision:
    'Seberapa sedikit model mengizinkan perilaku yang tidak pernah terjadi di event log (1 = tidak ada).',
  sound: 'Setiap case dijamin bisa selesai dengan benar, tanpa macet dan tanpa token tersisa.',
  dependency:
    'Ukuran -1 sampai 1 seberapa yakin a selalu diikuti b, dihitung dari |a>b| dan |b>a|.',
  tau: 'Silent transition (τ): langkah bantu tanpa aktivitas nyata, untuk pilihan, lewati, atau ulangi.',
  directlyFollows: 'a > b berarti b pernah terjadi tepat setelah a di dalam satu case.',
  variant: 'Varian adalah urutan aktivitas yang sama persis; case dengan urutan sama digabung.',
  median: 'Nilai tengah: separuh case lebih cepat dan separuh lebih lambat dari angka ini.',
  p90: 'Persentil 90: 9 dari 10 case selesai dalam waktu ini.',
  bottleneck: 'Transisi dengan waktu tunggu terlama di antara yang sering terjadi.',
  frequency: 'Arc yang terjadi lebih jarang dari batas ini dianggap noise dan dibuang.',
  andThreshold: 'Di atas batas ini dua cabang dianggap berjalan bersamaan (AND), di bawahnya pilihan (XOR).',
  relativeToBest: 'Arc hanya dipertahankan bila dependency-nya dekat dengan arc terbaik aktivitas itu.',
  place: 'Place (lingkaran) menampung token: tanda bahwa langkah berikutnya boleh dimulai.',
  transition: 'Transition (kotak) adalah satu aktivitas di proses.',
} as const

export type GlossaryKey = keyof typeof GLOSSARY
