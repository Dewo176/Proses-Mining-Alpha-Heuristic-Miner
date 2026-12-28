import { describe, expect, it } from 'vitest'
import type { MinerResult } from '../api/types'
import alpha from '../test/fixtures/alpha-l1.json'
import heuristic from '../test/fixtures/heuristic-xor.json'
import {
  appearedIds,
  dependencyHighlight,
  ghostOffsets,
  isShown,
  netIds,
  shownIds,
} from './petriNetReveal'

const alphaResult = alpha as unknown as MinerResult
const heuristicResult = heuristic as unknown as MinerResult
const revealOf = (result: MinerResult, id: string) =>
  result.steps.find((step) => step.id === id)!.reveal

describe('model tumbuh', () => {
  const all = netIds(alphaResult.petri_net)

  it('null berarti model lengkap, tanpa arc dependency graph', () => {
    expect(isShown(null, 't_a', all)).toBe(true)
    expect(isShown(null, 'dep_t_a_t_b', all)).toBe(false)
    expect(isShown(new Set(['t_a']), 'p1', all)).toBe(false)
  })

  it('Alpha: transition dulu, lalu place, lalu arc', () => {
    const empty = shownIds(revealOf(alphaResult, 'event_log'))
    const transitions = shownIds(revealOf(alphaResult, 'activity_sets'))
    const places = shownIds(revealOf(alphaResult, 'places'))
    const arcs = shownIds(revealOf(alphaResult, 'arcs'))
    expect(empty!.size).toBe(0)
    expect(appearedIds(empty, transitions, all).sort()).toEqual(['t_a', 't_b', 't_c', 't_d', 't_e'])
    expect(appearedIds(transitions, places, all)).toHaveLength(alphaResult.petri_net.places.length)
    expect(appearedIds(places, arcs, all)).toHaveLength(alphaResult.petri_net.arcs.length)
    // Langkah sesudah F_L sudah lengkap: tidak ada yang baru.
    expect(appearedIds(arcs, null, all)).toEqual([])
    // Kembali ke langkah awal juga tidak memunculkan apa pun.
    expect(appearedIds(arcs, transitions, all)).toEqual([])
  })

  it('Heuristic: dependency graph lalu petri net lengkap', () => {
    const net = heuristicResult.petri_net
    const allHeuristic = netIds(net)
    const selection = revealOf(heuristicResult, 'arc_selection')
    const conversion = revealOf(heuristicResult, 'conversion')
    const appeared = appearedIds(shownIds(selection), shownIds(conversion), allHeuristic)
    expect(appeared.sort()).toEqual(
      [...allHeuristic].filter((id) => !selection.transitions.includes(id)).sort(),
    )
    expect(appeared.some((id) => id.startsWith('dep_'))).toBe(false)
    expect(selection.dependency_arcs.map((arc) => arc.id)).toContain('dep_a_b')
    expect(conversion.removed_silents.map((silent) => silent.place).sort()).toEqual([
      'sink',
      'source',
    ])
  })

  it('sorotan arc petri net dipetakan ke arc dependency', () => {
    const selection = revealOf(heuristicResult, 'arc_selection')
    const step = heuristicResult.steps.find((s) => s.id === 'arc_selection')!
    expect(
      dependencyHighlight(selection.dependency_arcs, step.highlight, heuristicResult.petri_net),
    ).toEqual(['dep_a_b', 'dep_a_d', 'dep_b_c', 'dep_d_c'])
    expect(
      dependencyHighlight(
        selection.dependency_arcs,
        { places: [], transitions: [], arcs: ['t_a->p1', 'p2->t_b'] },
        heuristicResult.petri_net,
      ),
    ).toEqual(['dep_a_b'])
    expect(
      dependencyHighlight(
        selection.dependency_arcs,
        { places: [], transitions: [], arcs: [] },
        heuristicResult.petri_net,
      ),
    ).toEqual([])
  })

  it('τ yang dihapus di place yang sama diberi jarak', () => {
    expect(ghostOffsets(1)).toEqual([0])
    expect(ghostOffsets(3)).toEqual([-28, 0, 28])
  })
})
