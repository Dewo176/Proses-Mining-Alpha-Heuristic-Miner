import type { Dataset } from '../../api/types'
import { SummaryChips } from '../../components/SummaryChips'
import { WarningPanel } from '../../components/WarningPanel'

/** Isi dataset yang sudah dibaca: ringkasan, kolom yang dipakai, dan peringatan data. */
export function DatasetDetails({ dataset }: { dataset: Dataset }) {
  const { mapping, summary, warnings } = dataset
  const columns = [
    ['Case id', mapping.case_col],
    ['Activity', mapping.activity_col],
    ['Timestamp', mapping.timestamp_col],
  ]
  return (
    <div className="space-y-6">
      <SummaryChips summary={summary} withDates />
      <dl className="grid gap-3 sm:grid-cols-3">
        {columns.map(([role, column]) => (
          <div key={role} className="rounded-lg border border-line px-4 py-3">
            <dt className="text-xs font-semibold text-muted uppercase">Kolom {role}</dt>
            <dd className="mt-1 truncate font-mono text-sm" title={column}>
              {column}
            </dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="text-sm font-semibold text-muted">Kolom atribut</h3>
        {summary.attribute_columns.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {summary.attribute_columns.map((column) => (
              <li key={column} className="rounded-md bg-subtle px-2 py-0.5 font-mono text-sm">
                {column}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Tidak ada kolom lain.</p>
        )}
      </div>
      <WarningPanel title="Peringatan data" warnings={warnings.map((message) => ({ message }))} />
    </div>
  )
}
