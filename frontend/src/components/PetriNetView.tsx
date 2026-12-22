import type { Core } from 'cytoscape'
import { Download, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Highlight, MinerWarning, PetriNet } from '../api/types'
import { TokenOverlay } from '../features/replay/TokenOverlay'
import type { Timeline } from '../features/replay/timeline'
import { downloadBlob } from '../lib/download'
import { formatInteger } from '../lib/format'
import { readToken, useTheme } from '../lib/theme'
import { createGraph, fit, fitOnResize, layOut, ZoomButtons } from './graphView'
import { PetriNetLegend } from './PetriNetLegend'
import { recolorFrequencies, toElements } from './petriNetElements'
import { graphStyle, hideCollidingLabels, structuralIds, themePalette } from './petriNetStyle'
import { Button } from './ui/button'
import { EmptyState } from './ui/empty-state'

interface Props {
  net: PetriNet
  /** Elemen yang ditonjolkan; sisanya diredupkan. Kosong berarti tampil normal. */
  highlight?: Highlight
  /** Elemen pada peringatan struktural digambar dengan garis putus-putus oranye. */
  warnings: MinerWarning[]
  /** Warna sorotan mengikuti metode. */
  method?: 'alpha' | 'heuristic'
  /** Nama file PNG, tanpa ekstensi. */
  exportName: string
  /** Simulasi token yang sedang berjalan; null bila tidak ada. */
  replay?: ReplayView | null
}

export interface ReplayView {
  timeline: Timeline
  time: { current: number }
  /** Transition yang sedang menyala hijau. */
  glow: string | null
  reducedMotion: boolean
}

export function PetriNetView({ net, method, highlight, warnings, exportName, replay }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { theme } = useTheme()
  // Tema dan metode yang sedang dipakai gaya Cytoscape.
  const styledFor = useRef(`${theme} ${method}`)

  useEffect(() => {
    const cy = createGraph(containerRef.current!, graphStyle(themePalette(method)))
    cyRef.current = cy
    cy.on('tap', (event) => {
      const isTransition = event.target !== cy && event.target.is('.transition')
      setSelectedId(isTransition ? event.target.id() : null)
    })
    cy.on('mouseover', '.place, edge', (event) => event.target.addClass('hovered'))
    cy.on('mouseout', '.place, edge', (event) => event.target.removeClass('hovered'))
    const stopFitting = fitOnResize(cy)
    // Label digambar di kanvas; gambar ulang setelah font Inter selesai dimuat.
    document.fonts.ready.then(() => cyRef.current?.style().update())
    return () => {
      stopFitting()
      cy.destroy()
      cyRef.current = null
    }
  }, [])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.elements().remove()
    cy.add(toElements(net, readToken('muted')))
    layOut(cy)
    hideCollidingLabels(cy)
    fit(cy)
  }, [net])

  // Warna mengikuti tema dan metode. Gaya baru menghapus lengkungan arc dari
  // dagre, jadi layout dihitung lagi (hasilnya sama) tanpa mengubah zoom.
  useEffect(() => {
    const cy = cyRef.current
    const key = `${theme} ${method}`
    if (!cy || styledFor.current === key) return
    styledFor.current = key
    cy.style(graphStyle(themePalette(method)))
    recolorFrequencies(cy.nodes().toArray(), readToken('muted'))
    if (cy.elements().nonempty()) {
      layOut(cy)
      hideCollidingLabels(cy)
    }
  }, [theme, method])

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
    const ids = structuralIds(warnings)
    cyRef.current?.batch(() => {
      cyRef.current!.elements().forEach((element) => {
        element.toggleClass('problem', ids.has(element.id()))
      })
    })
  }, [net, warnings])

  const active = Boolean(replay)
  const glow = replay?.glow ?? null
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.batch(() => {
      cy.nodes('.source').toggleClass('replay-active', active)
      cy.nodes().forEach((node) => {
        node.toggleClass('replay-ready', node.id() === glow)
      })
    })
  }, [net, active, glow])

  const getGraph = useCallback(() => cyRef.current, [])

  function downloadPng() {
    const blob = cyRef.current?.png({ full: true, scale: 2, bg: readToken('surface'), output: 'blob' })
    if (blob) downloadBlob(blob, `${exportName}.png`)
  }

  const silentCount = net.transitions.filter((t) => t.silent).length
  const visibleCount = net.transitions.length - silentCount
  const size =
    `${formatInteger(net.places.length)} place, ${formatInteger(visibleCount)} transition, ` +
    (silentCount ? `${formatInteger(silentCount)} τ, ` : '') +
    `${formatInteger(net.arcs.length)} arc`

  return (
    <div className="card canvas-dots relative h-full overflow-hidden">
      <div
        ref={containerRef}
        role="img"
        aria-label={`Petri net: ${size}`}
        data-testid="petri-net"
        className="h-full w-full"
      />
      {replay && (
        <TokenOverlay
          getGraph={getGraph}
          timeline={replay.timeline}
          time={replay.time}
          reducedMotion={replay.reducedMotion}
        />
      )}
      {net.places.length === 0 && (
        <div className="absolute inset-0 grid place-items-center">
          <EmptyState
            title="Petri net tidak dibentuk"
            description="Algoritma berhenti sebelum model selesai. Penyebabnya dijelaskan di panel peringatan di atas."
            action={
              <Button size="sm" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
                Lihat peringatan
              </Button>
            }
          />
        </div>
      )}
      <p className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-surface/90 px-2 py-0.5 text-sm text-muted tabular-nums">
        {size}
      </p>
      <div className="absolute top-3 left-3 flex gap-1.5">
        <ZoomButtons graph={cyRef} />
        <Button size="sm" onClick={downloadPng}>
          <Download aria-hidden />
          Unduh PNG
        </Button>
      </div>
      <PetriNetLegend net={net} warnings={warnings} />
      <TransitionDetail net={net} transitionId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  )
}

function idsOf({ places, transitions, arcs }: Highlight): string[] {
  return [...places, ...transitions, ...arcs]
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
      className="card absolute top-3 right-3 w-72 p-4 shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="leading-snug font-semibold">{transition.label}</h3>
        <button
          onClick={onClose}
          aria-label="Tutup detail"
          className="-m-1 rounded-md p-1 text-muted hover:bg-subtle hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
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
