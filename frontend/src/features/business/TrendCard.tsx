import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Trend } from '../../api/types'
import { durationUnit, formatInteger, formatMonth } from '../../lib/format'
import { AnalysisCard } from './AnalysisCard'
import { tooltip, useChartColors } from './chart'

type Month = Trend['months'][number]

const MonthTooltip = tooltip<Month>((month) => ({
  title: formatMonth(month.month),
  lines: [
    `${formatInteger(month.cases)} case`,
    month.median_duration ? `Median durasi ${month.median_duration.text}` : 'Tidak ada durasi',
  ],
}))

/** Dua grafik terpisah, karena satuannya berbeda (case dan waktu). */
export function TrendCard({ trend }: { trend: Trend }) {
  const { months, insight, note } = trend
  const unit = durationUnit(Math.max(...months.map((m) => m.median_duration?.seconds ?? 0)))
  return (
    <AnalysisCard title="Tren bulanan" insight={insight} note={note}>
      <div className="grid gap-5 lg:grid-cols-2">
        <MonthChart title="Jumlah case per bulan" months={months} valueOf={(m) => m.cases} />
        <MonthChart
          title={`Median durasi case per bulan (${unit.name})`}
          months={months}
          valueOf={(m) => m.median_duration && m.median_duration.seconds / unit.seconds}
        />
      </div>
    </AnalysisCard>
  )
}

interface ChartProps {
  title: string
  months: Month[]
  valueOf: (month: Month) => number | null
}

function MonthChart({ title, months, valueOf }: ChartProps) {
  const chart = useChartColors()
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={months} margin={{ top: 8, right: 24 }}>
          <CartesianGrid vertical={false} stroke={chart.grid} />
          <XAxis
            dataKey="month"
            tick={chart.tick}
            tickFormatter={formatMonth}
            minTickGap={28}
            axisLine={{ stroke: chart.axis }}
            tickLine={false}
          />
          {/* Mulai dari nol, supaya perubahan kecil tidak tampak dramatis. */}
          <YAxis
            domain={[0, 'auto']}
            width={56}
            tick={chart.tick}
            tickFormatter={(value) => formatInteger(value)}
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<MonthTooltip />} />
          <Line
            dataKey={valueOf}
            stroke={chart.mark}
            strokeWidth={2}
            dot={months.length <= 12 ? { r: 4, fill: chart.mark, strokeWidth: 0 } : false}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
