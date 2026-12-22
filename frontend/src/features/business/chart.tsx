/** Ukuran, warna, dan tooltip yang sama untuk semua grafik Recharts. */
import { readToken, useTheme } from '../../lib/theme'

export interface ChartColors {
  /** Satu seri memakai satu warna: indigo utama. */
  mark: string
  markSoft: string
  grid: string
  axis: string
  text: string
  ink: string
}

/** Warna grafik dari token tema; ikut berubah saat tema diganti. */
export function useChartColors(): ChartColors & { tick: { fill: string; fontSize: number } } {
  const { theme } = useTheme()
  const colors = {
    mark: readToken('accent'),
    // Batang yang tidak dipilih: indigo yang lebih pudar, tetap terlihat di kedua tema.
    markSoft: theme === 'dark' ? '#3730a3' : '#a5b4fc',
    grid: readToken('line'),
    axis: readToken('line-strong'),
    text: readToken('muted'),
    ink: readToken('ink'),
  }
  return { ...colors, tick: { fill: colors.text, fontSize: 14 } }
}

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
      <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-lg">
        <p className="font-semibold">{title}</p>
        {lines.map((line) => (
          <p key={line} className="text-muted">
            {line}
          </p>
        ))}
      </div>
    )
  }
}
