/**
 * Perbandingan model: petri net Alpha dan Heuristic berdampingan dengan skala
 * yang sama, simulasi token di keduanya sekaligus, lalu tabel metrik pm4py.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useReducedMotion } from 'framer-motion'
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { getReplay, mineAlpha, mineHeuristic } from '../../api/client'
import type { HeuristicSettings, MinerResult, ReplayResult, VariantOption } from '../../api/types'
import { SyncedZoomButtons, ZoomSync } from '../../components/graphView'
import { PetriNetView } from '../../components/PetriNetView'
import { Term } from '../../components/Term'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'
import { Tooltip } from '../../components/ui/tooltip'
import { formatInteger, formatPercent } from '../../lib/format'
import { cn } from '../../lib/utils'
import { EvaluationCard } from '../business/EvaluationCard'
import { METHODS, type Method } from '../mining/MethodSwitch'
import { describeSettings } from '../mining/ParameterPanel'
import { useCommand } from '../presentation/commands'
import { FitnessFormula, shownTotals, TokenCounters } from '../replay/ReplayPanel'
import { buildTimeline, type Timeline } from '../replay/timeline'
import { SPEEDS, usePlayback, type Playback, type Speed } from '../replay/usePlayback'

interface Props {
  datasetId: string
  /** Parameter Heuristic di slider halaman Penemuan proses. */
  settings: Partial<HeuristicSettings>
}

export function ComparisonPage({ datasetId, settings }: Props) {
  const [sync] = useState(() => new ZoomSync())
  const [variantIndex, setVariantIndex] = useState(0)
  // Kunci query sama dengan halaman Penemuan proses, jadi hasilnya dipakai bersama.
  const alpha = useQuery({
    queryKey: ['mine', datasetId, 'alpha'],
    queryFn: ({ signal }) => mineAlpha(datasetId, signal),
  })
  const heuristic = useQuery({
    queryKey: ['mine', datasetId, 'heuristic', settings],
    queryFn: ({ signal }) => mineHeuristic(datasetId, settings, signal),
    placeholderData: keepPreviousData,
  })
  const sides = [
    useSide(datasetId, 'alpha', {}, alpha.data, false, variantIndex),
    useSide(datasetId, 'heuristic', settings, heuristic.data, heuristic.isPlaceholderData, variantIndex),
  ]
  const controls = bothControls(sides)
  useCommand('play', () => (controls.playing ? controls.pause() : controls.play()))

  // Daftar varian tetap tampil selama varian baru dimuat.
  const lastOptions = useRef<VariantOption[]>([])
  const options = sides.find((side) => side.replay)?.replay?.variants
  if (options) lastOptions.current = options
  const result = alpha.data ?? heuristic.data
  const aliasOf = useMemo(
    () => Object.fromEntries(Object.entries(result?.aliases ?? {}).map(([alias, name]) => [name, alias])),
    [result],
  )
  const captions: Record<Method, string> = {
    alpha: 'tanpa parameter',
    heuristic: `parameter di slider: ${describeSettings(settings).join(', ') || 'semua default'}`,
  }

  return (
    <div className="space-y-4">
      <section
        aria-label="Simulasi token kedua model"
        className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4"
      >
        <h3 className="font-semibold">
          Simulasi <Term name="tokenReplay">token</Term> bersamaan
        </h3>
        <select
          aria-label="Varian"
          value={variantIndex}
          onChange={(event) => setVariantIndex(Number(event.target.value))}
          disabled={!lastOptions.current.length}
          className="h-9 max-w-md min-w-0 flex-1 basis-72 rounded-lg border border-line-strong bg-surface px-2.5 text-sm"
        >
          {lastOptions.current.map((option) => (
            <option key={option.index} value={option.index}>
              {`Varian ${option.index + 1} · ${formatPercent(option.percentage)} · ` +
                option.activities.map((a) => aliasOf[a] ?? a).join(' → ')}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          {controls.playing ? (
            <Button size="sm" variant="primary" onClick={controls.pause}>
              <Pause aria-hidden />
              Jeda
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={controls.play} disabled={!controls.ready}>
              <Play aria-hidden />
              Putar
            </Button>
          )}
          <Button size="sm" onClick={controls.step} disabled={!controls.ready || controls.done}>
            <StepForward aria-hidden />
            Langkah maju
          </Button>
          <Tooltip content="Ulang dari awal">
            <Button
              size="sm"
              variant="ghost"
              className="w-8 px-0"
              aria-label="Ulang"
              onClick={controls.reset}
              disabled={!controls.started}
            >
              <RotateCcw aria-hidden />
            </Button>
          </Tooltip>
        </div>
        <div role="group" aria-label="Kecepatan" className="flex items-center gap-1 text-sm">
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              aria-pressed={controls.speed === speed}
              onClick={() => controls.setSpeed(speed)}
              className={cn(
                'h-7 rounded-md border px-2 font-semibold tabular-nums transition-colors',
                controls.speed === speed
                  ? 'border-accent bg-accent-soft text-accent-ink'
                  : 'border-line text-muted hover:bg-subtle',
              )}
            >
              {String(speed).replace('.', ',')}×
            </button>
          ))}
        </div>
        <div role="group" aria-label="Zoom kedua petri net" className="ml-auto flex gap-1.5">
          <SyncedZoomButtons sync={sync} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {sides.map((side) => (
          <ModelSide
            key={side.method}
            side={side}
            caption={captions[side.method]}
            sync={sync}
            aliasOf={aliasOf}
          />
        ))}
      </div>
      <p className="text-sm text-muted">
        Kedua petri net digambar dengan skala yang sama, jadi ukurannya bisa dibandingkan
        langsung. Tombol zoom dan Pas layar berlaku untuk keduanya.
      </p>

      <EvaluationCard datasetId={datasetId} settings={settings} />
    </div>
  )
}

interface Side {
  method: Method
  result: MinerResult | undefined
  replay: ReplayResult | undefined
  timeline: Timeline | null
  playback: Playback
  /** Simulasi siap diputar. */
  ready: boolean
  error: string | null
}

function useSide(
  datasetId: string,
  method: Method,
  settings: Partial<HeuristicSettings>,
  result: MinerResult | undefined,
  stale: boolean,
  variantIndex: number,
): Side {
  const hasNet = Boolean(result?.petri_net.places.length)
  // Kunci sama dengan panel simulasi di Penemuan proses.
  const replay = useQuery({
    queryKey: ['replay', datasetId, method, method === 'heuristic' ? settings : {}, variantIndex],
    queryFn: ({ signal }) => getReplay(datasetId, method, settings, variantIndex, signal),
    enabled: hasNet && !stale,
  })
  const data = stale ? undefined : replay.data
  const timeline = useMemo(() => (data ? buildTimeline(data.events) : null), [data])
  const playback = usePlayback(timeline)
  const error =
    result && !hasNet
      ? 'Petri net tidak dibentuk, jadi tidak ada yang bisa diputar.'
      : (replay.error?.message ?? null)
  return {
    method,
    result,
    replay: data,
    timeline,
    playback,
    ready: Boolean(timeline) && !replay.isFetching && !stale,
    error,
  }
}

/** Satu set tombol untuk kedua simulasi. Model yang sudah selesai menunggu yang lain. */
function bothControls(sides: Side[]) {
  const ready = sides.filter((side) => side.ready)
  const allDone = ready.length > 0 && ready.every((side) => side.playback.done)
  return {
    ready: ready.length > 0,
    playing: ready.some((side) => side.playback.playing),
    started: sides.some((side) => side.playback.started),
    done: allDone,
    speed: sides[0].playback.speed,
    play() {
      ready.forEach((side) => {
        if (allDone || !side.playback.done) side.playback.play()
      })
    },
    pause() {
      sides.forEach((side) => side.playback.pause())
    },
    step() {
      ready.forEach((side) => {
        if (!side.playback.done) side.playback.step()
      })
    },
    reset() {
      sides.forEach((side) => side.playback.reset())
    },
    setSpeed(speed: Speed) {
      sides.forEach((side) => side.playback.setSpeed(speed))
    },
  }
}

interface SideProps {
  side: Side
  caption: string
  sync: ZoomSync
  aliasOf: Record<string, string>
}

function ModelSide({ side, caption, sync, aliasOf }: SideProps) {
  const { method, result, replay, timeline, playback, error } = side
  const reducedMotion = useReducedMotion() ?? false
  const name = METHODS[method]
  const active = playback.started && timeline !== null
  const totals = shownTotals(timeline, playback)
  const changed = new Set(active && playback.phase ? playback.phase.changed : [])
  const event = replay && active && playback.phase ? replay.events[playback.phase.event] : null

  return (
    <section aria-label={`Model ${name}`} className="flex min-w-0 flex-col gap-3">
      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span
          aria-hidden
          className={cn('size-2.5 rounded-full', method === 'alpha' ? 'bg-alpha' : 'bg-heuristic')}
        />
        <span className="font-semibold">{name}</span>
        <span className="text-sm text-muted">{caption}</span>
      </h3>
      <div className="h-[48vh] min-h-72">
        {result ? (
          <PetriNetView
            net={result.petri_net}
            method={method}
            warnings={result.warnings}
            exportName={`petri-net-${method}-perbandingan`}
            sync={sync}
            replay={
              active
                ? {
                    timeline,
                    time: playback.time,
                    glow: playback.phase?.glow ?? null,
                    reducedMotion,
                  }
                : null
            }
          />
        ) : (
          <div className="card canvas-dots grid h-full place-items-center">
            <p role="status" className="text-sm font-semibold text-muted">
              Menghitung {name}...
            </p>
          </div>
        )}
      </div>
      <div className="card space-y-2 p-3">
        {error ? (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-ink">
            {error}
          </p>
        ) : !replay ? (
          <Skeleton className="h-24" />
        ) : (
          <>
            <TokenCounters totals={totals} changed={changed} />
            <FitnessFormula
              totals={totals}
              changed={changed}
              final={playback.done ? replay.fitness : null}
            />
            {playback.done ? (
              <p
                role="status"
                className={cn(
                  'rounded-lg px-3 py-2 text-sm font-semibold',
                  replay.fits ? 'bg-success-soft text-success-ink' : 'bg-warning-soft text-warning-ink',
                )}
              >
                {replay.conclusion}
              </p>
            ) : (
              <p aria-live="polite" className="text-sm text-muted">
                {event
                  ? `Kejadian ${formatInteger(playback.phase!.event + 1)} dari ` +
                    `${formatInteger(replay.events.length)}: ${eventLabel(event, aliasOf)}`
                  : 'Tekan Putar untuk menjalankan varian yang sama di kedua model.'}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function eventLabel(
  event: ReplayResult['events'][number],
  aliasOf: Record<string, string>,
): string {
  if (event.kind === 'start') return 'token pertama di place awal'
  if (event.kind === 'end') return 'memeriksa token yang tertinggal'
  if (event.silent) return 'silent transition τ dijalankan'
  const activity = event.activity ?? ''
  const name = aliasOf[activity] ? `${aliasOf[activity]} (${activity})` : activity
  return event.kind === 'skip' ? `${name} tidak ada di model, dilewati` : name
}
