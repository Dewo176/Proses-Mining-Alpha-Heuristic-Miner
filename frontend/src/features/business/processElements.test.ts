import { describe, expect, it } from 'vitest'
import type { Duration, Waiting, WaitingTransition } from '../../api/types'
import { heatColor, processElements, sortTransitions, transitionId } from './processElements'

const duration = (days: number): Duration => ({ seconds: days * 86400, text: `${days} hari` })

function transition(source: string, target: string, days: number, count = 10): WaitingTransition {
  return {
    source,
    target,
    count,
    median: duration(days),
    p90: duration(days * 2),
    mean: duration(days),
    share_of_time: 0,
    frequent: true,
    heat: days / 10,
  }
}

const SLOW = transition('A', 'B', 10, 5)
const FAST = transition('B', 'C', 0, 20)
const MIDDLE = transition('A', 'C', 5, 1)

describe('heatColor', () => {
  it('bergerak dari hijau lewat kuning ke merah', () => {
    expect(heatColor(0)).toBe('rgb(21, 128, 61)')
    expect(heatColor(0.5)).toBe('rgb(202, 138, 4)')
    expect(heatColor(1)).toBe('rgb(185, 28, 28)')
  })

  it('tidak keluar dari rentang warna', () => {
    expect(heatColor(-1)).toBe(heatColor(0))
    expect(heatColor(3)).toBe(heatColor(1))
  })
})

describe('sortTransitions', () => {
  const all = [FAST, SLOW, MIDDLE]
  it.each([
    ['median', true, [SLOW, MIDDLE, FAST]],
    ['median', false, [FAST, MIDDLE, SLOW]],
    ['count', true, [FAST, SLOW, MIDDLE]],
    ['name', false, [SLOW, MIDDLE, FAST]],
  ] as const)('mengurutkan menurut %s (menurun: %s)', (key, descending, expected) => {
    expect(sortTransitions(all, key, descending)).toEqual(expected)
    expect(all).toEqual([FAST, SLOW, MIDDLE])
  })
})

describe('processElements', () => {
  const waiting: Waiting = {
    activities: ['A', 'B', 'C', 'Sendiri'].map((name) => ({ name, events: 30000 })),
    transitions: [SLOW, FAST, MIDDLE],
    total: 3,
    bottlenecks: [{ source: 'A', target: 'B', explanation: '' }],
    insight: '',
    note: '',
  }

  it('menggambar semua aktivitas dan hanya arc yang diminta', () => {
    const elements = processElements(waiting, [SLOW, FAST])
    const nodes = elements.filter((element) => element.group === 'nodes')
    const edges = elements.filter((element) => element.group === 'edges')
    expect(nodes.map((node) => node.data.id)).toEqual(['A', 'B', 'C', 'Sendiri'])
    expect(edges.map((edge) => [edge.data.label, edge.classes])).toEqual([
      ['10 hari', 'bottleneck'],
      ['0 hari', ''],
    ])
    expect(edges[1].data.width).toBeGreaterThan(edges[0].data.width)
  })

  it('id arc tidak bentrok walau nama aktivitas memuat tanda panah', () => {
    expect(transitionId({ source: 'a → b', target: 'c' })).not.toBe(
      transitionId({ source: 'a', target: 'b → c' }),
    )
  })
})
