import { describe, expect, it } from 'vitest'
import type { ReplayEvent, ReplayTotals } from '../../api/types'
import { buildTimeline, DURATION, frameAt, nextStop } from './timeline'

function totals(produced: number, consumed: number, missing = 0, remaining = 0): ReplayTotals {
  return { produced, consumed, missing, remaining }
}

function event(partial: Partial<ReplayEvent> & Pick<ReplayEvent, 'kind' | 'totals'>): ReplayEvent {
  return {
    transition: null,
    silent: false,
    activity: null,
    consumed: [],
    produced: [],
    missing: [],
    remaining: [],
    explanation: '',
    ...partial,
  }
}

const start = event({ kind: 'start', produced: ['source'], totals: totals(1, 0) })

// Model source → a → p1 → b → sink, varian "a b": cocok penuh.
const FITTING = [
  start,
  event({ kind: 'fire', transition: 't_a', consumed: ['source'], produced: ['p1'], totals: totals(2, 1) }),
  event({ kind: 'fire', transition: 't_b', consumed: ['p1'], produced: ['sink'], totals: totals(3, 2) }),
  event({ kind: 'end', consumed: ['sink'], totals: totals(3, 3) }),
]

// Varian "b a" pada model yang sama: b dipaksa, token a tertinggal di p1.
const UNFIT = [
  start,
  event({
    kind: 'fire',
    transition: 't_b',
    consumed: ['p1'],
    produced: ['sink'],
    missing: ['p1'],
    totals: totals(2, 1, 1),
  }),
  event({ kind: 'fire', transition: 't_a', consumed: ['source'], produced: ['p1'], totals: totals(3, 2, 1) }),
  event({ kind: 'end', consumed: ['sink'], remaining: ['p1'], totals: totals(3, 3, 1, 1) }),
]

describe('buildTimeline', () => {
  it('memecah kejadian menjadi fase berurutan', () => {
    const timeline = buildTimeline(FITTING)
    expect(timeline.phases.map((p) => p.kind)).toEqual([
      'appear',
      'ready',
      'consume',
      'produce',
      'ready',
      'consume',
      'produce',
      'finish',
    ])
    expect(timeline.duration).toBe(
      timeline.phases.reduce((sum, phase) => sum + phase.duration, 0),
    )
    expect(timeline.eventEnds).toHaveLength(FITTING.length)
    expect(timeline.finalTokens).toEqual([])
    expect(timeline.totals).toEqual(totals(3, 3))
  })

  it('menggerakkan token di sepanjang arc input lalu output', () => {
    const [, ready, consume, produce] = buildTimeline(FITTING).phases
    expect(ready.glow).toBe('t_a')
    expect(ready.still).toEqual([{ place: 'source', kind: 'normal' }])
    expect(consume.moving).toEqual([{ edge: 'source->t_a', kind: 'normal' }])
    expect(consume.still).toEqual([])
    expect(produce.moving).toEqual([{ edge: 't_a->p1', kind: 'normal' }])
  })

  it('angka berubah tepat pada fasenya dan sama dengan backend di akhir', () => {
    const phases = buildTimeline(UNFIT).phases
    const force = phases.find((p) => p.kind === 'force')!
    expect(force.changed).toEqual(['missing'])
    expect(force.totals).toEqual(totals(1, 0, 1))
    expect(force.appearing).toEqual([{ place: 'p1', kind: 'forced' }])
    const consume = phases[phases.indexOf(force) + 2]
    expect(consume.kind).toBe('consume')
    // Token yang dipaksa itulah yang diambil b.
    expect(consume.moving).toEqual([{ edge: 'p1->t_b', kind: 'forced' }])
    expect(consume.changed).toEqual(['consumed'])
    const last = phases[phases.length - 1]
    expect(last.kind).toBe('remaining')
    expect(last.changed).toEqual(['remaining'])
    expect(last.totals).toEqual(totals(3, 3, 1, 1))
  })

  it('token yang tertinggal ditandai di akhir', () => {
    const timeline = buildTimeline(UNFIT)
    expect(timeline.finalTokens).toEqual([{ place: 'p1', kind: 'remaining' }])
    const finish = timeline.phases.find((p) => p.kind === 'finish')!
    expect(finish.vanishing).toEqual([{ place: 'sink', kind: 'normal' }])
  })

  it('place akhir yang kosong diisi token dipaksa lalu diambil', () => {
    const events = [
      start,
      event({ kind: 'end', consumed: [], missing: ['sink'], remaining: ['source'], totals: totals(1, 1, 1, 1) }),
    ]
    const kinds = buildTimeline(events).phases.map((p) => p.kind)
    expect(kinds).toEqual(['appear', 'force', 'finish', 'remaining'])
  })

  it('transition τ berjalan lebih cepat', () => {
    const silent = [
      start,
      event({ kind: 'fire', transition: 'tau_1', silent: true, consumed: ['source'], produced: ['p1'], totals: totals(2, 1) }),
    ]
    const ready = buildTimeline(silent).phases[1]
    expect(ready.duration).toBeLessThan(DURATION.ready)
  })
})

describe('frameAt dan nextStop', () => {
  const timeline = buildTimeline(FITTING)

  it('mulai dari fase pertama dan selesai di akhir', () => {
    expect(frameAt(timeline, 0)).toMatchObject({ phase: timeline.phases[0], progress: 0, done: false })
    const half = timeline.phases[1].start + timeline.phases[1].duration / 2
    expect(frameAt(timeline, half)).toMatchObject({ phase: timeline.phases[1], progress: 0.5 })
    expect(frameAt(timeline, timeline.duration)).toMatchObject({ phase: null, done: true })
  })

  it('langkah maju berhenti di akhir setiap kejadian', () => {
    const stops: number[] = []
    let time = 0
    while (time < timeline.duration) {
      time = nextStop(timeline, time)
      stops.push(time)
    }
    expect(stops).toHaveLength(FITTING.length)
    // Kejadian yang baru selesai masih menjadi kejadian yang tampil.
    expect(frameAt(timeline, stops[0]).phase?.event).toBe(0)
    expect(frameAt(timeline, stops[1]).phase?.event).toBe(1)
    expect(stops[stops.length - 1]).toBe(timeline.duration)
  })
})
