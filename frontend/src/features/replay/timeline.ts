/**
 * Mengubah kejadian replay dari backend menjadi fase animasi berurutan.
 *
 * Fungsi murni: posisi token di layar dihitung `TokenOverlay` dari fase ini.
 */
import type { ReplayEvent, ReplayTotals } from '../../api/types'

export type TokenKind = 'normal' | 'forced' | 'remaining'

export interface Token {
  place: string
  kind: TokenKind
}

/** Token yang sedang berjalan di sepanjang arc. */
export interface MovingToken {
  edge: string
  kind: TokenKind
}

export type PhaseKind =
  | 'appear' // token awal muncul
  | 'force' // token missing dipaksa muncul
  | 'ready' // transition siap, menyala hijau
  | 'consume' // token berjalan dari place input ke transition
  | 'produce' // token berjalan dari transition ke place output
  | 'skip' // aktivitas tidak ada di model
  | 'finish' // token di place akhir diambil
  | 'remaining' // token tertinggal ditandai

export interface Phase {
  kind: PhaseKind
  /** Indeks kejadian di `events`. */
  event: number
  /** Dalam milidetik pada kecepatan 1×. */
  start: number
  duration: number
  /** Token yang diam selama fase ini. */
  still: Token[]
  /** Token yang muncul (membesar) selama fase ini. */
  appearing: Token[]
  /** Token yang menghilang (mengecil) selama fase ini. */
  vanishing: Token[]
  moving: MovingToken[]
  /** Transition yang menyala. */
  glow: string | null
  /** p, c, m, r yang ditampilkan selama fase ini. */
  totals: ReplayTotals
  /** Angka yang berubah pada fase ini, untuk disorot. */
  changed: (keyof ReplayTotals)[]
}

export interface Timeline {
  phases: Phase[]
  duration: number
  /** Akhir tiap kejadian, untuk tombol "Langkah maju". */
  eventEnds: number[]
  /** Token setelah replay selesai: hanya token yang tertinggal. */
  finalTokens: Token[]
  totals: ReplayTotals
}

/** Lama tiap fase pada kecepatan 1×. Transition τ dibuat lebih cepat. */
export const DURATION: Record<PhaseKind, number> = {
  appear: 500,
  force: 650,
  ready: 450,
  consume: 650,
  produce: 650,
  skip: 800,
  finish: 550,
  remaining: 900,
}
const SILENT_FACTOR = 0.6

export const ZERO: ReplayTotals = { produced: 0, consumed: 0, missing: 0, remaining: 0 }

export function buildTimeline(events: ReplayEvent[]): Timeline {
  const phases: Phase[] = []
  const eventEnds: number[] = []
  let marking: Token[] = []
  let totals = ZERO
  let time = 0

  function add(
    kind: PhaseKind,
    event: number,
    change: Partial<ReplayTotals>,
    parts: Partial<Pick<Phase, 'appearing' | 'vanishing' | 'moving' | 'glow'>> = {},
    factor = 1,
  ) {
    totals = { ...totals, ...change }
    const duration = DURATION[kind] * factor
    phases.push({
      kind,
      event,
      start: time,
      duration,
      still: [...marking],
      appearing: parts.appearing ?? [],
      vanishing: parts.vanishing ?? [],
      moving: parts.moving ?? [],
      glow: parts.glow ?? null,
      totals,
      changed: Object.keys(change) as (keyof ReplayTotals)[],
    })
    time += duration
  }

  /** Ambil satu token dari place; token yang dipaksa dipakai lebih dulu. */
  function take(place: string): Token {
    const forced = marking.findIndex((t) => t.place === place && t.kind === 'forced')
    const index = forced >= 0 ? forced : marking.findIndex((t) => t.place === place)
    if (index < 0) return { place, kind: 'normal' }
    const [token] = marking.splice(index, 1)
    return token
  }

  events.forEach((event, index) => {
    const factor = event.silent ? SILENT_FACTOR : 1
    if (event.kind === 'start') {
      const appearing = event.produced.map((place) => normal(place))
      add('appear', index, { produced: event.totals.produced }, { appearing })
      marking.push(...appearing)
    } else if (event.kind === 'skip') {
      add('skip', index, {})
    } else if (event.kind === 'fire' && event.transition) {
      const transition = event.transition
      if (event.missing.length) {
        const forced = event.missing.map((place) => ({ place, kind: 'forced' as const }))
        add('force', index, { missing: totals.missing + forced.length }, {
          appearing: forced,
          glow: null,
        })
        marking.push(...forced)
      }
      add('ready', index, {}, { glow: transition }, factor)
      const taken = event.consumed.map((place) => take(place))
      add(
        'consume',
        index,
        { consumed: totals.consumed + taken.length },
        {
          moving: taken.map((token) => ({ edge: `${token.place}->${transition}`, kind: token.kind })),
          glow: transition,
        },
        factor,
      )
      add(
        'produce',
        index,
        { produced: event.totals.produced },
        {
          moving: event.produced.map((place) => ({ edge: `${transition}->${place}`, kind: 'normal' })),
          glow: transition,
        },
        factor,
      )
      marking.push(...event.produced.map((place) => normal(place)))
    } else if (event.kind === 'end') {
      if (event.missing.length) {
        const forced = event.missing.map((place) => ({ place, kind: 'forced' as const }))
        add('force', index, { missing: totals.missing + forced.length }, { appearing: forced })
        marking.push(...forced)
      }
      const finished = [...event.consumed, ...event.missing].map((place) => take(place))
      add('finish', index, { consumed: event.totals.consumed }, {
        vanishing: finished,
      })
      if (event.remaining.length) {
        marking = marking.map((token) => ({ ...token, kind: 'remaining' }))
        add('remaining', index, { remaining: event.totals.remaining })
      }
    }
    eventEnds.push(time)
  })

  // Angka akhir selalu sama dengan backend, apa pun urutan fasenya.
  const last = events[events.length - 1]
  return {
    phases,
    duration: time,
    eventEnds,
    finalTokens: marking,
    totals: last ? last.totals : ZERO,
  }
}

function normal(place: string): Token {
  return { place, kind: 'normal' }
}

export interface Frame {
  phase: Phase | null
  /** 0–1 di dalam fase. */
  progress: number
  done: boolean
}

export function frameAt(timeline: Timeline, time: number): Frame {
  if (time >= timeline.duration) return { phase: null, progress: 1, done: true }
  const phase =
    timeline.phases.find((p) => time < p.start + p.duration) ?? timeline.phases[0] ?? null
  if (!phase) return { phase: null, progress: 1, done: true }
  return { phase, progress: Math.max(0, (time - phase.start) / phase.duration), done: false }
}

/** Titik akhir kejadian berikutnya, sedikit sebelum batasnya supaya penjelasan
 * kejadian yang baru selesai tetap tampil. */
export function nextStop(timeline: Timeline, time: number): number {
  const end = timeline.eventEnds.find((e) => e - EPSILON > time + EPSILON / 2)
  if (end === undefined || end >= timeline.duration) return timeline.duration
  return end - EPSILON
}

const EPSILON = 0.001
