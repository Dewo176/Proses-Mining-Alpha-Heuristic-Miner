/**
 * Mode wizard: petri net "tumbuh" mengikuti langkah perhitungan. Fungsi di sini
 * murni (tanpa Cytoscape), supaya bisa diuji tersendiri.
 */
import type { DependencyArc, Highlight, PetriNet, Reveal } from '../api/types'

/** Id yang terlihat pada satu langkah; null berarti model lengkap. */
export type Shown = Set<string> | null

export function shownIds(reveal: Reveal | null): Shown {
  if (!reveal) return null
  return new Set([
    ...reveal.places,
    ...reveal.transitions,
    ...reveal.arcs,
    ...reveal.dependency_arcs.map((arc) => arc.id),
  ])
}

export function netIds(net: PetriNet): Set<string> {
  return new Set([
    ...net.places.map((place) => place.id),
    ...net.transitions.map((transition) => transition.id),
    ...net.arcs.map((arc) => arc.id),
  ])
}

/** Model lengkap berisi semua elemen petri net, tanpa arc dependency graph. */
export function isShown(shown: Shown, id: string, all: Set<string>): boolean {
  return shown ? shown.has(id) : all.has(id)
}

/** Elemen yang terlihat sekarang tetapi belum terlihat pada langkah sebelumnya. */
export function appearedIds(previous: Shown, next: Shown, all: Set<string>): string[] {
  const now = next ? [...next] : [...all]
  return now.filter((id) => !isShown(previous, id, all))
}

/**
 * Sorotan langkah menunjuk arc petri net, yang belum tergambar saat dependency
 * graph tampil. Arc a → b ikut disorot bila langkah itu menyorot arc keluar
 * dari a dan arc masuk ke b.
 */
export function dependencyHighlight(
  arcs: DependencyArc[],
  highlight: Highlight,
  net: PetriNet,
): string[] {
  const byId = new Map(net.arcs.map((arc) => [arc.id, arc]))
  const chosen = highlight.arcs.flatMap((id) => byId.get(id) ?? [])
  const leaving = new Set(chosen.map((arc) => arc.source))
  const entering = new Set(chosen.map((arc) => arc.target))
  return arcs
    .filter((arc) => leaving.has(arc.source) && entering.has(arc.target))
    .map((arc) => arc.id)
}

/** Geser horizontal τ yang dihapus, bila beberapa digabung ke place yang sama. */
export function ghostOffsets(count: number, gap = 28): number[] {
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * gap)
}
