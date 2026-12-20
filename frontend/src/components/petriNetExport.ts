import cytoscape, { type Core, type StylesheetJson } from 'cytoscape'
import type { MinerWarning, PetriNet } from '../api/types'
import { formatInteger } from '../lib/format'
import { toElements } from './petriNetElements'
import { exportScale, pdfScale } from './petriNetLayout'
import { EDGE_LABEL, hideCollidingLabels, INK, STYLE, structuralIds } from './petriNetStyle'

type Direction = 'LR' | 'TB'

interface DirectionSpec {
  /** Ukuran kotak mengikuti arah: ramping bila mendatar, pendek bila menurun. */
  transition: { width: number; height: number }
  spacing: { nodeSep: number; rankSep: number; edgeSep: number }
  edgeLabelOffset: { x: number; y: number }
  style: { selector: string; style: Record<string, unknown> }[]
}

const DIRECTIONS: Record<Direction, DirectionSpec> = {
  LR: {
    transition: { width: 168, height: 172 },
    spacing: { nodeSep: 40, rankSep: 60, edgeSep: 30 },
    edgeLabelOffset: { x: 0, y: EDGE_LABEL.offsetY },
    style: [],
  },
  TB: {
    transition: { width: 264, height: 112 },
    spacing: { nodeSep: 80, rankSep: 38, edgeSep: 40 },
    edgeLabelOffset: { x: 42, y: 0 },
    style: [
      { selector: '.silent', style: { width: 56, height: 12 } },
      {
        // Di bawah place ada arc, jadi namanya ditulis di kanan.
        selector: '.place',
        style: {
          'text-halign': 'right',
          'text-valign': 'center',
          'text-margin-x': 6,
          'text-margin-y': 0,
        },
      },
      {
        // Arc ke sink bisa datang dari samping, tetapi tidak pernah dari bawah.
        selector: '.sink',
        style: {
          'text-halign': 'center',
          'text-valign': 'bottom',
          'text-margin-x': 0,
          'text-margin-y': 4,
        },
      },
    ],
  },
}

/**
 * PNG base64 untuk laporan PDF, atau null bila petri net kosong.
 *
 * Digambar di Cytoscape tersendiri yang tidak pernah tampil, jadi layout,
 * sorotan, dan zoom di layar tidak tersentuh. Dari dua arah layout dipilih yang
 * teksnya paling besar saat dimuat ke halaman A4.
 */
export function renderForPdf(net: PetriNet, warnings: MinerWarning[]): string | null {
  if (net.places.length === 0) return null
  const candidates = (Object.keys(DIRECTIONS) as Direction[]).map((direction) =>
    layOut(net, warnings, direction),
  )
  try {
    const sizes = candidates.map((cy) => cy.elements().boundingBox())
    const scales = sizes.map(({ w, h }) => pdfScale(w, h))
    const best = scales.indexOf(Math.max(...scales))
    const { w, h } = sizes[best]
    return candidates[best].png({
      full: true,
      scale: exportScale(w, h),
      bg: 'white',
      output: 'base64',
    })
  } finally {
    candidates.forEach((cy) => cy.destroy())
  }
}

function layOut(net: PetriNet, warnings: MinerWarning[], direction: Direction): Core {
  const { transition, spacing, edgeLabelOffset, style } = DIRECTIONS[direction]
  const cy = cytoscape({
    container: document.createElement('div'),
    elements: toElements(net),
    // Layout bawaan (grid) gagal di wadah tanpa ukuran; dagre dijalankan di bawah.
    layout: { name: 'preset' },
    style: [
      ...STYLE,
      // Di kertas tidak ada mouse untuk memunculkan nama place.
      { selector: '.place', style: { label: 'data(label)' } },
      {
        // Frekuensi menjadi bagian label, bukan gambar latar: ukurannya sama
        // dengan nama, dan tidak perlu menunggu gambar selesai dimuat.
        selector: '.transition',
        style: {
          ...transition,
          'text-max-width': `${transition.width - 10}px`,
          'text-margin-y': 0,
          'background-image': 'none',
        },
      },
      {
        selector: '.source',
        style: {
          'background-image': 'none',
          'background-fill': 'radial-gradient',
          'background-gradient-stop-colors': `${INK} ${INK} #ffffff #ffffff`,
          'background-gradient-stop-positions': '0% 18% 20% 100%',
        },
      },
      {
        selector: 'edge',
        style: { 'text-margin-x': edgeLabelOffset.x, 'text-margin-y': edgeLabelOffset.y },
      },
      ...style,
    ] as unknown as StylesheetJson,
  })
  for (const { id, frequency, silent } of net.transitions) {
    const node = cy.getElementById(id)
    if (!silent) node.data('label', `${node.data('label')}\n${formatInteger(frequency)}×`)
  }
  const problems = structuralIds(warnings)
  cy.elements()
    .filter((element) => problems.has(element.id()))
    .addClass('problem')
  cy.layout({
    name: 'dagre',
    rankDir: direction,
    ...spacing,
    useDagreEdgeControlPoints: true,
    automaticDagreEdgeStyle: true,
    fit: false,
    animate: false,
  } as cytoscape.LayoutOptions).run()
  hideCollidingLabels(cy, edgeLabelOffset)
  return cy
}
