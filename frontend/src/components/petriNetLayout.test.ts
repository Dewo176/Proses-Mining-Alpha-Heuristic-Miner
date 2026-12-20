import { describe, expect, it } from 'vitest'
import { collidingLabels, layoutSpacing, type Box } from './petriNetLayout'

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
