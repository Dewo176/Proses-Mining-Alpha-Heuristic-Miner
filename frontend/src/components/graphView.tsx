/** Bagian tampilan graf yang sama untuk petri net dan graf proses. */
import cytoscape, { type Core, type StylesheetJson } from 'cytoscape'
import { Maximize, Minus, Plus } from 'lucide-react'
import type { RefObject } from 'react'
import { Button } from './ui/button'
import { countCrossings, layoutSpacing } from './petriNetLayout'

const MAX_FIT_ZOOM = 1.25
/** Ruang untuk tombol di atas dan legenda di bawah. */
const FIT_MARGIN = { x: 28, top: 52, bottom: 40 }

export function createGraph(container: HTMLElement, style: StylesheetJson): Core {
  return cytoscape({
    container,
    style,
    minZoom: 0.1,
    maxZoom: 4,
    // Roda mouse dipakai untuk menggulir halaman; zoom lewat tombol.
    userZoomingEnabled: false,
    boxSelectionEnabled: false,
  })
}

const SMALL_GRAPH = 30

/**
 * Layout dagre didaftarkan di petriNetStyle.ts. Hasilnya bergantung pada urutan
 * node, jadi untuk graf kecil beberapa urutan dicoba dan dipilih yang arc-nya
 * paling sedikit bersilangan.
 */
export function layOut(cy: Core, options: object = layoutSpacing(cy.elements().length)) {
  runDagre(cy, options, 0)
  if (cy.elements().length > SMALL_GRAPH) return
  let best = { shift: 0, crossings: crossingsOf(cy) }
  for (let shift = 1; shift < cy.nodes().length && best.crossings > 0; shift++) {
    runDagre(cy, options, shift)
    const crossings = crossingsOf(cy)
    if (crossings < best.crossings) best = { shift, crossings }
  }
  runDagre(cy, options, best.shift)
}

function crossingsOf(cy: Core): number {
  return countCrossings(
    cy.edges().map((edge) => [edge.source().position(), edge.target().position()]),
  )
}

/** `shift` memindahkan sejumlah node pertama ke urutan belakang. */
function runDagre(cy: Core, options: object, shift: number) {
  const nodes = cy.nodes()
  const ordered = nodes.slice(shift).union(nodes.slice(0, shift)).union(cy.edges())
  ordered.layout({
    name: 'dagre',
    rankDir: 'LR',
    ...options,
    // Arc panjang mengikuti jalur dagre, jadi tidak melintasi node lain.
    useDagreEdgeControlPoints: true,
    automaticDagreEdgeStyle: true,
    fit: false,
    animate: false,
  } as cytoscape.LayoutOptions).run()
}

/** Mengembalikan fungsi untuk berhenti mengikuti ukuran container. */
export function fitOnResize(cy: Core, refit: () => void = () => fit(cy)): () => void {
  const observer = new ResizeObserver(() => {
    cy.resize()
    refit()
  })
  observer.observe(cy.container()!)
  return () => observer.disconnect()
}

/** Zoom terbesar yang membuat seluruh graf muat di canvas. */
export function fitZoom(cy: Core): number {
  const box = cy.elements().boundingBox()
  const width = cy.width() - 2 * FIT_MARGIN.x
  const height = cy.height() - FIT_MARGIN.top - FIT_MARGIN.bottom
  return Math.max(cy.minZoom(), Math.min(width / box.w, height / box.h, MAX_FIT_ZOOM))
}

/** Graf di tengah canvas; `zoom` diberikan bila harus sama dengan graf lain. */
export function fit(cy: Core, zoom = fitZoom(cy)) {
  if (cy.elements().empty()) return
  const box = cy.elements().boundingBox()
  const width = cy.width() - 2 * FIT_MARGIN.x
  const height = cy.height() - FIT_MARGIN.top - FIT_MARGIN.bottom
  cy.viewport({
    zoom,
    pan: {
      x: FIT_MARGIN.x + width / 2 - (zoom * (box.x1 + box.x2)) / 2,
      y: FIT_MARGIN.top + height / 2 - (zoom * (box.y1 + box.y2)) / 2,
    },
  })
}

function zoomBy(cy: Core | null, factor: number) {
  cy?.zoom({
    level: cy.zoom() * factor,
    renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
  })
}

/**
 * Beberapa graf dengan skala yang sama, supaya kotak dan panahnya bisa
 * dibandingkan langsung. Zoom hanya lewat tombol, jadi skalanya selalu sama.
 */
export class ZoomSync {
  private graphs = new Set<Core>()

  /** Mengembalikan fungsi untuk melepas graf. */
  add(cy: Core): () => void {
    this.graphs.add(cy)
    return () => this.graphs.delete(cy)
  }

  private live(): Core[] {
    return [...this.graphs].filter((cy) => !cy.destroyed() && cy.elements().nonempty())
  }

  /** Semua graf muat di canvas-nya masing-masing dengan zoom yang sama. */
  fit() {
    const graphs = this.live()
    if (!graphs.length) return
    const zoom = Math.min(...graphs.map(fitZoom))
    graphs.forEach((cy) => fit(cy, zoom))
  }

  zoomBy(factor: number) {
    const graphs = this.live()
    if (!graphs.length) return
    const level = graphs[0].zoom() * factor
    graphs.forEach((cy) =>
      cy.zoom({ level, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }),
    )
  }

  /** Zoom saat ini; sama untuk semua graf. */
  zoom(): number | null {
    return this.live()[0]?.zoom() ?? null
  }
}

/** Tombol zoom untuk beberapa graf sekaligus. */
export function SyncedZoomButtons({ sync }: { sync: ZoomSync }) {
  return (
    <>
      <Button size="sm" className="w-8 px-0" onClick={() => sync.zoomBy(1.25)} aria-label="Perbesar">
        <Plus aria-hidden />
      </Button>
      <Button size="sm" className="w-8 px-0" onClick={() => sync.zoomBy(0.8)} aria-label="Perkecil">
        <Minus aria-hidden />
      </Button>
      <Button size="sm" onClick={() => sync.fit()}>
        <Maximize aria-hidden />
        Pas layar
      </Button>
    </>
  )
}

export function ZoomButtons({ graph }: { graph: RefObject<Core | null> }) {
  return (
    <>
      <Button size="sm" className="w-8 px-0" onClick={() => zoomBy(graph.current, 1.25)} aria-label="Perbesar">
        <Plus aria-hidden />
      </Button>
      <Button size="sm" className="w-8 px-0" onClick={() => zoomBy(graph.current, 0.8)} aria-label="Perkecil">
        <Minus aria-hidden />
      </Button>
      <Button size="sm" onClick={() => graph.current && fit(graph.current)}>
        <Maximize aria-hidden />
        Pas layar
      </Button>
    </>
  )
}
