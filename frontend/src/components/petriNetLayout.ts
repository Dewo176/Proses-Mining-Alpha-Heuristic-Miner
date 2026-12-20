export interface Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

/**
 * Jarak dagre. Net kecil dibuat rapat supaya tampil besar di layar. Net yang
 * bercabang butuh ruang untuk label arc. Net besar dirapatkan lagi supaya
 * tetap terbaca saat dipaskan ke layar.
 */
export function layoutSpacing(elementCount: number) {
  if (elementCount <= 30) return { nodeSep: 28, rankSep: 80, edgeSep: 20 }
  if (elementCount <= 120) return { nodeSep: 60, rankSep: 80, edgeSep: 44 }
  return { nodeSep: 36, rankSep: 60, edgeSep: 16 }
}

/**
 * Indeks label yang menimpa node atau label lain. Label diproses berurutan,
 * jadi letakkan yang paling penting di depan.
 */
export function collidingLabels(labels: Box[], nodes: Box[]): Set<number> {
  const kept: Box[] = []
  const colliding = new Set<number>()
  labels.forEach((label, index) => {
    if ([...nodes, ...kept].some((box) => overlaps(label, box))) colliding.add(index)
    else kept.push(label)
  })
  return colliding
}

function overlaps(a: Box, b: Box): boolean {
  return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2
}

interface Point {
  x: number
  y: number
}

/** Jumlah pasangan garis lurus yang bersilangan, di luar ujung yang sama. */
export function countCrossings(lines: [Point, Point][]): number {
  const side = (a: Point, b: Point, p: Point) =>
    Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x))
  let count = 0
  lines.forEach(([a, b], index) => {
    for (const [c, d] of lines.slice(index + 1)) {
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) count++
    }
  })
  return count
}

const EXPORT_SCALE = 3
/** Di bawah batas 50 juta piksel di backend/app/export/image.py. */
const MAX_EXPORT_PIXELS = 40_000_000
/** Canvas yang lebih panjang dari ini gagal digambar di sebagian browser. */
const MAX_EXPORT_SIDE = 16_000

/** Skala gambar untuk PDF, diperkecil bila petri net-nya sangat besar. */
export function exportScale(width: number, height: number): number {
  return Math.min(
    EXPORT_SCALE,
    Math.sqrt(MAX_EXPORT_PIXELS / (width * height)),
    MAX_EXPORT_SIDE / Math.max(width, height),
  )
}

/**
 * Ruang gambar di halaman A4 tegak dan mendatar, dalam pt. Sama dengan
 * MARGIN dan AROUND_PICTURE di backend/app/export.
 */
const PDF_AREAS = [
  [178, 231],
  [265, 144],
].map(([width, height]) => [(width / 25.4) * 72, (height / 25.4) * 72])

/** Pengecilan gambar (pt per piksel) di orientasi halaman yang paling menguntungkan. */
export function pdfScale(width: number, height: number): number {
  return Math.max(...PDF_AREAS.map(([w, h]) => Math.min(w / width, h / height)))
}
