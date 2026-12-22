import { useState } from 'react'
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Variant, Variants } from '../../api/types'
import { formatInteger, formatPercent } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'
import { barChartHeight, tooltip, useChartColors } from './chart'

const MAX_BARS = 10
/** Di atas ini batang varian utama membuat batang lainnya tidak terlihat. */
const DOMINANT = 80

const VariantTooltip = tooltip<Variant>((variant) => ({
  title: `Varian ${variant.number}`,
  lines: [
    `${formatInteger(variant.cases)} case (${formatPercent(variant.percentage)})`,
    `Median durasi ${variant.median_duration.text}`,
  ],
}))

export function VariantsCard({ variants }: { variants: Variants }) {
  const chart = useChartColors()
  const { items, total, insight } = variants
  const [selected, setSelected] = useState(1)
  const main = items[0]
  const isDominant = main.percentage >= DOMINANT && items.length > 1
  const [withMain, setWithMain] = useState(!isDominant)
  const candidates = withMain ? items : items.slice(1)
  const bars = candidates.slice(0, MAX_BARS)

  return (
    <AnalysisCard
      title="Analisis varian"
      insight={insight}
      note={
        total > items.length
          ? `Ditampilkan ${formatInteger(items.length)} varian tersering dari ${formatInteger(total)}.`
          : null
      }
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="font-semibold">
            Jumlah case per varian
            {candidates.length > MAX_BARS && ` (${MAX_BARS} teratas)`}
          </h3>
          {isDominant && (
            <label className="mt-1 mb-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={withMain}
                onChange={(event) => setWithMain(event.target.checked)}
              />
              Sertakan varian 1 ({formatInteger(main.cases)} case); batang lain jadi hampir tidak
              terlihat
            </label>
          )}
          <ResponsiveContainer width="100%" height={barChartHeight(bars.length)}>
            <BarChart data={bars} layout="vertical" margin={{ left: 8, right: 64 }}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="number"
                width={84}
                interval={0}
                tick={chart.tick}
                tickFormatter={(number) => `Varian ${number}`}
                axisLine={{ stroke: chart.axis }}
                tickLine={false}
              />
              <Tooltip content={<VariantTooltip />} cursor={{ fill: chart.grid, opacity: 0.5 }} />
              <Bar
                dataKey="cases"
                maxBarSize={22}
                radius={[0, 4, 4, 0]}
                isAnimationActive={false}
                className="cursor-pointer"
                onClick={(_, index) => setSelected(bars[index].number)}
              >
                {bars.map(({ number }) => (
                  <Cell key={number} fill={number === selected ? chart.mark : chart.markSoft} />
                ))}
                <LabelList
                  dataKey="cases"
                  position="right"
                  formatter={(value) => formatInteger(Number(value))}
                  fill={chart.ink}
                  fontSize={14}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <VariantTable items={items} selected={selected} onSelect={setSelected} />
      </div>
      <ActivitySequence variant={items[selected - 1]} main={main} />
    </AnalysisCard>
  )
}

interface TableProps {
  items: Variant[]
  selected: number
  onSelect: (number: number) => void
}

function VariantTable({ items, selected, onSelect }: TableProps) {
  return (
    <div className="max-h-96 overflow-auto rounded-md border border-line">
      <table aria-label="Tabel varian" className="w-full text-right tabular-nums">
        <thead className="sticky top-0 bg-subtle text-sm">
          <tr>
            <th className="px-3 py-1.5 text-left">Varian</th>
            <th className="px-3 py-1.5">Case</th>
            <th className="px-3 py-1.5">Persentase</th>
            <th className="px-3 py-1.5">Kumulatif</th>
            <th className="px-3 py-1.5">Median durasi</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.number}
              onClick={() => onSelect(item.number)}
              className={`cursor-pointer border-t border-line ${
                item.number === selected ? 'bg-accent-soft' : 'hover:bg-subtle'
              }`}
            >
              <td className="px-3 py-1 text-left">
                <button
                  aria-pressed={item.number === selected}
                  className="font-semibold whitespace-nowrap text-accent underline"
                >
                  Varian {item.number}
                </button>
              </td>
              <td className="px-3 py-1">{formatInteger(item.cases)}</td>
              <td className="px-3 py-1">{formatPercent(item.percentage)}</td>
              <td className="px-3 py-1">{formatPercent(item.cumulative_percentage)}</td>
              <td className="px-3 py-1 whitespace-nowrap">{item.median_duration.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ActivitySequence({ variant, main }: { variant: Variant; main: Variant }) {
  return (
    <div aria-live="polite">
      <h3 className="font-semibold">Urutan aktivitas varian {variant.number}</h3>
      <ol aria-label="Urutan aktivitas" className="mt-2 flex flex-wrap items-center gap-y-2">
        {variant.activities.map((activity, index) => (
          <li key={index} className="flex items-center">
            {index > 0 && (
              <span aria-hidden className="px-1.5 text-muted">
                →
              </span>
            )}
            <span
              className={`rounded-md border px-3 py-1 ${
                activity === main.activities[index]
                  ? 'border-line'
                  : 'border-accent bg-accent-soft font-semibold'
              }`}
            >
              {activity}
            </span>
          </li>
        ))}
      </ol>
      {variant.number !== 1 && (
        <p className="mt-1.5 text-sm text-muted">
          Kotak biru: posisinya berbeda dari varian utama.
        </p>
      )}
    </div>
  )
}
