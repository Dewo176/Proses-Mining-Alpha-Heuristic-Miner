const integerFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** 30000 → "30.000" */
export function formatInteger(value: number): string {
  return integerFormat.format(value)
}

/** 0.987 → "0,987" */
export function formatDecimal(value: number, digits = 3): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

/** Seperti formatDecimal, dengan tanda ≈ bila dibulatkan ke 1 (sama dengan backend). */
export function formatDependency(value: number): string {
  const roundedToOne = Math.abs(value) < 1 && Math.abs(value).toFixed(3) === '1.000'
  return (roundedToOne ? '≈' : '') + formatDecimal(value)
}

/** Angka di tabel: bilangan bulat dengan titik ribuan, pecahan dengan koma. */
export function formatNumber(value: number): string {
  return Number.isInteger(value) ? formatInteger(value) : formatDecimal(value)
}

export function formatDateRange(start: string, end: string): string {
  const [from, to] = [start, end].map((date) => dateFormat.format(new Date(date)))
  return from === to ? from : `${from} – ${to}`
}
