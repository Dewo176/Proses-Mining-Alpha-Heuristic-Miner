import { Pause, Play, RotateCcw, StepForward } from 'lucide-react'
import type { ReplayResult, ReplayTotals } from '../../api/types'
import { Term } from '../../components/Term'
import { Button } from '../../components/ui/button'
import { Skeleton } from '../../components/ui/skeleton'
import { Tooltip } from '../../components/ui/tooltip'
import { formatDecimal, formatInteger, formatPercent } from '../../lib/format'
import type { GlossaryKey } from '../../lib/glossary'
import { cn } from '../../lib/utils'
import { ZERO, type Timeline } from './timeline'
import { SPEEDS, type Playback } from './usePlayback'

interface Props {
  replay: ReplayResult | undefined
  timeline: Timeline | null
  playback: Playback
  variantIndex: number
  onVariantChange: (index: number) => void
  /** Nama asli aktivitas → alias a, b, c, ... */
  aliasOf: Record<string, string>
  error: string | null
  loading: boolean
  /** Catatan kecil, misalnya bahwa sorotan langkah sedang dimatikan. */
  note?: string | null
}

const COUNTERS: { key: keyof ReplayTotals; letter: string; label: string; term: GlossaryKey }[] = [
  { key: 'produced', letter: 'p', label: 'dibuat', term: 'produced' },
  { key: 'consumed', letter: 'c', label: 'diambil', term: 'consumed' },
  { key: 'missing', letter: 'm', label: 'dipaksa', term: 'missing' },
  { key: 'remaining', letter: 'r', label: 'tertinggal', term: 'remaining' },
]

export function ReplayPanel(props: Props) {
  const { replay, timeline, playback, variantIndex, onVariantChange, aliasOf, error, loading, note } =
    props
  const { phase, started, done, playing } = playback
  const totals = shownTotals(timeline, playback)
  const changed = new Set(started && phase ? phase.changed : [])
  const event = replay && phase && started ? replay.events[phase.event] : null
  const ready = Boolean(replay && timeline) && !loading

  return (
    <section
      aria-labelledby="simulasi-token"
      className="card flex h-full min-h-0 flex-col gap-3 overflow-auto p-4"
    >
      <h3 id="simulasi-token" className="font-semibold">
        Simulasi <Term name="tokenReplay">token</Term>
      </h3>

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">Varian yang diputar</span>
        <select
          aria-label="Varian"
          value={variantIndex}
          onChange={(e) => onVariantChange(Number(e.target.value))}
          className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5"
          disabled={!replay}
        >
          {(replay?.variants ?? []).map((option) => (
            <option key={option.index} value={option.index}>
              {`Varian ${option.index + 1} · ${formatPercent(option.percentage)} · ` +
                option.activities.map((a) => aliasOf[a] ?? a).join(' → ')}
            </option>
          ))}
        </select>
        {replay && replay.total_variants > replay.variants.length && (
          <span className="text-xs text-muted">
            Ditampilkan {replay.variants.length} varian tersering dari{' '}
            {formatInteger(replay.total_variants)}.
          </span>
        )}
      </label>

      <div className="flex items-center gap-2">
        {playing ? (
          <Button size="sm" variant="primary" onClick={playback.pause}>
            <Pause aria-hidden />
            Jeda
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={playback.play} disabled={!ready}>
            <Play aria-hidden />
            Putar
          </Button>
        )}
        <Button size="sm" onClick={playback.step} disabled={!ready || done}>
          <StepForward aria-hidden />
          Langkah maju
        </Button>
        <Tooltip content="Ulang dari awal">
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto w-8 px-0"
            aria-label="Ulang"
            onClick={playback.reset}
            disabled={!started}
          >
            <RotateCcw aria-hidden />
          </Button>
        </Tooltip>
      </div>
      <div role="group" aria-label="Kecepatan" className="flex items-center gap-1 text-sm">
        <span className="mr-1 text-muted">Kecepatan</span>
        {SPEEDS.map((speed) => (
          <button
            key={speed}
            type="button"
            aria-pressed={playback.speed === speed}
            onClick={() => playback.setSpeed(speed)}
            className={cn(
              'h-7 rounded-md border px-2 font-semibold tabular-nums transition-colors',
              playback.speed === speed
                ? 'border-accent bg-accent-soft text-accent-ink'
                : 'border-line text-muted hover:bg-subtle',
            )}
          >
            {String(speed).replace('.', ',')}×
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      {!replay && !error && (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-12" />
        </div>
      )}

      {replay && (
        <>
          <TokenCounters totals={totals} changed={changed} />
          <FitnessFormula totals={totals} changed={changed} final={done ? replay.fitness : null} />
          {done ? (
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
            <p aria-live="polite" className="text-sm">
              {!started && 'Tekan Putar untuk mulai, atau Langkah maju untuk melihat satu kejadian.'}
              {started && event && (
                <>
                  <span className="font-semibold tabular-nums">
                    Kejadian {phase!.event + 1} dari {replay.events.length}.{' '}
                  </span>
                  {event.explanation}
                </>
              )}
            </p>
          )}
          {note && <p className="text-xs text-muted">{note}</p>}
          <p className="mt-auto text-xs text-muted">
            Replay ditulis sendiri; hasilnya sama dengan token-based replay pm4py.
          </p>
        </>
      )}
    </section>
  )
}

/** Penghitung p, c, m, r; yang baru berubah diberi warna aksen. */
export function TokenCounters({
  totals,
  changed,
}: {
  totals: ReplayTotals
  changed: Set<keyof ReplayTotals>
}) {
  return (
    <dl aria-label="Penghitung token" className="grid grid-cols-4 gap-1.5">
      {COUNTERS.map(({ key, letter, label, term }) => (
        <div
          key={key}
          data-changed={changed.has(key) || undefined}
          className={cn(
            'rounded-lg border px-2 py-1.5 transition-colors',
            changed.has(key) ? 'border-accent bg-accent-soft' : 'border-line',
          )}
        >
          <dt className="text-xs text-muted">
            <Term name={term}>{label}</Term>
          </dt>
          <dd data-testid={`counter-${key}`} className="text-lg font-semibold tabular-nums">
            <span className="mr-1 text-sm font-normal text-muted">{letter}</span>
            {formatInteger(totals[key])}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Nilai p, c, m, r yang tampil di penghitung pada posisi animasi saat ini. */
export function shownTotals(timeline: Timeline | null, playback: Playback): ReplayTotals {
  if (!playback.started || !timeline) return ZERO
  return playback.phase ? playback.phase.totals : timeline.totals
}

export function FitnessFormula({
  totals,
  changed,
  final,
}: {
  totals: ReplayTotals
  changed: Set<keyof ReplayTotals>
  final: number | null
}) {
  const { produced: p, consumed: c, missing: m, remaining: r } = totals
  const value = c > 0 && p > 0 ? 0.5 * (1 - m / c) + 0.5 * (1 - r / p) : null
  const shown = final ?? value
  const n = (key: keyof ReplayTotals, number: number) => (
    <span
      className={cn(
        'rounded px-0.5 tabular-nums',
        changed.has(key) && 'bg-accent-soft font-semibold text-accent-ink',
      )}
    >
      {formatInteger(number)}
    </span>
  )
  return (
    <div aria-label="Rumus fitness" className="rounded-lg bg-subtle px-3 py-1.5 text-sm">
      <p className="text-muted">
        <Term name="fitness">fitness</Term> = ½(1 − m/c) + ½(1 − r/p)
      </p>
      <p className="mt-1">
        = ½(1 − {n('missing', m)}/{n('consumed', c)}) + ½(1 − {n('remaining', r)}/
        {n('produced', p)}) ={' '}
        <strong data-testid="replay-fitness" className="tabular-nums">
          {shown === null ? '–' : formatDecimal(shown)}
        </strong>
      </p>
    </div>
  )
}
