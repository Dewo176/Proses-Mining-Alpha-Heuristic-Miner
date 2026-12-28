import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Trophy } from 'lucide-react'
import { getEvaluation } from '../../api/client'
import type { ReactNode } from 'react'
import type { HeuristicSettings, ModelQuality } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { Term } from '../../components/Term'
import { Badge } from '../../components/ui/badge'
import { Skeleton } from '../../components/ui/skeleton'
import { formatDecimal, formatPercent } from '../../lib/format'
import { cn } from '../../lib/utils'
import { describeSettings } from '../mining/ParameterPanel'
import { AnalysisCard } from './AnalysisCard'
import { bestScores, type Metric } from './bestScores'

const TITLE = 'Perbandingan Alpha dan Heuristic'
const NOTE =
  'Fitness: seberapa banyak perilaku di data yang bisa diikuti model (1 = semua). ' +
  'Precision: seberapa sedikit model mengizinkan perilaku yang tidak pernah terjadi ' +
  '(1 = tidak ada). Sound: setiap case dijamin bisa selesai tanpa macet. Modelnya ' +
  'ditemukan oleh algoritma buatan sendiri; pm4py hanya dipakai untuk mengukur.'

interface Props {
  datasetId: string
  settings: Partial<HeuristicSettings>
}

export function EvaluationCard({ datasetId, settings }: Props) {
  const evaluation = useQuery({
    queryKey: ['evaluation', datasetId, settings],
    queryFn: ({ signal }) => getEvaluation(datasetId, settings, signal),
    placeholderData: keepPreviousData,
  })
  if (evaluation.error) {
    return (
      <ErrorPanel title="Perbandingan model gagal" errors={[evaluation.error.message]}>
        <button className="btn mt-3" onClick={() => evaluation.refetch()}>
          Coba lagi
        </button>
      </ErrorPanel>
    )
  }
  if (!evaluation.data) {
    return (
      <section aria-label={TITLE} className="card space-y-4 p-6">
        <h2 className="text-xl font-semibold">{TITLE}</h2>
        <p role="status" className="text-muted">
          Menghitung dengan pm4py... Pertama kali bisa beberapa detik.
        </p>
        <Skeleton className="h-12" />
        <div className="space-y-2">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-10" />
          ))}
        </div>
      </section>
    )
  }
  const { models, current_conclusion } = evaluation.data
  const changes = describeSettings(settings)
  const best = bestScores(models)
  return (
    // Kesimpulan membandingkan Alpha dengan Heuristic yang sedang tampil di layar.
    <AnalysisCard title={TITLE} insight={current_conclusion} note={NOTE}>
      <p className="flex flex-wrap items-center gap-3">
        <Badge className="text-sm">dihitung dengan pm4py</Badge>
        <span className="text-muted">Parameter di slider: {changes.join(', ') || 'semua masih default'}</span>
      </p>
      <div
        aria-busy={evaluation.isPlaceholderData}
        className="overflow-auto rounded-xl border border-line"
      >
        <table aria-label={TITLE} className="data-table text-right">
          <thead>
            <tr>
              <th className="text-left">Model</th>
              <th>
                <Term name="fitness">Fitness</Term>
              </th>
              <th>Case cocok penuh</th>
              <th>
                <Term name="precision">Precision</Term>
              </th>
              <th>
                <Term name="sound">Sound</Term>
              </th>
            </tr>
          </thead>
          <tbody>
            {models.map((model, index) => (
              <ModelRow
                key={model.name}
                model={model}
                isBest={(metric) => best[metric].has(index)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex items-center gap-1.5 text-sm text-muted">
        <BestMark />
        Nilai terbaik di setiap kolom. Tidak ada tanda bila semua model sama.
      </p>
    </AnalysisCard>
  )
}

/** Tanda nilai terbaik; berupa ikon, bukan warna saja. */
function BestMark() {
  return <Trophy aria-hidden className="size-3.5 shrink-0 text-success-ink" />
}

/** Sel nilai terbaik diberi latar hijau dan ikon piala. */
function Best({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      data-best={on || undefined}
      className={cn(
        'inline-flex items-center justify-end gap-1.5 rounded-md px-1.5 py-0.5',
        on && 'bg-success-soft font-semibold text-success-ink',
      )}
    >
      {on && <BestMark />}
      {children}
    </span>
  )
}

interface RowProps {
  model: ModelQuality
  isBest: (metric: Metric) => boolean
}

function ModelRow({ model, isBest }: RowProps) {
  const method = model.name.startsWith('Alpha') ? 'alpha' : 'heuristic'
  return (
    <tr>
      <td className="text-left">
        <strong className="flex items-center gap-2">
          <span
            aria-hidden
            className={`size-2.5 shrink-0 rounded-full ${
              model.name.startsWith('Alpha') ? 'bg-alpha' : 'bg-heuristic'
            }`}
          />
          {model.name}
        </strong>
        {model.note && <span className="block text-sm text-muted">{model.note}</span>}
      </td>
      <td>
        <Best on={isBest('fitness')}>
          <Score value={model.fitness} method={method} />
        </Best>
      </td>
      <td>
        <Best on={isBest('fitting_cases')}>
          {model.fitting_cases === null ? '–' : formatPercent(model.fitting_cases)}
        </Best>
      </td>
      <td>
        <Best on={isBest('precision')}>
          <Score value={model.precision} method={method} />
        </Best>
      </td>
      <td className="whitespace-nowrap">
        {model.sound === null ? (
          '–'
        ) : (
          <span data-best={isBest('sound') || undefined} className="inline-flex items-center gap-1.5">
            {isBest('sound') && <BestMark />}
            <Badge tone={model.sound ? 'success' : 'danger'} className="text-sm">
              {model.sound ? '✓ Ya' : '✗ Tidak'}
            </Badge>
          </span>
        )}
      </td>
    </tr>
  )
}

/** Angka 0–1 dengan batang tipis di bawahnya, berwarna sesuai metode. */
function Score({ value, method }: { value: number | null; method: 'alpha' | 'heuristic' }) {
  if (value === null) return '–'
  return (
    <span className="inline-flex min-w-20 flex-col items-end gap-1">
      {formatDecimal(value)}
      <span aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-subtle">
        <span
          className={`block h-full rounded-full ${method === 'alpha' ? 'bg-alpha' : 'bg-heuristic'}`}
          style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        />
      </span>
    </span>
  )
}
