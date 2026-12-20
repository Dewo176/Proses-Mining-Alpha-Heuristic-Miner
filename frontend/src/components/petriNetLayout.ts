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
