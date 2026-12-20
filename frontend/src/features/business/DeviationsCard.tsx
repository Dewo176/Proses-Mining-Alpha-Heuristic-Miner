import { useState } from 'react'
import type { CaseFilter, DeviationCategory, Deviations, Risk } from '../../api/types'
import { formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'
import { CaseTable } from './CaseTable'

const RISKS: Record<Risk, { label: string; className: string }> = {
  high: { label: '▲ Tinggi', className: 'bg-red-100 text-red-900' },
  medium: { label: '◆ Sedang', className: 'bg-amber-100 text-amber-900' },
  unrated: { label: 'Belum dinilai', className: 'bg-slate-100 text-slate-700' },
}

interface Props {
  datasetId: string
  deviations: Deviations
}

export function DeviationsCard({ datasetId, deviations }: Props) {
  const [filter, setFilter] = useState<CaseFilter>({ category: '', search: '' })
  const { categories, value_column: valueColumn, total_categories: total } = deviations
  const hasCases = deviations.cases > 0

  function toggle(category: string) {
    setFilter({ ...filter, category: filter.category === category ? '' : category })
  }

  return (
    <AnalysisCard
      title="Kasus menyimpang berisiko"
      insight={deviations.insight}
      note={hasCases ? deviations.note : null}
    >
      {hasCases && (
        <div className="overflow-auto rounded-md border border-line">
          <table aria-label="Jenis penyimpangan" className="w-full text-right tabular-nums">
            <thead className="bg-slate-100 text-sm">
              <tr>
                <th className="px-3 py-1.5 text-left">Risiko</th>
                <th className="px-3 py-1.5 text-left">Jenis penyimpangan</th>
                <th className="px-3 py-1.5">Case</th>
                <th className="px-3 py-1.5">Persentase</th>
                {valueColumn && <th className="px-3 py-1.5">Total {valueColumn}</th>}
                <th className="px-3 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  isSelected={filter.category === category.id}
                  onToggle={() => toggle(category.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > categories.length && (
        <p className="text-sm text-muted">
          Ditampilkan {categories.length} jenis dari {formatInteger(total)}.
        </p>
      )}
      {hasCases && (
        <CaseTable
          datasetId={datasetId}
          categories={categories}
          filter={filter}
          onFilterChange={setFilter}
        />
      )}
    </AnalysisCard>
  )
}

interface RowProps {
  category: DeviationCategory
  isSelected: boolean
  onToggle: () => void
}

function CategoryRow({ category, isSelected, onToggle }: RowProps) {
  const { risk, label, explanation, cases, percentage, affected_value: value } = category
  return (
    <tr className={`border-t border-line ${isSelected ? 'bg-accent-soft' : ''}`}>
      <td className="px-3 py-1.5 text-left">
        <span
          className={`rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${RISKS[risk].className}`}
        >
          {RISKS[risk].label}
        </span>
      </td>
      <td className="px-3 py-1.5 text-left">
        <strong>{label}</strong>
        <span className="block text-sm text-muted">{explanation}</span>
      </td>
      <td className="px-3 py-1.5">{formatInteger(cases)}</td>
      <td className="px-3 py-1.5">{formatPercent(percentage)}</td>
      {value !== null && <td className="px-3 py-1.5">{formatInteger(value)}</td>}
      <td className="px-3 py-1.5">
        <button
          className="font-semibold whitespace-nowrap text-accent underline"
          aria-pressed={isSelected}
          aria-label={`Lihat case: ${label}`}
          onClick={onToggle}
        >
          {isSelected ? 'Batal pilih' : 'Lihat case'}
        </button>
      </td>
    </tr>
  )
}
