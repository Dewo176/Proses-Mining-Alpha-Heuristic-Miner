/** Bagian tampilan graf yang sama untuk petri net dan graf proses. */
import cytoscape, { type Core, type StylesheetJson } from 'cytoscape'
import type { RefObject } from 'react'
import { layoutSpacing } from './petriNetLayout'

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

/** Layout dagre didaftarkan di petriNetStyle.ts. */
export function layOut(cy: Core, options: object = layoutSpacing(cy.elements().length)) {
  cy.layout({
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
export function fitOnResize(cy: Core): () => void {
  const observer = new ResizeObserver(() => {
    cy.resize()
    fit(cy)
  })
  observer.observe(cy.container()!)
  return () => observer.disconnect()
}

export function fit(cy: Core) {
  if (cy.elements().empty()) return
  const box = cy.elements().boundingBox()
  const width = cy.width() - 2 * FIT_MARGIN.x
  const height = cy.height() - FIT_MARGIN.top - FIT_MARGIN.bottom
  const zoom = Math.max(cy.minZoom(), Math.min(width / box.w, height / box.h, MAX_FIT_ZOOM))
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

export function ZoomButtons({ graph }: { graph: RefObject<Core | null> }) {
  return (
    <>
      <button className="btn" onClick={() => zoomBy(graph.current, 1.25)} aria-label="Perbesar">
        +
      </button>
      <button className="btn" onClick={() => zoomBy(graph.current, 0.8)} aria-label="Perkecil">
        −
      </button>
      <button className="btn" onClick={() => graph.current && fit(graph.current)}>
        Pas layar
      </button>
    </>
  )
}
