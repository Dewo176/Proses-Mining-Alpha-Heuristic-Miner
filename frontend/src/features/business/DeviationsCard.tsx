import { useState } from 'react'
import type { CaseFilter, DeviationCategory, Deviations, Risk } from '../../api/types'
import { Badge } from '../../components/ui/badge'
import { EmptyState } from '../../components/ui/empty-state'
import { formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'
import { CaseTable } from './CaseTable'

const RISKS: Record<Risk, { label: string; tone: 'danger' | 'warning' | 'neutral' }> = {
  high: { label: '▲ Tinggi', tone: 'danger' },
  medium: { label: '◆ Sedang', tone: 'warning' },
  unrated: { label: 'Belum dinilai', tone: 'neutral' },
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
      {!hasCases && (
        <EmptyState
          title="Tidak ada case menyimpang"
          description="Semua case mengikuti varian utama, jadi tidak ada yang perlu diperiksa di sini."
          className="rounded-xl border border-dashed border-line-strong"
        />
      )}
      {hasCases && (
        <div className="overflow-auto rounded-xl border border-line">
          <table aria-label="Jenis penyimpangan" className="data-table text-right">
            <thead>
              <tr>
                <th className="text-left">Risiko</th>
                <th className="text-left">Jenis penyimpangan</th>
                <th>Case</th>
                <th>Persentase</th>
                {valueColumn && <th>Total {valueColumn}</th>}
                <th />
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
    <tr className={isSelected ? 'bg-accent-soft' : undefined}>
      <td className="text-left">
        <Badge tone={RISKS[risk].tone} className="text-sm">
          {RISKS[risk].label}
        </Badge>
      </td>
      <td className="text-left">
        <strong>{label}</strong>
        <span className="block text-sm text-muted">{explanation}</span>
      </td>
      <td>{formatInteger(cases)}</td>
      <td>{formatPercent(percentage)}</td>
      {value !== null && <td>{formatInteger(value)}</td>}
      <td>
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
