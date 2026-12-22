import { useCallback, useEffect, useRef, useState } from 'react'
import { frameAt, nextStop, type Phase, type Timeline } from './timeline'

export const SPEEDS = [0.5, 1, 2] as const
export type Speed = (typeof SPEEDS)[number]

export interface Playback {
  /** Waktu animasi dalam milidetik pada kecepatan 1×; dibaca kanvas setiap frame. */
  time: { current: number }
  playing: boolean
  speed: Speed
  /** Fase yang sedang berjalan; null sebelum mulai dan sesudah selesai. */
  phase: Phase | null
  started: boolean
  done: boolean
  play: () => void
  pause: () => void
  step: () => void
  reset: () => void
  setSpeed: (speed: Speed) => void
}

/**
 * Jam animasi. Waktu disimpan di ref supaya kanvas bisa menggambar 60 kali per
 * detik tanpa render ulang React; state React hanya berubah saat fase berganti.
 */
export function usePlayback(timeline: Timeline | null): Playback {
  const time = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)
  const [position, setPosition] = useState<{ phase: Phase | null; done: boolean; started: boolean }>(
    { phase: null, done: false, started: false },
  )

  const sync = useCallback(() => {
    if (!timeline) return
    const frame = frameAt(timeline, time.current)
    const started = time.current > 0
    setPosition((old) =>
      old.phase === frame.phase && old.done === frame.done && old.started === started
        ? old
        : { phase: frame.phase, done: frame.done, started },
    )
  }, [timeline])

  // Varian atau model baru: mulai dari awal.
  useEffect(() => {
    time.current = 0
    setPlaying(false)
    setPosition({ phase: null, done: false, started: false })
  }, [timeline])

  useEffect(() => {
    if (!playing || !timeline) return
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      time.current = Math.min(timeline.duration, time.current + (now - last) * speed)
      last = now
      sync()
      if (time.current >= timeline.duration) {
        setPlaying(false)
        return
      }
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, timeline, sync])

  const play = useCallback(() => {
    if (!timeline) return
    if (time.current >= timeline.duration) time.current = 0
    setPlaying(true)
  }, [timeline])

  const pause = useCallback(() => setPlaying(false), [])

  const step = useCallback(() => {
    if (!timeline) return
    setPlaying(false)
    time.current = nextStop(timeline, time.current)
    sync()
  }, [timeline, sync])

  const reset = useCallback(() => {
    setPlaying(false)
    time.current = 0
    sync()
  }, [sync])

  return { time, playing, speed, ...position, play, pause, step, reset, setSpeed }
}
