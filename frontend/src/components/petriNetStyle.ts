/** Gaya Cytoscape yang dipakai bersama oleh tampilan layar dan gambar PDF. */
import cytoscape, { type Core, type EdgeSingular, type StylesheetJson } from 'cytoscape'
import dagre from 'cytoscape-dagre'
import type { MinerWarning } from '../api/types'
import { TOKEN_IMAGE } from './petriNetElements'
import { collidingLabels, type Box } from './petriNetLayout'

cytoscape.use(dagre)

export const INK = '#0f172a'
const ACCENT = '#1d4ed8'
const ACCENT_SOFT = '#dbeafe'
const PROBLEM = '#ea580c'
export const EDGE_LABEL = { fontSize: 20, height: 26, offsetY: -22 }

export const STYLE = [
  {
    selector: 'node',
    style: {
      'font-family': 'Segoe UI, sans-serif',
      color: INK,
      'border-color': INK,
      'border-width': 2,
      'background-color': '#ffffff',
    },
  },
  {
    selector: '.place',
    style: {
      shape: 'ellipse',
      width: 48,
      height: 48,
      'font-size': 19,
      'text-valign': 'bottom',
      'text-margin-y': 6,
      'text-outline-color': '#ffffff',
      'text-outline-width': 3,
    },
  },
  {
    // Label place lain hanya tampil bila disorot atau ditunjuk mouse.
    selector: '.source, .sink, .place.highlighted, .place.hovered',
    style: { label: 'data(label)' },
  },
  {
    selector: '.source',
    style: { 'background-image': TOKEN_IMAGE, 'background-fit': 'contain' },
  },
  {
    selector: '.sink',
    // Label di kanan, karena arc bisa datang dari atas dan bawah.
    style: {
      'border-width': 7,
      'text-halign': 'right',
      'text-valign': 'center',
      'text-margin-x': 6,
      'text-margin-y': 0,
    },
  },
  {
    selector: '.transition',
    style: {
      shape: 'rectangle',
      width: 168,
      height: 172,
      label: 'data(label)',
      'font-size': 24,
      'font-weight': 600,
      'text-wrap': 'wrap',
      'text-max-width': '158px',
      'text-valign': 'center',
      'text-margin-y': -14,
      'background-image': 'data(frequencyImage)',
      'background-fit': 'none',
      'background-width': '168px',
      'background-height': '30px',
      'background-position-y': '100%',
    },
  },
  {
    selector: '.silent',
    style: { shape: 'rectangle', width: 12, height: 56, 'background-color': INK },
  },
  {
    selector: 'edge',
    style: {
      width: 'data(width)',
      'line-color': '#334155',
      'target-arrow-color': '#334155',
      'target-arrow-shape': 'triangle',
      'arrow-scale': 1,
      'curve-style': 'bezier',
      label: 'data(label)',
      color: INK,
      'font-family': 'Segoe UI, sans-serif',
      'font-size': EDGE_LABEL.fontSize,
      'font-weight': 600,
      // Garis tepi putih, bukan latar, supaya label tidak memotong panah.
      'text-outline-color': '#ffffff',
      'text-outline-width': 3,
      'text-margin-y': EDGE_LABEL.offsetY,
    },
  },
  { selector: '.label-hidden', style: { 'text-opacity': 0 } },
  { selector: '.hovered', style: { 'text-opacity': 1, 'z-index': 10 } },
  { selector: '.dimmed', style: { opacity: 0.22 } },
  {
    selector: 'node.highlighted',
    style: { 'border-color': ACCENT, 'border-width': 5, 'background-color': ACCENT_SOFT },
  },
  { selector: '.silent.highlighted', style: { 'background-color': ACCENT } },
  {
    selector: 'edge.highlighted',
    style: { 'line-color': ACCENT, 'target-arrow-color': ACCENT },
  },
  {
    selector: 'node.problem',
    style: {
      'border-color': PROBLEM,
      'border-width': 5,
      'border-style': 'dashed',
      'border-dash-pattern': [14, 8],
    },
  },
  {
    selector: 'edge.problem',
    style: {
      'line-color': PROBLEM,
      'target-arrow-color': PROBLEM,
      'line-style': 'dashed',
      'line-dash-pattern': [10, 6],
    },
  },
  { selector: 'node:selected', style: { 'border-color': ACCENT, 'border-width': 6 } },
] as unknown as Extract<StylesheetJson, unknown[]>

/** Id elemen yang diberi garis putus-putus oranye. */
export function structuralIds(warnings: MinerWarning[]): Set<string> {
  const structural = warnings.filter((warning) => warning.kind === 'structural')
  return new Set(
    structural.flatMap(({ related }) => [
      ...related.places,
      ...related.transitions,
      ...related.arcs,
    ]),
  )
}

/** `offset` adalah jarak label dari titik tengah arc-nya. */
export function hideCollidingLabels(cy: Core, offset = { x: 0, y: EDGE_LABEL.offsetY }) {
  const labelled = cy
    .edges('[label != ""]')
    .sort((a, b) => b.data('width') - a.data('width'))
    .toArray() as EdgeSingular[]
  const nodes = cy.nodes().map((node) => node.boundingBox({ includeLabels: false }))
  const hidden = collidingLabels(labelled.map((edge) => labelBox(edge, offset)), nodes)
  labelled.forEach((edge, index) => edge.toggleClass('label-hidden', hidden.has(index)))
}

/** Perkiraan kotak teks label. */
function labelBox(edge: EdgeSingular, offset: { x: number; y: number }): Box {
  const middle = edge.midpoint()
  const x = middle.x + offset.x
  const halfWidth = (edge.data('label').length * EDGE_LABEL.fontSize * 0.55) / 2
  const centerY = middle.y + offset.y
  return {
    x1: x - halfWidth,
    x2: x + halfWidth,
    y1: centerY - EDGE_LABEL.height / 2,
    y2: centerY + EDGE_LABEL.height / 2,
  }
}
