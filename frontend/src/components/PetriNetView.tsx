import cytoscape, { type Core, type StylesheetJson } from 'cytoscape'
import dagre from 'cytoscape-dagre'
import { useEffect, useRef, useState } from 'react'
import type { Highlight, PetriNet } from '../api/types'
import { formatInteger } from '../lib/format'
import { TOKEN_IMAGE, toElements } from './petriNetElements'

cytoscape.use(dagre)

const INK = '#0f172a'
const ACCENT = '#1d4ed8'
const ACCENT_SOFT = '#dbeafe'
const MAX_FIT_ZOOM = 1.25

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
      label: 'data(label)',
      'font-size': 19,
      'text-valign': 'bottom',
      'text-margin-y': 6,
    },
  },
  {
    selector: '.source',
    style: { 'background-image': TOKEN_IMAGE, 'background-fit': 'contain' },
  },
  { selector: '.sink', style: { 'border-width': 7 } },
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
      'font-size': 20,
      'font-weight': 600,
      // Garis tepi putih, bukan latar, supaya label tidak memotong panah.
      'text-outline-color': '#ffffff',
      'text-outline-width': 3,
      'text-margin-y': -22,
    },
  },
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
  { selector: 'node:selected', style: { 'border-color': ACCENT, 'border-width': 6 } },
] as unknown as StylesheetJson

interface Props {
  net: PetriNet
  /** Elemen yang ditonjolkan; sisanya diredupkan. Kosong berarti tampil normal. */
  highlight?: Highlight
  /** Nama file PNG, tanpa ekstensi. */
  exportName: string
}

export function PetriNetView({ net, highlight, exportName }: Props) {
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
      nodeSep: 44,
      rankSep: 64,
      fit: false,
      animate: false,
    } as cytoscape.LayoutOptions).run()
    fit(cy)
  }, [net])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const ids = new Set([
      ...(highlight?.places ?? []),
      ...(highlight?.transitions ?? []),
      ...(highlight?.arcs ?? []),
    ])
    cy.batch(() => {
      cy.elements().forEach((element) => {
        element.toggleClass('highlighted', ids.has(element.id()))
        element.toggleClass('dimmed', ids.size > 0 && !ids.has(element.id()))
      })
    })
  }, [net, highlight])

  function zoomBy(factor: number) {
    const cy = cyRef.current
    cy?.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    })
  }

  function downloadPng() {
    const blob = cyRef.current?.png({ full: true, scale: 2, bg: '#ffffff', output: 'blob' })
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${exportName}.png`
    link.click()
    URL.revokeObjectURL(url)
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
      <TransitionDetail net={net} transitionId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  )
}

function fit(cy: Core) {
  cy.fit(undefined, 36)
  if (cy.zoom() > MAX_FIT_ZOOM) {
    cy.zoom(MAX_FIT_ZOOM)
    cy.center()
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
