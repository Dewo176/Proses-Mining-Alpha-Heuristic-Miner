import cytoscape, { type Core, type EdgeSingular, type StylesheetJson } from 'cytoscape'
import dagre from 'cytoscape-dagre'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { Highlight, MinerWarning, PetriNet } from '../api/types'
import { downloadBlob } from '../lib/download'
import { formatInteger } from '../lib/format'
import { PetriNetLegend } from './PetriNetLegend'
import { TOKEN_IMAGE, toElements } from './petriNetElements'
import { collidingLabels, exportScale, layoutSpacing, type Box } from './petriNetLayout'

cytoscape.use(dagre)

const INK = '#0f172a'
const ACCENT = '#1d4ed8'
const ACCENT_SOFT = '#dbeafe'
const PROBLEM = '#ea580c'
const MAX_FIT_ZOOM = 1.25
/** Ruang untuk tombol di atas dan legenda di bawah. */
const FIT_MARGIN = { x: 28, top: 52, bottom: 40 }
const EDGE_LABEL = { fontSize: 20, height: 26, offsetY: -22 }

const STYLE = [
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
    // Label place lain hanya tampil bila disorot, ditunjuk mouse, atau diekspor.
    selector: '.source, .sink, .place.highlighted, .place.hovered, .place.exported',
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
] as unknown as StylesheetJson

export interface PetriNetHandle {
  /** PNG base64 seluruh petri net tanpa sorotan, atau null bila kosong. */
  capture: () => string | null
}

interface Props {
  ref?: Ref<PetriNetHandle>
  net: PetriNet
  /** Elemen yang ditonjolkan; sisanya diredupkan. Kosong berarti tampil normal. */
  highlight?: Highlight
  /** Elemen pada peringatan struktural digambar dengan garis putus-putus oranye. */
  warnings: MinerWarning[]
  /** Nama file PNG, tanpa ekstensi. */
  exportName: string
}

export function PetriNetView({ ref, net, highlight, warnings, exportName }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    const cy = cytoscape({
      container: containerRef.current,
      style: STYLE,
      minZoom: 0.1,
      maxZoom: 4,
      // Roda mouse dipakai untuk menggulir halaman; zoom lewat tombol.
      userZoomingEnabled: false,
      boxSelectionEnabled: false,
    })
    cyRef.current = cy
    cy.on('tap', (event) => {
      const isTransition = event.target !== cy && event.target.is('.transition')
      setSelectedId(isTransition ? event.target.id() : null)
    })
    cy.on('mouseover', '.place, edge', (event) => event.target.addClass('hovered'))
    cy.on('mouseout', '.place, edge', (event) => event.target.removeClass('hovered'))
    const observer = new ResizeObserver(() => {
      cy.resize()
      fit(cy)
    })
    observer.observe(containerRef.current!)
    return () => {
      observer.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.elements().remove()
    cy.add(toElements(net))
    cy.layout({
      name: 'dagre',
      rankDir: 'LR',
      ...layoutSpacing(cy.elements().length),
      // Arc panjang mengikuti jalur dagre, jadi tidak melintasi node lain.
      useDagreEdgeControlPoints: true,
      automaticDagreEdgeStyle: true,
      fit: false,
      animate: false,
    } as cytoscape.LayoutOptions).run()
    hideCollidingLabels(cy)
    fit(cy)
  }, [net])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const ids = new Set(highlight ? idsOf(highlight) : [])
    cy.batch(() => {
      cy.elements().forEach((element) => {
        element.toggleClass('highlighted', ids.has(element.id()))
        element.toggleClass('dimmed', ids.size > 0 && !ids.has(element.id()))
      })
    })
  }, [net, highlight])

  useEffect(() => {
    const structural = warnings.filter((warning) => warning.kind === 'structural')
    const ids = new Set(structural.flatMap((warning) => idsOf(warning.related)))
    cyRef.current?.batch(() => {
      cyRef.current!.elements().forEach((element) => {
        element.toggleClass('problem', ids.has(element.id()))
      })
    })
  }, [net, warnings])

  useImperativeHandle(ref, () => ({ capture: () => captureForPdf(cyRef.current) }), [])

  function zoomBy(factor: number) {
    const cy = cyRef.current
    cy?.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    })
  }

  function downloadPng() {
    const blob = cyRef.current?.png({ full: true, scale: 2, bg: '#ffffff', output: 'blob' })
    if (blob) downloadBlob(blob, `${exportName}.png`)
  }

  const silentCount = net.transitions.filter((t) => t.silent).length
  const visibleCount = net.transitions.length - silentCount
  const size =
    `${formatInteger(net.places.length)} place, ${formatInteger(visibleCount)} transition, ` +
    (silentCount ? `${formatInteger(silentCount)} τ, ` : '') +
    `${formatInteger(net.arcs.length)} arc`

  return (
    <div className="card relative h-full overflow-hidden">
      <div
        ref={containerRef}
        role="img"
        aria-label={`Petri net: ${size}`}
        data-testid="petri-net"
        className="h-full w-full"
      />
      {net.places.length === 0 && (
        <p className="absolute inset-0 grid place-items-center text-muted">
          Petri net tidak dibentuk. Lihat peringatan di atas.
        </p>
      )}
      <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-white/90 px-1.5 text-sm text-muted">
        {size}
      </p>
      <div className="absolute top-2 left-2 flex gap-1.5 text-sm">
        <button className="btn" onClick={() => zoomBy(1.25)} aria-label="Perbesar">
          +
        </button>
        <button className="btn" onClick={() => zoomBy(0.8)} aria-label="Perkecil">
          −
        </button>
        <button className="btn" onClick={() => cyRef.current && fit(cyRef.current)}>
          Pas layar
        </button>
        <button className="btn" onClick={downloadPng}>
          Unduh PNG
        </button>
      </div>
      <PetriNetLegend />
      <TransitionDetail net={net} transitionId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  )
}

function idsOf({ places, transitions, arcs }: Highlight): string[] {
  return [...places, ...transitions, ...arcs]
}

function fit(cy: Core) {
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

/**
 * Sorotan dilepas hanya selama gambar dibuat. Semuanya berjalan dalam satu
 * giliran JavaScript, jadi layar tidak berkedip. `full` menggambar seluruh graf
 * tanpa bergantung pada zoom, jadi posisi yang sedang dilihat tidak diubah.
 */
function captureForPdf(cy: Core | null): string | null {
  if (!cy || cy.elements().empty()) return null
  const marks = ['highlighted', 'dimmed', 'hovered'].map(
    (name) => [name, cy.$(`.${name}`)] as const,
  )
  const selected = cy.$(':selected')
  cy.batch(() => {
    marks.forEach(([name, elements]) => elements.removeClass(name))
    selected.unselect()
    // Di PDF tidak ada mouse untuk memunculkan nama place.
    cy.$('.place').addClass('exported')
  })
  try {
    const { w, h } = cy.elements().boundingBox()
    return cy.png({ full: true, scale: exportScale(w, h), bg: 'white', output: 'base64' })
  } finally {
    cy.batch(() => {
      cy.$('.place').removeClass('exported')
      selected.select()
      marks.forEach(([name, elements]) => elements.addClass(name))
    })
  }
}

function hideCollidingLabels(cy: Core) {
  const labelled = cy
    .edges('[label != ""]')
    .sort((a, b) => b.data('width') - a.data('width'))
    .toArray() as EdgeSingular[]
  const nodes = cy.nodes().map((node) => node.boundingBox({ includeLabels: false }))
  const hidden = collidingLabels(labelled.map(labelBox), nodes)
  labelled.forEach((edge, index) => edge.toggleClass('label-hidden', hidden.has(index)))
}

/** Perkiraan kotak teks label di tengah arc. */
function labelBox(edge: EdgeSingular): Box {
  const { x, y } = edge.midpoint()
  const halfWidth = (edge.data('label').length * EDGE_LABEL.fontSize * 0.55) / 2
  const centerY = y + EDGE_LABEL.offsetY
  return {
    x1: x - halfWidth,
    x2: x + halfWidth,
    y1: centerY - EDGE_LABEL.height / 2,
    y2: centerY + EDGE_LABEL.height / 2,
  }
}

interface DetailProps {
  net: PetriNet
  transitionId: string | null
  onClose: () => void
}

function TransitionDetail({ net, transitionId, onClose }: DetailProps) {
  const transition = net.transitions.find((t) => t.id === transitionId)
  if (!transition) return null
  const labels = new Map(net.places.map((place) => [place.id, place.label]))
  const inputs = net.arcs.filter((a) => a.target === transition.id).map((a) => labels.get(a.source))
  const outputs = net.arcs.filter((a) => a.source === transition.id).map((a) => labels.get(a.target))
  const rows = [
    ['Alias', transition.alias],
    ['Frekuensi', `${formatInteger(transition.frequency)} event`],
    ['Place input', inputs.join(', ') || 'tidak ada'],
    ['Place output', outputs.join(', ') || 'tidak ada'],
  ]
  return (
    <aside
      aria-label="Detail transition"
      className="card absolute top-2 right-2 w-72 p-3 shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg leading-snug font-bold">{transition.label}</h3>
        <button onClick={onClose} aria-label="Tutup detail" className="px-1.5 text-xl leading-none">
          ×
        </button>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted">{term}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}
