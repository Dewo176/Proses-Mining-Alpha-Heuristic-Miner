import { describe, expect, it } from 'vitest'
import { collidingLabels, exportScale, layoutSpacing, pdfScale, type Box } from './petriNetLayout'

const box = (x: number, y: number, width = 10, height = 10): Box => ({
  x1: x,
  y1: y,
  x2: x + width,
  y2: y + height,
})

describe('collidingLabels', () => {
  it('menyembunyikan label yang menimpa node', () => {
    expect([...collidingLabels([box(5, 5), box(50, 50)], [box(0, 0)])]).toEqual([0])
  })

  it('mempertahankan label yang lebih dulu bila dua label bertabrakan', () => {
    expect([...collidingLabels([box(0, 0), box(5, 0), box(12, 0)], [])]).toEqual([1])
  })

  it('tidak menganggap kotak yang hanya bersentuhan sebagai tabrakan', () => {
    expect(collidingLabels([box(0, 0), box(10, 0)], [box(0, 10)]).size).toBe(0)
  })
})

it('memberi ruang lebih pada net bercabang daripada net kecil', () => {
  const [small, branching] = [layoutSpacing(25), layoutSpacing(60)]
  expect(branching.nodeSep).toBeGreaterThan(small.nodeSep)
  expect(branching.edgeSep).toBeGreaterThan(small.edgeSep)
})

it('mengecilkan gambar ekspor hanya bila petri net sangat besar', () => {
  expect(exportScale(2000, 400)).toBe(3)
  for (const [width, height] of [[10_000, 10_000], [40_000, 100]]) {
    const scale = exportScale(width, height)
    expect(width * scale * height * scale).toBeLessThanOrEqual(50_000_000)
    expect(width * scale).toBeLessThanOrEqual(16_000)
  }
})

it('menghitung skala PDF dari orientasi yang paling menguntungkan', () => {
  const [wide, tall] = [pdfScale(2000, 500), pdfScale(500, 2000)]
  expect(wide).toBeCloseTo((265 / 25.4) * 72 / 2000)
  expect(tall).toBeCloseTo((231 / 25.4) * 72 / 2000)
})
