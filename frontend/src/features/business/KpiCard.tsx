import type { ReactNode } from 'react'
import type { Kpi } from '../../api/types'
import { Term } from '../../components/Term'
import { CountUp } from '../../components/ui/count-up'
import { formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'

interface Tile {
  label: ReactNode
  key: string
  value: ReactNode
  detail: string
}

export function KpiCard({ kpi }: { kpi: Kpi }) {
  const tiles: Tile[] = [
    {
      key: 'cases',
      label: 'Jumlah case',
      value: <CountUp value={kpi.num_cases} format={formatInteger} />,
      detail: 'yang tercatat di event log',
    },
    {
      key: 'median',
      label: (
        <>
          <Term name="median">Median</Term> durasi case
        </>
      ),
      value: kpi.median_duration.text,
      detail: 'separuh case selesai lebih cepat',
    },
    {
      key: 'p90',
      label: (
        <>
          <Term name="p90">P90</Term> durasi case
        </>
      ),
      value: kpi.p90_duration.text,
      detail: '9 dari 10 case selesai dalam waktu ini',
    },
    {
      key: 'main',
      label: (
        <>
          Mengikuti <Term name="variant">varian</Term> utama
        </>
      ),
      value: <CountUp value={kpi.main_variant_percentage} format={formatPercent} />,
      detail: `${formatInteger(kpi.main_variant_cases)} case`,
    },
    {
      key: 'deviating',
      label: 'Case menyimpang',
      value: <CountUp value={kpi.deviating_cases} format={formatInteger} />,
      detail: `${formatPercent(kpi.deviating_percentage)} dari semua case`,
    },
  ]
  if (kpi.value) {
    const { column, total, mean, cases_without_value: empty } = kpi.value
    tiles.push({
      key: 'value',
      label: `Total ${column}`,
      value: <CountUp value={total} format={formatInteger} />,
      detail:
        `rata-rata ${formatInteger(mean)} per case` +
        (empty ? `, ${formatInteger(empty)} case tanpa nilai` : ''),
    })
  }
  return (
    <AnalysisCard title="Ringkasan KPI" insight={kpi.insight} note={kpi.note}>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
        {tiles.map(({ key, label, value, detail }) => (
          <div key={key} className="rounded-xl border border-line bg-surface px-4 py-4">
            <dt className="text-sm text-muted [overflow-wrap:anywhere]">{label}</dt>
            <dd className="mt-2 text-3xl font-semibold tabular-nums max-wide:text-2xl">
              {value}
            </dd>
            <dd className="mt-1 text-sm text-muted">{detail}</dd>
          </div>
        ))}
      </dl>
    </AnalysisCard>
  )
}
