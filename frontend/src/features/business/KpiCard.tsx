import type { Kpi } from '../../api/types'
import { formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'

export function KpiCard({ kpi }: { kpi: Kpi }) {
  const tiles = [
    ['Jumlah case', formatInteger(kpi.num_cases), 'yang tercatat di event log'],
    ['Median durasi case', kpi.median_duration.text, 'separuh case selesai lebih cepat'],
    ['P90 durasi case', kpi.p90_duration.text, '9 dari 10 case selesai dalam waktu ini'],
    [
      'Mengikuti varian utama',
      formatPercent(kpi.main_variant_percentage),
      `${formatInteger(kpi.main_variant_cases)} case`,
    ],
    [
      'Case menyimpang',
      formatInteger(kpi.deviating_cases),
      `${formatPercent(kpi.deviating_percentage)} dari semua case`,
    ],
  ]
  if (kpi.value) {
    const { column, total, mean, cases_without_value: empty } = kpi.value
    tiles.push([
      `Total ${column}`,
      formatInteger(total),
      `rata-rata ${formatInteger(mean)} per case` +
        (empty ? `, ${formatInteger(empty)} case tanpa nilai` : ''),
    ])
  }
  return (
    <AnalysisCard title="Ringkasan KPI" insight={kpi.insight} note={kpi.note}>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        {tiles.map(([label, value, detail]) => (
          <div key={label} className="rounded-lg bg-canvas px-3.5 py-3">
            <dt className="text-muted [overflow-wrap:anywhere]">{label}</dt>
            <dd className="text-3xl font-semibold max-wide:text-2xl">{value}</dd>
            <dd className="text-sm text-muted">{detail}</dd>
          </div>
        ))}
      </dl>
    </AnalysisCard>
  )
}
