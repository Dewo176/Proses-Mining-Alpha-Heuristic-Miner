import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getEvaluation } from '../../api/client'
import type { HeuristicSettings, ModelQuality } from '../../api/types'
import { ErrorPanel } from '../../components/ErrorPanel'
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
      <section aria-label={TITLE} className="card p-5">
        <h2 className="text-xl font-bold">{TITLE}</h2>
        <p role="status" className="mt-2">
          Menghitung dengan pm4py... Pertama kali bisa beberapa detik.
        </p>
      </section>
    )
  }
  const { models, conclusion } = evaluation.data
  const changes = describeSettings(settings)
  return (
    <AnalysisCard title={TITLE} insight={conclusion} note={NOTE}>
      <p className="flex flex-wrap items-center gap-3">
        <span className="rounded-full border border-line bg-slate-50 px-3 py-0.5 text-sm font-semibold">
          dihitung dengan pm4py
        </span>
        <span>Parameter di slider: {changes.join(', ') || 'semua masih default'}</span>
      </p>
      <div
        aria-busy={evaluation.isPlaceholderData}
        className="overflow-auto rounded-md border border-line"
      >
        <table aria-label={TITLE} className="w-full text-right tabular-nums">
          <thead className="bg-slate-100 text-sm">
            <tr>
              <th className="px-3 py-1.5 text-left">Model</th>
              <th className="px-3 py-1.5">Fitness</th>
              <th className="px-3 py-1.5">Case cocok penuh</th>
              <th className="px-3 py-1.5">Precision</th>
              <th className="px-3 py-1.5">Sound</th>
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
  const decimal = (value: number | null) => (value === null ? '–' : formatDecimal(value))
  return (
    <tr className="border-t border-line">
      <td className="px-3 py-1.5 text-left">
        <strong>{model.name}</strong>
        {model.note && <span className="block text-sm text-muted">{model.note}</span>}
      </td>
      <td className="px-3 py-1.5">{decimal(model.fitness)}</td>
      <td className="px-3 py-1.5">
        {model.fitting_cases === null ? '–' : formatPercent(model.fitting_cases)}
      </td>
      <td className="px-3 py-1.5">{decimal(model.precision)}</td>
      <td className="px-3 py-1.5 font-semibold whitespace-nowrap">
        {model.sound === null ? '–' : model.sound ? '✓ Ya' : '✗ Tidak'}
      </td>
    </tr>
  )
}
