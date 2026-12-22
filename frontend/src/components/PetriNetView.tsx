import type { Core } from 'cytoscape'
import { useEffect, useRef, useState } from 'react'
import type { Highlight, MinerWarning, PetriNet } from '../api/types'
import { downloadBlob } from '../lib/download'
import { formatInteger } from '../lib/format'
import { createGraph, fit, fitOnResize, layOut, ZoomButtons } from './graphView'
import { PetriNetLegend } from './PetriNetLegend'
import { toElements } from './petriNetElements'
import { hideCollidingLabels, STYLE, structuralIds } from './petriNetStyle'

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
}

export function PetriNetView({ net, highlight, warnings, exportName }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    const cy = createGraph(containerRef.current!, STYLE)
    cyRef.current = cy
    cy.on('tap', (event) => {
      const isTransition = event.target !== cy && event.target.is('.transition')
      setSelectedId(isTransition ? event.target.id() : null)
    })
    cy.on('mouseover', '.place, edge', (event) => event.target.addClass('hovered'))
    cy.on('mouseout', '.place, edge', (event) => event.target.removeClass('hovered'))
    const stopFitting = fitOnResize(cy)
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
    cy.add(toElements(net))
    layOut(cy)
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
    const ids = structuralIds(warnings)
    cyRef.current?.batch(() => {
      cyRef.current!.elements().forEach((element) => {
        element.toggleClass('problem', ids.has(element.id()))
      })
    })
  }, [net, warnings])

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
      <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-surface/90 px-1.5 text-sm text-muted">
        {size}
      </p>
      <div className="absolute top-2 left-2 flex gap-1.5 text-sm">
        <ZoomButtons graph={cyRef} />
        <button className="btn" onClick={downloadPng}>
          Unduh PNG
        </button>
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
      className="card absolute top-2 right-2 w-72 p-3 shadow-lg"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg leading-snug font-semibold">{transition.label}</h3>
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
