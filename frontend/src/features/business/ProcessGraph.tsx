import type { Core, EdgeSingular } from 'cytoscape'
import { useEffect, useRef, useState } from 'react'
import type { Waiting } from '../../api/types'
import { createGraph, fit, fitOnResize, layOut, ZoomButtons } from '../../components/graphView'
import { hideCollidingLabels, STYLE } from '../../components/petriNetStyle'
import { formatInteger } from '../../lib/format'
import { heatColor, processElements, transitionId } from './processElements'

const PROCESS_STYLE = [
  ...STYLE,
  { selector: '.transition', style: { shape: 'round-rectangle', height: 140 } },
  {
    selector: 'edge',
    style: { 'line-color': 'data(color)', 'target-arrow-color': 'data(color)' },
  },
  {
    // Bottleneck juga dibedakan dengan tebal dan ukuran teks, tidak hanya warna.
    selector: 'edge.bottleneck',
    style: { width: 12, 'font-size': 26, 'font-weight': 800, 'text-margin-y': -28 },
  },
] as unknown as typeof STYLE

const LAYOUT = {
  // Tanpa place di antaranya, jarak antarkotak harus memuat label arc.
  nodeSep: 50,
  rankSep: 170,
  edgeSep: 40,
  // Arc yang sering menentukan urutan kotak; arc jarang boleh berbalik arah.
  acyclicer: 'greedy',
  edgeWeight: (edge: EdgeSingular) => edge.data('count'),
}

interface Props {
  waiting: Waiting
  showRare: boolean
}

export function ProcessGraph({ waiting, showRare }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  useEffect(() => {
    const cy = createGraph(containerRef.current!, PROCESS_STYLE)
    cyRef.current = cy
    cy.on('mouseover', 'edge', ({ target }) => {
      target.addClass('hovered')
      setHoveredId(target.id())
    })
    cy.on('mouseout', 'edge', ({ target }) => {
      target.removeClass('hovered')
      setHoveredId(null)
    })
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
    const shown = waiting.transitions.filter((t) => showRare || t.frequent)
    cy.elements().remove()
    cy.add(processElements(waiting, shown))
    layOut(cy, LAYOUT)
    hideCollidingLabels(cy)
    fit(cy)
  }, [waiting, showRare])

  const hovered = waiting.transitions.find((t) => transitionId(t) === hoveredId)
  // Urut dari median terlama.
  const frequent = waiting.transitions.filter((t) => t.frequent)
  const slowest = frequent[0]
  const fastest = frequent[frequent.length - 1]

  return (
    <div
      className={`relative overflow-hidden rounded-md border border-line ${showRare ? 'h-[30rem]' : 'h-72'}`}
    >
      <div
        ref={containerRef}
        role="img"
        aria-label="Graf proses dengan median waktu tunggu di setiap arc"
        data-testid="process-graph"
        className="h-full w-full"
      />
      <div className="absolute top-2 left-2 flex gap-1.5 text-sm">
        <ZoomButtons graph={cyRef} />
      </div>
      <div className="pointer-events-none absolute right-3 bottom-2 flex items-center gap-2 rounded bg-surface/90 px-1.5 text-sm">
        <span>Cepat ({fastest.median.text})</span>
        <span
          className="h-2 w-32 rounded-full"
          style={{
            background: `linear-gradient(to right, ${[0, 0.5, 1].map(heatColor).join(', ')})`,
          }}
        />
        <span>Lambat ({slowest.median.text})</span>
      </div>
      {hovered && (
        <div className="card pointer-events-none absolute top-2 right-2 px-3 py-2 text-sm shadow-lg">
          <p className="font-semibold">
            {hovered.source} → {hovered.target}
          </p>
          <p>{formatInteger(hovered.count)} kali</p>
          <p>
            Median {hovered.median.text}, P90 {hovered.p90.text}, rata-rata {hovered.mean.text}
          </p>
        </div>
      )}
    </div>
  )
}
