/** Ukuran, warna, dan tooltip yang sama untuk semua grafik Recharts. */

export const CHART = {
  mark: '#1d4ed8',
  markSoft: '#7c9ff0',
  grid: '#e2e8f0',
  axis: '#94a3b8',
  text: '#475569',
  ink: '#0f172a',
}

export const TICK = { fill: CHART.text, fontSize: 14 }

/** Tinggi grafik batang horizontal dengan jarak antarbatang yang tetap. */
export function barChartHeight(bars: number): number {
  return bars * 34 + 20
}

interface TooltipProps {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
}

/** `render` menerima baris data yang sedang ditunjuk. */
export function tooltip<Row>(render: (row: Row) => { title: string; lines: string[] }) {
  return function ChartTooltip({ active, payload }: TooltipProps) {
    const row = payload?.[0]?.payload as Row | undefined
    if (!active || !row) return null
    const { title, lines } = render(row)
    return (
      <div className="card px-3 py-2 text-sm shadow-lg">
        <p className="font-semibold">{title}</p>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    )
  }
}
