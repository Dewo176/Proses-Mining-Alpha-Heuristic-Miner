import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getEvaluation } from '../../api/client'
import type { HeuristicSettings, ModelQuality } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
import { Term } from '../../components/Term'
import { Badge } from '../../components/ui/badge'
import { Skeleton } from '../../components/ui/skeleton'
import { formatDecimal, formatPercent } from '../../lib/format'
import { describeSettings } from '../mining/ParameterPanel'
import { AnalysisCard } from './AnalysisCard'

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
  const { models, conclusion } = evaluation.data
  const changes = describeSettings(settings)
  return (
    <AnalysisCard title={TITLE} insight={conclusion} note={NOTE}>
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
            {models.map((model) => (
              <ModelRow key={model.name} model={model} />
            ))}
          </tbody>
        </table>
      </div>
    </AnalysisCard>
  )
}

function ModelRow({ model }: { model: ModelQuality }) {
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
        <Score value={model.fitness} method={method} />
      </td>
      <td>
        {model.fitting_cases === null ? '–' : formatPercent(model.fitting_cases)}
      </td>
      <td>
        <Score value={model.precision} method={method} />
      </td>
      <td className="whitespace-nowrap">
        {model.sound === null ? (
          '–'
        ) : (
          <Badge tone={model.sound ? 'success' : 'danger'} className="text-sm">
            {model.sound ? '✓ Ya' : '✗ Tidak'}
          </Badge>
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
