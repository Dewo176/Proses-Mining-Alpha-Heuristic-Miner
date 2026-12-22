import type { ElementDefinition } from 'cytoscape'
import type { PetriNet, Place, Transition } from '../api/types'
import { formatDependency, formatInteger } from '../lib/format'

const MAX_NAME_LENGTH = 36
/** Warna angka frekuensi di gambar PDF. */
const MUTED = '#475569'
const MIN_ARC_WIDTH = 2
const MAX_ARC_WIDTH = 7

/** Ubah petri net dari backend menjadi elemen Cytoscape. Id tidak diubah. */
export function toElements(net: PetriNet, textColor = MUTED): ElementDefinition[] {
  const maxFrequency = Math.max(1, ...net.arcs.map((arc) => arc.frequency ?? 0))
  return [
    ...net.places.map(placeElement),
    ...net.transitions.map((transition) => transitionElement(transition, textColor)),
    ...net.arcs.map((arc) => ({
      group: 'edges' as const,
      data: {
        id: arc.id,
        source: arc.source,
        target: arc.target,
        width: arcWidth(arc.frequency, maxFrequency),
        label: arc.dependency === null ? '' : formatDependency(arc.dependency),
      },
    })),
  ]
}

/** Memakai akar, supaya arc yang jarang tetap terlihat di samping arc utama. */
export function arcWidth(frequency: number | null, maxFrequency: number): number {
  if (frequency === null) return MIN_ARC_WIDTH
  return MIN_ARC_WIDTH + (MAX_ARC_WIDTH - MIN_ARC_WIDTH) * Math.sqrt(frequency / maxFrequency)
}

function placeElement(place: Place): ElementDefinition {
  return {
    group: 'nodes',
    data: { id: place.id, label: place.label },
    classes: `place ${place.type}`,
  }
}

function transitionElement(transition: Transition, textColor: string): ElementDefinition {
  if (transition.silent) {
    return { group: 'nodes', data: { id: transition.id }, classes: 'silent' }
  }
  const { id, alias, label, frequency } = transition
  return {
    group: 'nodes',
    data: {
      id,
      label: `${alias}\n${shorten(label)}`,
      frequencyText: formatInteger(frequency),
      frequencyImage: frequencyImage(formatInteger(frequency), textColor),
    },
    classes: 'transition',
  }
}

export function shorten(name: string): string {
  return name.length > MAX_NAME_LENGTH ? `${name.slice(0, MAX_NAME_LENGTH - 1)}…` : name
}

/**
 * Node Cytoscape hanya punya satu gaya teks, jadi frekuensi yang lebih kecil
 * digambar sebagai latar SVG di bagian bawah node.
 */
export function frequencyImage(text: string, color = MUTED): string {
  return svgUrl(
    168,
    30,
    `<text x="84" y="20" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="19" fill="${color}">${text}×</text>`,
  )
}

/** Titik token di tengah place source. */
export function tokenImage(color: string): string {
  return svgUrl(48, 48, `<circle cx="24" cy="24" r="9" fill="${color}"/>`)
}

/** Ganti warna teks frekuensi, misalnya saat tema berubah. */
export function recolorFrequencies(nodes: { data: (key: string, value?: string) => string }[], color: string) {
  for (const node of nodes) {
    const text = node.data('frequencyText')
    if (text) node.data('frequencyImage', frequencyImage(text, color))
  }
}

function svgUrl(width: number, height: number, content: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${content}</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}
