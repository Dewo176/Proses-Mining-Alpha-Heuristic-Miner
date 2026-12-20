import cytoscape from 'cytoscape'
import { describe, expect, it } from 'vitest'
import type { MinerResult } from '../api/types'
import alphaL1 from '../test/fixtures/alpha-l1.json'
import heuristicXor from '../test/fixtures/heuristic-xor.json'
import { arcWidth, toElements } from './petriNetElements'

const alphaNet = (alphaL1 as MinerResult).petri_net
const heuristicNet = (heuristicXor as MinerResult).petri_net

const load = (net: typeof alphaNet) => cytoscape({ headless: true, elements: toElements(net) })

describe('toElements', () => {
  it('mempertahankan semua id supaya highlight dari backend cocok', () => {
    for (const result of [alphaL1, heuristicXor] as MinerResult[]) {
      const { places, transitions, arcs } = result.petri_net
      const cy = load(result.petri_net)
      const ids = [...places, ...transitions, ...arcs].map((element) => element.id)
      expect(cy.elements().map((element) => element.id())).toEqual(ids)
      const mentioned = result.warnings.map((warning) => warning.related)
      for (const highlight of [...result.steps.map((step) => step.highlight), ...mentioned]) {
        const highlighted = [...highlight.places, ...highlight.transitions, ...highlight.arcs]
        expect(highlighted.filter((id) => cy.getElementById(id).empty())).toEqual([])
      }
    }
  })

  it('membedakan source, sink, dan place biasa', () => {
    const cy = load(alphaNet)
    expect(cy.$('.source').map((n) => n.id())).toEqual(['i_L'])
    expect(cy.$('.sink').map((n) => n.id())).toEqual(['o_L'])
    expect(cy.$('.place.normal').length).toBe(4)
  })

  it('memberi label alias, nama, dan frekuensi pada transition', () => {
    const [element] = toElements({
      places: [],
      transitions: [
        { id: 't_a', alias: 'a', label: 'Assign Claim', frequency: 30000, silent: false },
      ],
      arcs: [],
    })
    expect(element.data.label).toBe('a\nAssign Claim')
    expect(decodeURIComponent(element.data.frequencyImage)).toContain('30.000×')
  })

  it('tidak memberi label pada silent transition', () => {
    const silent = load(heuristicNet).$('.silent')
    expect(silent.length).toBe(4)
    expect(silent.filter('[label]').length).toBe(0)
  })

  it('menulis dependency sekali saja untuk setiap arc di dependency graph', () => {
    const labels = load(heuristicNet)
      .edges()
      .map((edge) => edge.data('label'))
      .filter(Boolean)
    expect(labels.sort()).toEqual(['0,909', '0,909', '0,968', '0,968'])
    expect(load(alphaNet).edges('[label != ""]').length).toBe(0)
  })

  it('membuat arc yang lebih sering lebih tebal', () => {
    const cy = load(heuristicNet)
    const width = (frequency: number) =>
      cy.getElementById(heuristicNet.arcs.find((arc) => arc.frequency === frequency)!.id).data('width')
    expect(width(40)).toBeGreaterThan(width(30))
    expect(width(30)).toBeGreaterThan(width(10))
    expect(arcWidth(null, 100)).toBeGreaterThan(0)
  })
})
