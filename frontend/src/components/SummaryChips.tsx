import type { DatasetSummary } from '../api/types'
import { formatDateRange, formatInteger } from '../lib/format'

export function SummaryChips({ summary }: { summary: DatasetSummary }) {
  const chips = [
    [formatInteger(summary.num_events), 'event'],
    [formatInteger(summary.num_cases), 'case'],
    [formatInteger(summary.num_activities), 'aktivitas'],
    [formatInteger(summary.num_variants), 'varian'],
    [formatDateRange(summary.start_date, summary.end_date), ''],
  ]
  return (
    <ul aria-label="Ringkasan dataset" className="flex flex-wrap gap-2">
      {chips.map(([value, unit]) => (
        <li key={unit} className="rounded-full border border-line bg-slate-50 px-3 py-0.5">
          <strong>{value}</strong> {unit}
        </li>
      ))}
    </ul>
  )
}
