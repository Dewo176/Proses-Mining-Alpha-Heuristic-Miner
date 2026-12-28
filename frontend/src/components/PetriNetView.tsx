import type { Collection, Core, ElementDefinition, SingularElementArgument } from 'cytoscape'
import { useReducedMotion } from 'framer-motion'
import { Download, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  DependencyArc,
  Highlight,
  MinerWarning,
  PetriNet,
  RemovedSilent,
  Reveal,
} from '../api/types'
import { TokenOverlay } from '../features/replay/TokenOverlay'
import type { Timeline } from '../features/replay/timeline'
import { downloadBlob } from '../lib/download'
import { formatDependency, formatInteger } from '../lib/format'
import { readToken, useTheme } from '../lib/theme'
import { useCommand } from '../features/presentation/commands'
import { createGraph, fit, fitOnResize, layOut, ZoomButtons, type ZoomSync } from './graphView'
import { PetriNetLegend } from './PetriNetLegend'
import { recolorFrequencies, toElements } from './petriNetElements'
import {
  appearedIds,
  dependencyHighlight,
  ghostOffsets,
  isShown,
  netIds,
  shownIds,
  type Shown,
} from './petriNetReveal'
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
  /** Bagian model yang sudah terbentuk pada langkah aktif; null berarti model lengkap. */
  reveal?: Reveal | null
  /** Mematikan efek model tumbuh, dari tombol di kanvas kosong. */
  onShowFull?: () => void
  /** Zoom yang sama dengan graf lain; tombol zoom-nya ada di luar kanvas. */
  sync?: ZoomSync
}

/** Lama animasi model tumbuh, dalam milidetik. */
const POP_MS = 320
const ACCENT_MS = 1600
const GHOST_HOLD_MS = 1200
const GHOST_FADE_MS = 1000

export interface ReplayView {
  timeline: Timeline
  time: { current: number }
  /** Transition yang sedang menyala hijau. */
  glow: string | null
  reducedMotion: boolean
}

export function PetriNetView(props: Props) {
  const { net, method, highlight, warnings, exportName, replay, onShowFull, sync } = props
  const reveal = props.reveal ?? null
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { theme } = useTheme()
  const reducedMotion = useReducedMotion() ?? false
  const allIds = useMemo(() => netIds(net), [net])
  const shown = useMemo(() => shownIds(reveal), [reveal])
  // Yang terlihat pada render sebelumnya, untuk tahu elemen mana yang baru.
  const lastShown = useRef<{ net: PetriNet; shown: Shown } | null>(null)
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
    const unsync = sync?.add(cy)
    const stopFitting = fitOnResize(cy, () => (sync ? sync.fit() : fit(cy)))
    // Label digambar di kanvas; gambar ulang setelah font Inter selesai dimuat.
    document.fonts.ready.then(() => cyRef.current?.style().update())
    return () => {
      stopFitting()
      unsync?.()
      cy.destroy()
      cyRef.current = null
    }
    // Graf dibuat sekali; `sync` dari induk tidak berganti.
  }, [])

  const refit = useCallback(() => {
    const cy = cyRef.current
    if (sync) sync.fit()
    else if (cy) fit(cy)
  }, [sync])
  useCommand('fit', refit)

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.elements().remove()
    cy.add(toElements(net, readToken('muted')))
    layOut(cy)
    hideCollidingLabels(cy)
    refit()
  }, [net, refit])

  // Warna mengikuti tema dan metode. Gaya baru menghapus lengkungan arc dari
  // dagre, jadi layout dihitung lagi (hasilnya sama) tanpa mengubah zoom.
  useEffect(() => {
    const cy = cyRef.current
    const key = `${theme} ${method}`
    if (!cy || styledFor.current === key) return
    styledFor.current = key
    cy.style(graphStyle(themePalette(method)))
    recolorFrequencies(cy.nodes().toArray(), readToken('muted'))
    // Arc dependency graph dan τ yang memudar tidak ikut layout.
    const extras = cy.elements('.dependency, .ghost').remove()
    if (cy.elements().nonempty()) {
      layOut(cy)
      hideCollidingLabels(cy)
    }
    extras.restore()
  }, [theme, method])

  // Model tumbuh. Posisi semua elemen sudah dihitung dari model lengkap; di sini
  // hanya diatur mana yang terlihat, dan yang baru muncul diberi animasi.
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const previous = lastShown.current?.net === net ? lastShown.current.shown : undefined
    lastShown.current = { net, shown }
    const timers: number[] = []
    cy.batch(() => {
      if (reveal?.dependency_arcs.length) cy.add(reveal.dependency_arcs.map(dependencyElement))
      cy.elements().forEach((element) => {
        element.toggleClass('reveal-hidden', !isShown(shown, element.id(), allIds))
      })
    })
    // Render pertama sebuah model tidak dianimasikan.
    let appeared: Collection = cy.collection()
    if (previous !== undefined) {
      for (const id of appearedIds(previous, shown, allIds)) appeared = appeared.union(cy.getElementById(id))
      appeared.addClass('reveal-new')
      timers.push(window.setTimeout(() => appeared.removeClass('reveal-new'), ACCENT_MS))
      if (!reducedMotion) appeared.forEach(popIn)
    }
    const ghosts = addGhosts(cy, reveal)
    if (ghosts.nonempty()) {
      if (reducedMotion) {
        timers.push(window.setTimeout(() => ghosts.remove(), GHOST_HOLD_MS + GHOST_FADE_MS))
      } else {
        ghosts.forEach((ghost) => {
          ghost
            .delay(GHOST_HOLD_MS)
            .animate(
              { style: { opacity: 0 } },
              { duration: GHOST_FADE_MS, complete: () => ghost.remove() },
            )
        })
      }
    }
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
      if (cy.destroyed()) return
      cy.batch(() => {
        appeared.stop(true, true)
        appeared.nodes().removeStyle('opacity width height')
        appeared.edges().removeStyle('opacity')
        appeared.removeClass('reveal-new')
        cy.elements('.dependency, .ghost').stop(true).remove()
      })
    }
  }, [net, reveal, shown, allIds, reducedMotion])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const ids = new Set(highlight ? idsOf(highlight) : [])
    if (highlight && reveal) {
      const chosen = dependencyHighlight(reveal.dependency_arcs, highlight, net)
      for (const arc of reveal.dependency_arcs.filter(({ id }) => chosen.includes(id))) {
        ids.add(arc.id).add(arc.source).add(arc.target)
      }
    }
    // Sorotan pada elemen yang belum terbentuk tidak meredupkan yang lain.
    const dim = [...ids].some((id) => isShown(shown, id, allIds))
    cy.batch(() => {
      // τ yang sedang memudar tidak ikut diredupkan.
      cy.elements().not('.ghost').forEach((element) => {
        element.toggleClass('highlighted', ids.has(element.id()))
        element.toggleClass('dimmed', dim && !ids.has(element.id()))
      })
    })
  }, [net, highlight, reveal, shown, allIds])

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
      {reveal?.message && net.places.length > 0 && (
        <div className="absolute inset-0 grid place-items-center">
          <EmptyState
            title={reveal.message}
            description="Petri net digambar sedikit demi sedikit mengikuti langkah perhitungan. Tekan Berikutnya untuk melihatnya tumbuh."
            action={
              onShowFull && (
                <Button size="sm" onClick={onShowFull}>
                  Tampilkan model lengkap
                </Button>
              )
            }
          />
        </div>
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
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-1 text-sm text-muted">
        {reveal && reveal.removed_silents.length > 0 && (
          <p className="rounded-md bg-surface/90 px-2 py-0.5">
            Dihapus saat penyederhanaan:{' '}
            {reveal.removed_silents.map((silent) => silent.label).join(', ')}
          </p>
        )}
        <p className="rounded-md bg-surface/90 px-2 py-0.5 tabular-nums">{size}</p>
      </div>
      <div className="absolute top-3 left-3 flex gap-1.5">
        {!sync && <ZoomButtons graph={cyRef} />}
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

function dependencyElement(arc: DependencyArc): ElementDefinition {
  return {
    group: 'edges',
    data: {
      id: arc.id,
      source: arc.source,
      target: arc.target,
      width: 3,
      label: formatDependency(arc.dependency),
    },
    classes: 'dependency',
  }
}

/** Muncul dengan memudar masuk dan membesar sedikit. */
function popIn(element: SingularElementArgument) {
  if (element.isNode()) {
    const width = element.width()
    const height = element.height()
    element.style({ opacity: 0, width: width * 0.6, height: height * 0.6 })
    element.animate(
      { style: { opacity: 1, width, height } },
      {
        duration: POP_MS,
        easing: 'ease-out-cubic',
        complete: () => element.removeStyle('opacity width height'),
      },
    )
  } else {
    // Arc menyusul setelah node di ujungnya mulai terlihat.
    element.style({ opacity: 0 })
    element
      .delay(POP_MS / 2)
      .animate(
        { style: { opacity: 1 } },
        { duration: POP_MS, complete: () => element.removeStyle('opacity') },
      )
  }
}

/** τ yang dihapus digambar di place hasil penggabungannya. */
function addGhosts(cy: Core, reveal: Reveal | null): Collection {
  const silents = reveal?.removed_silents ?? []
  const byPlace = new Map<string, RemovedSilent[]>()
  for (const silent of silents) byPlace.set(silent.place, [...(byPlace.get(silent.place) ?? []), silent])
  const definitions: ElementDefinition[] = []
  for (const [placeId, group] of byPlace) {
    const place = cy.getElementById(placeId)
    if (place.empty()) continue
    const { x, y } = place.position()
    ghostOffsets(group.length).forEach((offset, index) => {
      definitions.push({
        group: 'nodes',
        data: { id: group[index].id, label: group[index].label },
        // Di atas place, supaya place dan tokennya tetap terlihat.
        position: { x: x + offset, y: y - 64 },
        classes: 'ghost',
        locked: true,
        selectable: false,
        grabbable: false,
      })
    })
  }
  return definitions.length ? cy.add(definitions) : cy.collection()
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
