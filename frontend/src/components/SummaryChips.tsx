import type { DatasetSummary } from '../api/types'
import { formatDateRange, formatInteger } from '../lib/format'

interface Props {
  summary: DatasetSummary
  /** Rentang tanggal ikut ditampilkan, misalnya di halaman dataset. */
  withDates?: boolean
}

export function SummaryChips({ summary, withDates = false }: Props) {
  const chips = [
    [formatInteger(summary.num_events), 'event'],
    [formatInteger(summary.num_cases), 'case'],
    [formatInteger(summary.num_activities), 'aktivitas'],
    [formatInteger(summary.num_variants), 'varian'],
  ]
  if (withDates) chips.push([formatDateRange(summary.start_date, summary.end_date), ''])
  return (
    <ul aria-label="Ringkasan dataset" className="flex flex-wrap gap-1.5">
      {chips.map(([value, unit]) => (
        <li
          key={unit}
          className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-sm whitespace-nowrap text-muted tabular-nums"
        >
          <span className="font-semibold text-ink">{value}</span> {unit}
        </li>
      ))}
    </ul>
  )
}
