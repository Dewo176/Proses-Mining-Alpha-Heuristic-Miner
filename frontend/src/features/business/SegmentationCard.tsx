import { useState } from 'react'
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Segment, SegmentColumn, Segmentation } from '../../api/types'
import { durationUnit, formatDecimal, formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'
import { barChartHeight, tooltip, useChartColors } from './chart'

const SegmentTooltip = tooltip<Segment>((segment) => ({
  title: segment.value,
  lines: [
    `${formatInteger(segment.cases)} case (${formatPercent(segment.percentage)})`,
    `Median durasi ${segment.median_duration.text}`,
    `Mengikuti varian utama ${formatPercent(segment.main_variant_percentage)}`,
  ],
}))

export function SegmentationCard({ segmentation }: { segmentation: Segmentation }) {
  const { columns, skipped, value_column: valueColumn, insight } = segmentation
  const automation = columns.find((column) => column.automation)
  const others = columns.filter((column) => !column.automation)
  const [selected, setSelected] = useState(others[0]?.column)
  const other = others.find(({ column }) => column === selected)

  return (
    <AnalysisCard title="Segmentasi" insight={insight}>
      {automation && (
        <div className="rounded-lg border-2 border-accent p-4">
          <h3 className="mb-2 text-lg font-semibold">Mesin atau manusia ({automation.column})</h3>
          <SegmentDetail column={automation} valueColumn={valueColumn} />
        </div>
      )}
      {other && (
        <div>
          <div role="group" aria-label="Kolom pembanding" className="mb-3 flex flex-wrap gap-2">
            {others.map(({ column }) => (
              <button
                key={column}
                aria-pressed={column === selected}
                onClick={() => setSelected(column)}
                className={column === selected ? 'btn-primary' : 'btn'}
              >
                {column}
              </button>
            ))}
          </div>
          <p className="mb-2">{other.insight}</p>
          <SegmentDetail column={other} valueColumn={valueColumn} />
        </div>
      )}
      {skipped.length > 0 && (
        <div>
          <h3 className="font-semibold">Kolom yang tidak dibandingkan</h3>
          <ul aria-label="Kolom yang tidak dibandingkan" className="ml-5 list-disc text-muted">
            {skipped.map(({ name, note }) => (
              <li key={name}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </AnalysisCard>
  )
}

interface Metric {
  name: string
  valueOf: (segment: Segment) => number | null
  format: (value: number) => string
}

function metricsOf(segments: Segment[], valueColumn: string | null): Metric[] {
  const unit = durationUnit(Math.max(...segments.map((s) => s.median_duration.seconds)))
  const metrics: Metric[] = [
    {
      name: 'Median durasi',
      valueOf: (s) => s.median_duration.seconds / unit.seconds,
      format: (value) => `${formatDecimal(value, 1)} ${unit.name}`,
    },
    { name: 'Jumlah case', valueOf: (s) => s.cases, format: formatInteger },
    {
      name: 'Mengikuti varian utama',
      valueOf: (s) => s.main_variant_percentage,
      format: formatPercent,
    },
  ]
  if (valueColumn) {
    metrics.push({
      name: `Rata-rata ${valueColumn}`,
      valueOf: (s) => s.mean_value,
      format: formatInteger,
    })
  }
  return metrics
}

interface DetailProps {
  column: SegmentColumn
  valueColumn: string | null
}

function SegmentDetail({ column, valueColumn }: DetailProps) {
  const chart = useChartColors()
  const [metricIndex, setMetricIndex] = useState(0)
  const { segments } = column
  const metrics = metricsOf(segments, valueColumn)
  const metric = metrics[metricIndex]
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div>
        <label className="mb-1 flex items-center gap-2">
          Grafik
          <select
            value={metricIndex}
            onChange={(event) => setMetricIndex(Number(event.target.value))}
            className="rounded-md border border-line bg-surface px-2 py-1 font-semibold"
          >
            {metrics.map(({ name }, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <ResponsiveContainer width="100%" height={barChartHeight(segments.length)}>
          <BarChart data={segments} layout="vertical" margin={{ left: 8, right: 84 }}>
            <XAxis type="number" domain={[0, 'dataMax']} hide />
            <YAxis
              type="category"
              dataKey="value"
              width={130}
              interval={0}
              tick={chart.tick}
              axisLine={{ stroke: chart.axis }}
              tickLine={false}
            />
            <Tooltip content={<SegmentTooltip />} cursor={{ fill: chart.grid, opacity: 0.5 }} />
            <Bar
              dataKey={metric.valueOf}
              fill={chart.mark}
              maxBarSize={22}
              radius={[0, 4, 4, 0]}
              isAnimationActive={false}
            >
              <LabelList
                position="right"
                formatter={(value) => metric.format(Number(value))}
                fill={chart.ink}
                fontSize={14}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <SegmentTable column={column} valueColumn={valueColumn} />
    </div>
  )
}

function SegmentTable({ column, valueColumn }: DetailProps) {
  return (
    <div className="overflow-auto rounded-md border border-line">
      <table aria-label={`Segmentasi ${column.column}`} className="w-full text-right tabular-nums">
        <thead className="bg-subtle text-sm">
          <tr>
            <th className="px-3 py-1.5 text-left">{column.column}</th>
            <th className="px-3 py-1.5">Case</th>
            <th className="px-3 py-1.5">Median durasi</th>
            <th className="px-3 py-1.5">Ikut varian utama</th>
            {valueColumn && <th className="px-3 py-1.5">Rata-rata {valueColumn}</th>}
          </tr>
        </thead>
        <tbody>
          {column.segments.map((segment) => (
            <tr key={segment.value} className="border-t border-line">
              <td className="px-3 py-1 text-left font-semibold">{segment.value}</td>
              <td className="px-3 py-1">{formatInteger(segment.cases)}</td>
              <td className="px-3 py-1 whitespace-nowrap">{segment.median_duration.text}</td>
              <td className="px-3 py-1">{formatPercent(segment.main_variant_percentage)}</td>
              {valueColumn && (
                <td className="px-3 py-1">
                  {segment.mean_value === null ? '–' : formatInteger(segment.mean_value)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
