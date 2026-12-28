/** Gaya Cytoscape yang dipakai bersama oleh tampilan layar dan gambar PDF. */
import cytoscape, { type Core, type EdgeSingular, type StylesheetJson } from 'cytoscape'
import dagre from 'cytoscape-dagre'
import type { MinerWarning } from '../api/types'
import { readToken } from '../lib/theme'
import { tokenImage } from './petriNetElements'
import { collidingLabels, type Box } from './petriNetLayout'

cytoscape.use(dagre)

/** Warna graf. Kanvas tidak mengerti CSS variable, jadi nilainya dibaca dari token. */
export interface GraphPalette {
  ink: string
  muted: string
  surface: string
  edge: string
  accent: string
  accentSoft: string
  problem: string
  /** Transition yang siap jalan saat simulasi token. */
  ready: string
  readySoft: string
}

/** Palet tetap untuk gambar PDF dan PNG: selalu terang, apa pun tema layarnya. */
export const LIGHT_PALETTE: GraphPalette = {
  ink: '#0f172a',
  muted: '#475569',
  surface: '#ffffff',
  edge: '#475569',
  accent: '#4f46e5',
  accentSoft: '#eef2ff',
  problem: '#ea580c',
  ready: '#059669',
  readySoft: '#ecfdf5',
}

export const INK = LIGHT_PALETTE.ink
export const FONT = 'Inter, Segoe UI, sans-serif'
export const EDGE_LABEL = { fontSize: 20, height: 26, offsetY: -22 }

/** Palet dari tema yang sedang aktif. Sorotan memakai warna metodenya. */
export function themePalette(method?: 'alpha' | 'heuristic'): GraphPalette {
  return {
    ink: readToken('ink'),
    muted: readToken('muted'),
    surface: readToken('surface'),
    edge: readToken('muted'),
    accent: readToken(method ?? 'accent'),
    accentSoft: readToken(method ? `${method}-soft` : 'accent-soft'),
    problem: readToken('problem'),
    ready: readToken('success'),
    readySoft: readToken('success-soft'),
  }
}

export function graphStyle(p: GraphPalette) {
  return [
    {
      selector: 'node',
      style: {
        'font-family': FONT,
        color: p.ink,
        'border-color': p.ink,
        'border-width': 2,
        'background-color': p.surface,
      },
    },
    {
      selector: '.place',
      style: {
        shape: 'ellipse',
        width: 48,
        height: 48,
        // Garis place lebih tegas daripada kotak transition.
        'border-width': 3,
        'font-size': 19,
        'text-valign': 'bottom',
        'text-margin-y': 6,
        'text-outline-color': p.surface,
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
      style: { 'background-image': tokenImage(p.ink), 'background-fit': 'contain' },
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
        shape: 'round-rectangle',
        'corner-radius': 16,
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
        'background-clip': 'none',
      },
    },
    {
      selector: '.silent',
      style: {
        shape: 'round-rectangle',
        'corner-radius': 3,
        width: 12,
        height: 56,
        'background-color': p.ink,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 'data(width)',
        'line-color': p.edge,
        'target-arrow-color': p.edge,
        'target-arrow-shape': 'triangle',
        'arrow-scale': 1,
        'curve-style': 'bezier',
        label: 'data(label)',
        color: p.ink,
        'font-family': FONT,
        'font-size': EDGE_LABEL.fontSize,
        'font-weight': 600,
        // Garis tepi selatar latar, supaya label tidak memotong panah.
        'text-outline-color': p.surface,
        'text-outline-width': 3,
        'text-margin-y': EDGE_LABEL.offsetY,
      },
    },
    { selector: '.label-hidden', style: { 'text-opacity': 0 } },
    { selector: '.hovered', style: { 'text-opacity': 1, 'z-index': 10 } },
    { selector: '.dimmed', style: { opacity: 0.22 } },
    {
      selector: 'node.highlighted',
      style: { 'border-color': p.accent, 'border-width': 5, 'background-color': p.accentSoft },
    },
    { selector: '.silent.highlighted', style: { 'background-color': p.accent } },
    {
      selector: 'edge.highlighted',
      style: { 'line-color': p.accent, 'target-arrow-color': p.accent },
    },
    // Model tumbuh: elemen yang baru muncul pada langkah ini berpendar warna aksen
    // sebentar. Pendaran, bukan garis tepi, supaya tidak tertukar dengan sorotan.
    {
      selector: '.reveal-new',
      style: { 'underlay-color': p.accent, 'underlay-opacity': 0.28, 'underlay-padding': 12 },
    },
    {
      selector: 'node.reveal-new',
      style: { 'underlay-shape': 'round-rectangle', 'underlay-corner-radius': 22 },
    },
    { selector: '.place.reveal-new', style: { 'underlay-shape': 'ellipse' } },
    { selector: 'edge.reveal-new', style: { 'underlay-padding': 5 } },
    // Arc dependency graph (Heuristic, sebelum konversi): langsung antar aktivitas.
    {
      selector: 'edge.dependency',
      style: { 'curve-style': 'bezier', 'control-point-step-size': 60, 'loop-direction': '0deg' },
    },
    // τ yang dihapus saat penyederhanaan, memudar di place hasil gabungannya.
    {
      selector: '.ghost',
      style: {
        shape: 'round-rectangle',
        'corner-radius': 3,
        width: 12,
        height: 56,
        'background-color': p.accentSoft,
        'border-color': p.accent,
        'border-width': 2,
        'border-style': 'dashed',
        label: 'data(label)',
        color: p.muted,
        'font-family': FONT,
        'font-size': 16,
        'text-valign': 'top',
        'text-margin-y': -6,
        'text-outline-color': p.surface,
        'text-outline-width': 3,
        events: 'no',
      },
    },
    {
      selector: 'node.problem',
      style: {
        'border-color': p.problem,
        'border-width': 5,
        'border-style': 'dashed',
        'border-dash-pattern': [14, 8],
      },
    },
    {
      selector: 'edge.problem',
      style: {
        'line-color': p.problem,
        'target-arrow-color': p.problem,
        'line-style': 'dashed',
        'line-dash-pattern': [10, 6],
      },
    },
    { selector: 'node:selected', style: { 'border-color': p.accent, 'border-width': 6 } },
    // Simulasi token: transition yang siap jalan menyala hijau, dan token awal
    // bawaan disembunyikan karena tokennya digambar oleh animasi.
    {
      selector: 'node.replay-ready',
      style: { 'border-color': p.ready, 'border-width': 6, 'background-color': p.readySoft },
    },
    { selector: '.silent.replay-ready', style: { 'background-color': p.ready } },
    { selector: '.source.replay-active', style: { 'background-image-opacity': 0 } },
    // Belum terbentuk pada langkah ini. Posisinya tetap dihitung dari model lengkap.
    { selector: '.reveal-hidden', style: { visibility: 'hidden', events: 'no' } },
  ] as unknown as Extract<StylesheetJson, unknown[]>
}

/** Gaya terang, untuk gambar PDF. */
export const STYLE = graphStyle(LIGHT_PALETTE)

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
