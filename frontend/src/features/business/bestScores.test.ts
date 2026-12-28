import { describe, expect, it } from 'vitest'
import type { ModelQuality } from '../../api/types'
import { bestScores } from './bestScores'

const model = (overrides: Partial<ModelQuality>): ModelQuality => ({
  name: 'model',
  fitness: 1,
  fitting_cases: 100,
  precision: 1,
  sound: true,
  note: null,
  ...overrides,
})

const asArrays = (result: ReturnType<typeof bestScores>) =>
  Object.fromEntries(Object.entries(result).map(([key, rows]) => [key, [...rows].sort()]))

describe('nilai terbaik per kolom', () => {
  it('dataset asuransi: Heuristic default unggul, slider seri untuk fitness', () => {
    const models = [
      model({ fitness: 0.875, fitting_cases: 0, precision: 0.811, sound: false }),
      model({ fitness: 0.996, fitting_cases: 97.55, precision: 1, sound: true }),
      model({ fitness: 0.998, fitting_cases: 97.55, precision: 1, sound: false }),
    ]
    expect(asArrays(bestScores(models))).toEqual({
      fitness: [2],
      fitting_cases: [1, 2],
      precision: [1, 2],
      sound: [1],
    })
  })

  it('semua sama: tidak ada yang disorot', () => {
    expect(asArrays(bestScores([model({}), model({}), model({})]))).toEqual({
      fitness: [],
      fitting_cases: [],
      precision: [],
      sound: [],
    })
  })

  it('selisih yang tidak terlihat di tabel dianggap seri', () => {
    const models = [model({ fitness: 0.99561 }), model({ fitness: 0.99639 }), model({ fitness: 0.9 })]
    expect([...bestScores(models).fitness].sort()).toEqual([0, 1])
  })

  it('nilai yang tidak bisa dihitung tidak pernah terbaik', () => {
    const models = [
      model({ fitness: null, fitting_cases: null, precision: null, sound: null }),
      model({ fitness: 0.5, sound: false }),
    ]
    const best = bestScores(models)
    expect([...best.fitness]).toEqual([1])
    expect([...best.sound]).toEqual([])
  })
})
