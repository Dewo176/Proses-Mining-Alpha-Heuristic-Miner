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

/** 97.55 → "97,55%". Yang sangat kecil tidak ditulis 0,00%. */
export function formatPercent(value: number): string {
  return value > 0 && value < 0.01 ? '<0,01%' : `${formatDecimal(value, 2)}%`
}

const monthFormat = new Intl.DateTimeFormat('id-ID', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "2020-09" → "Sep 2020" */
export function formatMonth(month: string): string {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`))
}

/** Satuan sumbu grafik yang cocok untuk durasi terlama di grafik itu. */
export function durationUnit(maxSeconds: number): { name: string; seconds: number } {
  if (maxSeconds >= 2 * 86400) return { name: 'hari', seconds: 86400 }
  if (maxSeconds >= 3600) return { name: 'jam', seconds: 3600 }
  if (maxSeconds >= 60) return { name: 'menit', seconds: 60 }
  return { name: 'detik', seconds: 1 }
}

export function formatDateRange(start: string, end: string): string {
  const [from, to] = [start, end].map((date) => dateFormat.format(new Date(date)))
  return from === to ? from : `${from} – ${to}`
}
