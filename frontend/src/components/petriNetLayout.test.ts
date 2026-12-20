import { describe, expect, it } from 'vitest'
import cytoscape from 'cytoscape'
import { layOut } from './graphView'
import {
  collidingLabels,
  countCrossings,
  exportScale,
  layoutSpacing,
  pdfScale,
  type Box,
} from './petriNetLayout'
import './petriNetStyle'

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

it('menggambar model L1 tanpa arc yang bersilangan', () => {
  const arcs = 'i-a a-p1 a-p2 p1-b p1-e p2-c p2-e b-p3 e-p3 c-p4 e-p4 p3-d p4-d d-o'
    .split(' ')
    .map((arc) => arc.split('-'))
  const nodes = ['i', 'o', 'p1', 'p2', 'p3', 'p4', 'a', 'b', 'c', 'd', 'e']
  const cy = cytoscape({
    headless: true,
    styleEnabled: true,
    elements: [
      ...nodes.map((id) => ({ data: { id } })),
      ...arcs.map(([source, target]) => ({ data: { source, target } })),
    ],
    style: [{ selector: 'node', style: { width: 100, height: 100 } }],
  })
  layOut(cy)
  const lines = cy
    .edges()
    .map((edge): [cytoscape.Position, cytoscape.Position] => [
      edge.source().position(),
      edge.target().position(),
    ])
  expect(lines).toHaveLength(14)
  expect(countCrossings(lines)).toBe(0)
  cy.destroy()
})

it('menghitung persilangan, tetapi bukan ujung yang sama', () => {
  const [a, b, c, d] = [[0, 0], [10, 10], [0, 10], [10, 0]].map(([x, y]) => ({ x, y }))
  expect(countCrossings([[a, b], [c, d]])).toBe(1)
  expect(countCrossings([[a, b], [a, d], [c, b]])).toBe(0)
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
