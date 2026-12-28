import type { ModelQuality } from '../../api/types'

export type Metric = 'fitness' | 'fitting_cases' | 'precision' | 'sound'

/** Pembulatan sama dengan yang tampil di tabel, supaya sorotan tidak membingungkan. */
const DIGITS: Record<Exclude<Metric, 'sound'>, number> = {
  fitness: 3,
  fitting_cases: 2,
  precision: 3,
}

/**
 * Baris (indeks) dengan nilai terbaik di setiap kolom. Semua yang seri ikut
 * disorot. Bila semua baris bernilai sama, tidak ada yang menonjol, jadi
 * tidak ada yang disorot. Nilai yang tidak bisa dihitung tidak pernah terbaik.
 */
export function bestScores(models: ModelQuality[]): Record<Metric, Set<number>> {
  const numeric = (metric: Exclude<Metric, 'sound'>) =>
    pickBest(models.map((model) => {
      const value = model[metric]
      return value === null ? null : Number(value.toFixed(DIGITS[metric]))
    }))
  return {
    fitness: numeric('fitness'),
    fitting_cases: numeric('fitting_cases'),
    precision: numeric('precision'),
    // "Tidak sound" tidak pernah disebut terbaik, walau hanya itu yang ada.
    sound: pickBest(models.map((model) => (model.sound ? 1 : null))),
  }
}

function pickBest(values: (number | null)[]): Set<number> {
  const known = values.filter((value): value is number => value !== null)
  if (!known.length) return new Set()
  const best = Math.max(...known)
  const winners = values.flatMap((value, index) => (value === best ? [index] : []))
  return winners.length === values.length ? new Set() : new Set(winners)
}
